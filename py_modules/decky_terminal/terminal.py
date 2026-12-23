import asyncio
import codecs
import errno
import fcntl
import os
import re
import signal
import struct
import time
from typing import Awaitable, Callable, Dict, List, Optional, Tuple

import decky

from . import fake_termios
from .tmux import Tmux

READ_CHUNK = 65536
READ_BUDGET = 262144
REPLAY_LIMIT = 262144
OSC_LIMIT = 4096
BELL_THROTTLE_SECONDS = 3.0
# RIS (full reset): clears the view's screen and scrollback before a replay
RESET = "\x1bc"
# an API client gets the replay in the user's own terminal: cancel a cut-off sequence and
# clear the screen, but keep its scrollback
CLEAR = b"\x18\x1b[0m\x1b[H\x1b[2J"
# output a slow API client may fall behind before it is sent a fresh replay instead
VIEWER_LIMIT = 1048576

# What a program asks its terminal (device attributes, cursor position, modes, colors, size).
# Replayed, it would be answered again, and the answers typed into the shell.
QUERY = re.compile(
    rb"\x1b\[[>=]?[\d;]*c|\x1b\[\??[\d;]*n|\x1b\[>[\d;]*q|\x1b\[\??[\d;]*\$p|\x1b\[\?u"
    rb"|\x1b\[(?:1[1-9]|2[01])(?:;\d+)*t"
    rb"|\x1bP[$+]q[^\x1b\x07]*(?:\x1b\\|\x07)"
    rb"|\x1b\]\d+(?:;\d+)?;\?(?:\x1b\\|\x07)"
)
# Focus reports on or off
FOCUS_MODE = re.compile(rb"(\x1b\[\?1004[hl])")
# The answers to those
REPORT = re.compile(
    rb"(?:\x1b\[[?>=]?[\d;]*[cRn]|\x1b\[\??[\d;]*\$y|\x1b\[\?\d*u|\x1b\[[\d;]+t"
    rb"|\x1bP[^\x1b]*\x1b\\|\x1b\]\d+;[^\x1b\x07]*(?:\x1b\\|\x07))+"
)


class OutputScanner:
    """Finds terminal bells and OSC 0/2 titles in a raw output stream.

    BEL also terminates OSC strings (e.g. window titles), so only a BEL outside
    of an escape string counts as a bell. State is kept across chunks.
    """

    NORMAL, ESC, OSC, OSC_ESC, STRING, STRING_ESC = range(6)

    def __init__(self):
        self.state = self.NORMAL
        self.osc = bytearray()

    def feed(self, data: bytes) -> Tuple[int, Optional[str]]:
        bells = 0
        title = None

        for b in data:
            st = self.state
            if st == self.NORMAL:
                if b == 0x1B:
                    self.state = self.ESC
                elif b == 0x07:
                    bells += 1
            elif st == self.ESC:
                if b == 0x5D:  # ]
                    self.state = self.OSC
                    self.osc.clear()
                elif b in (0x50, 0x58, 0x5E, 0x5F):  # P X ^ _
                    self.state = self.STRING
                elif b == 0x1B:
                    self.state = self.ESC
                else:
                    self.state = self.NORMAL
            elif st == self.OSC:
                if b == 0x07:
                    title = self._finish_osc() or title
                    self.state = self.NORMAL
                elif b == 0x1B:
                    self.state = self.OSC_ESC
                elif len(self.osc) < OSC_LIMIT:
                    self.osc.append(b)
            elif st == self.OSC_ESC:
                if b == 0x5C:  # ST = ESC \
                    title = self._finish_osc() or title
                    self.state = self.NORMAL
                else:
                    # malformed: treat as a new escape sequence
                    self.osc.clear()
                    self.state = self.OSC if b == 0x5D else self.NORMAL
            elif st == self.STRING:
                if b == 0x1B:
                    self.state = self.STRING_ESC
            elif st == self.STRING_ESC:
                self.state = self.NORMAL if b == 0x5C else self.STRING

        return bells, title

    def _finish_osc(self) -> Optional[str]:
        data = bytes(self.osc)
        self.osc.clear()
        for prefix in (b"0;", b"2;"):
            if data.startswith(prefix):
                return data[len(prefix):].decode("utf-8", errors="replace")
        return None


