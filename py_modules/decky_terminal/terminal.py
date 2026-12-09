import asyncio
import codecs
import errno
import fcntl
import os
import pty
import signal
import struct
import termios
from typing import Dict, List, Optional, Tuple

import decky

READ_CHUNK = 65536
READ_BUDGET = 262144
REPLAY_LIMIT = 262144
OSC_LIMIT = 4096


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


class Terminal:
    """One terminal session: a shell on a pty, read and written from the event loop."""

    def __init__(self, id: str, command: List[str], env: Dict[str, str], cwd: str, title: str = ""):
        self.id = id
        self.command = command
        self.env = env
        self.cwd = cwd
        self.title = title

        self.rows = 24
        self.cols = 80

        self.process: Optional[asyncio.subprocess.Process] = None
        self.master_fd: Optional[int] = None
        self.is_subscribed = False
        self.completed = False
        self.exitcode: Optional[int] = None

        self._loop = asyncio.get_running_loop()
        self._decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
        self._scanner = OutputScanner()
        self._replay = bytearray()
        self._pending_out: List[str] = []
        self._out_event = asyncio.Event()
        self._write_buffer = bytearray()
        self._writer_active = False
        self._closing = False
        self._tasks: List[asyncio.Task] = []

        decky.logger.info("[terminal][%s] created", self.id)

    # LIFECYCLE ============================================
    async def start(self):
        await self._spawn()
        self._tasks.append(asyncio.ensure_future(self._sender()))

    async def _spawn(self):
        master_fd, slave_fd = pty.openpty()
        try:
            self._set_winsize(master_fd, self.rows, self.cols)

            def preexec():
                os.setsid()
                fcntl.ioctl(0, termios.TIOCSCTTY, 0)

            self.process = await asyncio.create_subprocess_exec(
                *self.command,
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
        self._tasks.append(asyncio.ensure_future(self._wait_process(self.process)))

    async def _wait_process(self, process: asyncio.subprocess.Process):
        code = await process.wait()
        if self._closing:
            return

        self._drain_output()
        self._close_pty()

        self.completed = True
        self.exitcode = code
        decky.logger.info("[terminal][%s] exited with %s", self.id, code)
        self._handle_output(b"\r\n\x1b[2m[process exited]\x1b[0m\r\n")
        await decky.emit("terminal_exit#" + self.id, code)

    async def shutdown(self):
        self._closing = True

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
        fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))

    async def change_window_size(self, rows: int, cols: int):
        rows, cols = max(int(rows), 2), max(int(cols), 2)
        self.rows, self.cols = rows, cols
        if self.master_fd is not None:
            # the kernel delivers SIGWINCH to the pty's foreground process group
            self._set_winsize(self.master_fd, rows, cols)

    # INPUT ================================================
    async def send_input(self, data: str):
        await self.send_bytes(data.encode("utf-8"))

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
                self._loop.remove_reader(self.master_fd)
                break
            if not chunk:
                self._loop.remove_reader(self.master_fd)
                break
            budget -= len(chunk)
            self._handle_output(chunk)

    def _handle_output(self, chunk: bytes):
        _bells, title = self._scanner.feed(chunk)
        if title is not None:
            self.title = title

        self._replay += chunk
        if len(self._replay) > REPLAY_LIMIT:
            del self._replay[: len(self._replay) - REPLAY_LIMIT]

        text = self._decoder.decode(chunk)
        if text:
            self._queue_output(text)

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

    async def send_current_buffer(self):
        if self._replay:
            # pending live output is already in the replay; sending both would duplicate it
            self._pending_out.clear()
            # a fresh incremental decoder holds back a trailing partial character,
            # which the live decoder emits once the rest arrives
            decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
            self._queue_output(decoder.decode(bytes(self._replay)))

    # SERIALIZE ============================================
    def serialize(self) -> dict:
        data = dict(
            is_started=self.process is not None,
            is_completed=self.completed,
        )
        if self.process is not None:
            data["pid"] = self.process.pid
        if self.exitcode is not None:
            data["exitcode"] = self.exitcode
        if self.title and self.title.strip():
            data["title"] = self.title
        return data