class Viewer:
    """An API client attached to a terminal. The last one attached sets the terminal's size
    and answers its queries; the page gets both back when no client is left."""

    def __init__(self, terminal: "Terminal", rows: int, cols: int):
        self._terminal = terminal
        self.size = (rows, cols)
        self._pending = bytearray()
        # starts with (and falls back to, when too slow) the whole screen
        self._repaint = True
        self._end: Optional[Tuple[str, Optional[int]]] = None
        self._event = asyncio.Event()
        self._event.set()

    def feed(self, chunk: bytes):
        if self._repaint and not self._terminal.persistent:
            return  # the replay has it
        self._pending += chunk
        if len(self._pending) > VIEWER_LIMIT:
            self._pending.clear()
            self._repaint = True
        self._event.set()

    def end(self, kind: str, code: Optional[int] = None):
        if self._end is None:
            self._end = (kind, code)
            self._event.set()

    async def next(self) -> Tuple[str, object]:
        """("output", bytes), then ("exited", exit code) or ("closed", None)."""
        while True:
            await self._event.wait()
            if self._repaint:
                self._repaint = False
                self._pending[:] = await self._terminal.repaint()
            if self._pending:
                data = bytes(self._pending)
                self._pending.clear()
                return "output", data
            if self._end is not None:
                return self._end
            self._event.clear()

    async def send(self, data: bytes):
        if self._terminal.viewers[-1] is self or not REPORT.fullmatch(data):
            await self._terminal.send_bytes(data)

    def resize(self, rows: int, cols: int):
        self.size = (rows, cols)
        self._terminal.apply_size()

    def detach(self):
        if self in self._terminal.viewers:
            self._terminal.viewers.remove(self)
            self._terminal.apply_size()


class Terminal:
    """One terminal session: a pty running a shell, a tmux client when persistent,
    or a pty master adopted from another process (external, see api_server.py)."""

    def __init__(
        self,
        id: str,
        command: List[str],
        env: Dict[str, str],
        cwd: str,
        tmux: Optional[Tmux] = None,
        title: str = "",
        on_bell: Optional[Callable[["Terminal"], Awaitable[None]]] = None,
    ):
        self.id = id
        self.command = command
        self.env = env
        self.cwd = cwd
        self.tmux = tmux
        self.title = title
        self.on_bell = on_bell
        self._last_bell = float("-inf")
        self._bell_tasks = set()

        self.rows = 24
        self.cols = 80
        # size of the page, taken again when the last API client detaches
        self._page_size: Optional[Tuple[int, int]] = None
        self.viewers: List[Viewer] = []

        self.process: Optional[asyncio.subprocess.Process] = None
        self.master_fd: Optional[int] = None
        self.is_subscribed = False
        self.completed = False
        self.exitcode: Optional[int] = None
        self.external = False
        self.peer_pid: Optional[int] = None

        self._loop = asyncio.get_running_loop()
        self._decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
        self._scanner = OutputScanner()
        self._replay = bytearray()
        # how much of it a page or client has already had, and answered the queries in
        self._replay_seen = 0
        self._pending_out: List[str] = []
        self._out_event = asyncio.Event()
        self._write_buffer = bytearray()
        self._writer_active = False
        self._closing = False
        self._tasks: List[asyncio.Task] = []
        self._attach_lock = asyncio.Lock()

        decky.logger.info("[terminal][%s] created (persistent=%s)", self.id, self.persistent)

    @property
    def persistent(self) -> bool:
        return self.tmux is not None

    # LIFECYCLE ============================================
    async def start(self, create_session: bool = True):
        if self.persistent and create_session:
            await self.tmux.new_session(self.id, self.command, self.cwd, self.cols, self.rows, self.env, self.title)
        await self._spawn()
        self._tasks.append(asyncio.ensure_future(self._sender()))

    async def adopt(self, master_fd: int, peer_pid: Optional[int] = None):
        """Show a pty master owned by another process; it ends on EOF/EIO (all slaves closed)."""
        self.external = True
        self.peer_pid = peer_pid
        os.set_blocking(master_fd, False)
        self._loop.add_reader(master_fd, self._drain_output)
        # set last: the caller still owns (and closes) the fd if this raises
        self.master_fd = master_fd
        self._tasks.append(asyncio.ensure_future(self._sender()))

    async def _spawn(self):
        master_fd, slave_fd = os.openpty()
        try:
            self._set_winsize(master_fd, self.rows, self.cols)

            def preexec():
                os.setsid()
                fcntl.ioctl(0, fake_termios.TIOCSCTTY, 0)

            argv = self.tmux.attach_command(self.id) if self.persistent else self.command
            self.process = await asyncio.create_subprocess_exec(
                *argv,
                stdin=slave_fd,
                stdout=slave_fd,
                stderr=slave_fd,
                env=self.env,
                cwd=self.cwd,
                preexec_fn=preexec,
                close_fds=True,
            )
        except BaseException:
            os.close(master_fd)
            raise
        finally:
            # the parent must not hold the slave, or EOF/exit is never seen
            os.close(slave_fd)

        os.set_blocking(master_fd, False)
        self.master_fd = master_fd
        self._loop.add_reader(master_fd, self._drain_output)
        # each tmux reattach spawns again: drop finished waiters instead of piling them up
        self._tasks = [t for t in self._tasks if not t.done()]
        self._tasks.append(asyncio.ensure_future(self._wait_process(self.process)))

    async def _reattach(self):
        """Replace our tmux client with a new one; the session is untouched."""
        async with self._attach_lock:
            if self._closing:
                return
            old = self.process
            # cleared first, so _wait_process ignores the old client's exit
            self.process = None
            self._close_pty()
            if old is not None and old.returncode is None:
                try:
                    os.killpg(old.pid, signal.SIGHUP)
                except ProcessLookupError:
                    pass
            # a partial UTF-8 sequence or escape from the old client must not leak
            self._decoder.reset()
            self._scanner = OutputScanner()
            await self._spawn()
            if self._closing:
                # shut down while spawning: closing the master hangs up the new client
                self._close_pty()

    async def _wait_process(self, process: asyncio.subprocess.Process):
        code = await process.wait()
        if process is not self.process or self._closing:
            return

        self._drain_output()
        self._close_pty()

        if self.persistent and await self.tmux.has_session(self.id):
            # the client died but the session lives on: attach a new one
            decky.logger.warning("[terminal][%s] tmux client exited (%s), re-attaching", self.id, code)
            await asyncio.sleep(0.5)
            async with self._attach_lock:
                # skipped if a view re-attached in the meantime
                if not self._closing and self.process is process:
                    await self._spawn()
            return

        await self._finish(code)

    async def _finish(self, code: Optional[int]):
        self.completed = True
        self.exitcode = code
        decky.logger.info("[terminal][%s] exited with %s", self.id, code)
        self._handle_output(b"\r\n\x1b[2m[process exited]\x1b[0m\r\n")
        for viewer in self.viewers:
            viewer.end("exited", code)
        await decky.emit("terminal_exit#" + self.id, code)

    async def shutdown(self, kill_session: bool = True):
        """Stop the pty process; a persistent session is only ended with kill_session."""
        self._closing = True
        for viewer in self.viewers:
            viewer.end("closed")

        if self.process is not None and self.process.returncode is None:
            # SIGHUP lets an interactive shell hang up its jobs too
            for sig in (signal.SIGHUP, signal.SIGKILL):
                try:
                    os.killpg(self.process.pid, sig)
                except ProcessLookupError:
                    break
                try:
                    await asyncio.wait_for(self.process.wait(), 2)
                    break
                except asyncio.TimeoutError:
                    pass

        self._close_pty()

        if self.persistent and kill_session:
            await self.tmux.kill_session(self.id)

        for task in self._tasks:
            task.cancel()
        self._tasks.clear()

    def _close_pty(self):
        if self.master_fd is None:
            return
        self._loop.remove_reader(self.master_fd)
        self._loop.remove_writer(self.master_fd)
        try:
            os.close(self.master_fd)
        except OSError:
            pass
        self.master_fd = None
        self._writer_active = False
        self._write_buffer.clear()

    # SIZE =================================================
    @staticmethod
    def _set_winsize(fd: int, rows: int, cols: int):
        fcntl.ioctl(fd, fake_termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))

    async def change_window_size(self, rows: int, cols: int):
        self._page_size = (rows, cols)
        self.apply_size()

    def apply_size(self):
        size = self.viewers[-1].size if self.viewers else self._page_size
        if size is not None:
            self.set_size(*size)

    def set_size(self, rows: int, cols: int):
        # winsize is unsigned short
        rows, cols = min(max(int(rows), 2), 65535), min(max(int(cols), 2), 65535)
        self.rows, self.cols = rows, cols
        if self.master_fd is not None:
            # the kernel delivers SIGWINCH to the pty's foreground process group
            self._set_winsize(self.master_fd, rows, cols)

    # INPUT ================================================
    async def send_input(self, data: str):
        encoded = data.encode("utf-8")
        if self.viewers and REPORT.fullmatch(encoded):
            return  # the attached API client answers too
        await self.send_bytes(encoded)

    async def send_bytes(self, data: bytes):
        if self.master_fd is None or not data:
            return
        self._write_buffer += data
        self._flush_input()

    def _flush_input(self):
        if self.master_fd is None:
            return
        while self._write_buffer:
            try:
                written = os.write(self.master_fd, self._write_buffer)
            except BlockingIOError:
                break
            except OSError as e:
                decky.logger.warning("[terminal][%s] write failed: %s", self.id, e)
                self._write_buffer.clear()
                break
            del self._write_buffer[:written]

        if self._write_buffer and not self._writer_active:
            self._loop.add_writer(self.master_fd, self._flush_input)
            self._writer_active = True
        elif not self._write_buffer and self._writer_active:
            self._loop.remove_writer(self.master_fd)
            self._writer_active = False

    # OUTPUT ===============================================
    def _drain_output(self):
        if self.master_fd is None:
            return
        budget = READ_BUDGET
        while budget > 0:
            try:
                chunk = os.read(self.master_fd, READ_CHUNK)
            except BlockingIOError:
                break
            except OSError as e:
                if e.errno != errno.EIO:  # EIO = all slave fds closed
                    decky.logger.warning("[terminal][%s] read failed: %s", self.id, e)
                self._hangup()
                break
            if not chunk:
                self._hangup()
                break
            budget -= len(chunk)
            self._handle_output(chunk)

    def _hangup(self):
        self._loop.remove_reader(self.master_fd)
        # a spawned process ends in _wait_process; an adopted pty has no process to wait for
        if self.external and not self._closing and not self.completed:
            self._close_pty()
            self._tasks.append(asyncio.ensure_future(self._finish(None)))

    def _handle_output(self, chunk: bytes):
        bells, title = self._scanner.feed(chunk)
        if title is not None:
            self.title = title
        if bells:
            self._ring_bell()

        for viewer in self.viewers:
            viewer.feed(chunk)

        # tmux repaints a reattached view itself
        if not self.persistent:
            self._replay += chunk
            if self.is_subscribed or self.viewers:
                self._replay_seen = len(self._replay)
            excess = len(self._replay) - REPLAY_LIMIT
            if excess > 0:
                del self._replay[:excess]
                self._replay_seen = max(self._replay_seen - excess, 0)

        text = self._decoder.decode(chunk)
        if text:
            self._queue_output(text)

    def _ring_bell(self):
        now = time.monotonic()
        if self.on_bell is None or now - self._last_bell < BELL_THROTTLE_SECONDS:
            return
        self._last_bell = now
        task = self._loop.create_task(self.on_bell(self))
        # hold a reference until done so the task isn't garbage-collected mid-run
        self._bell_tasks.add(task)
        task.add_done_callback(self._bell_tasks.discard)

    def _queue_output(self, text: str):
        if not self.is_subscribed:
            return
        self._pending_out.append(text)
        self._out_event.set()

    async def _sender(self):
        # single sender keeps output ordered and coalesces bursts
        while True:
            await self._out_event.wait()
            self._out_event.clear()
            if not self._pending_out:
                continue
            data = "".join(self._pending_out)
            self._pending_out.clear()
            try:
                await decky.emit("terminal_output#" + self.id, data)
            except Exception as e:
                decky.logger.warning("[terminal][%s] send failed: %s", self.id, e)

    # SUBSCRIPTION =========================================
    def subscribe(self) -> bool:
        self.is_subscribed = True
        return True

    def unsubscribe(self) -> bool:
        self.is_subscribed = False
        self._pending_out.clear()
        return True

    def attach_viewer(self, rows: int, cols: int) -> Viewer:
        viewer = Viewer(self, rows, cols)
        if self.completed:
            viewer.end("exited", self.exitcode)
        self.viewers.append(viewer)
        self.apply_size()
        return viewer

    async def repaint(self) -> bytes:
        """What a viewer needs first; the output after it follows through feed()."""
        if self.persistent:
            if not self.completed and not self._closing:
                await self._reattach()  # see send_current_buffer
            return CLEAR
        data = self._replay_output()
        if len(self._replay) >= REPLAY_LIMIT:
            # the cut can be inside a character or a sequence
            data = data[data.find(b"\n") + 1:]
        return CLEAR + data

    def _replay_output(self) -> bytes:
        seen, self._replay_seen = self._replay_seen, len(self._replay)
        # a program that asked while nobody was looking still waits for its answer
        data = QUERY.sub(b"", bytes(self._replay[:seen])) + bytes(self._replay[seen:])
        # turning focus reports on sends one: only do what the last program left them at
        *before, last = FOCUS_MODE.split(data)
        return b"".join(before[::2]) + (before[-1] if before else b"") + last

    async def send_current_buffer(self):
        if not self.is_subscribed:
            return
        if self.persistent and not self.completed and not self._closing:
            # A view starts as a blank xterm. tmux sends modes (mouse tracking,
            # bracketed paste, alternate screen) only when a client attaches or
            # they change, and refresh-client only repaints, so attach a fresh client.
            self._pending_out.clear()
            await self._reattach()
            return
        if not self._replay:
            return
        # a fresh incremental decoder holds back a trailing partial character,
        # which the live decoder emits once the rest arrives
        decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
        # pending live output is already in the replay; sending both would duplicate it.
        # RIS first: live output already sent since the view attached is in it too.
        self._pending_out[:] = [RESET + decoder.decode(self._replay_output())]
        self._out_event.set()

    # SERIALIZE ============================================
    def serialize(self) -> dict:
        data = dict(
            is_started=self.process is not None or self.external,
            is_completed=self.completed,
            persistent=self.persistent,
        )
        if self.external:
            data["external"] = True
            data["peer_pid"] = self.peer_pid
        if self.process is not None:
            data["pid"] = self.process.pid
        if self.exitcode is not None:
            data["exitcode"] = self.exitcode
        if self.title and self.title.strip():
            data["title"] = self.title
        return data
