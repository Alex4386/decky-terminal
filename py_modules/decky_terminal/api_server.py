"""Terminal API (#22): list, open, attach to and share terminals over a UNIX socket.

Speaks the protobuf messages of decky_terminal_api/decky_terminal.proto. Only our own uid
and root may connect (peer.py): whoever can open a terminal here could run the same
command themselves. See docs/API.md.
"""

import asyncio
import os
import socket
import stat
from typing import TYPE_CHECKING, List, Optional, Tuple

import decky

from decky_terminal_api import wire

from .peer import peer_cred
from .terminal import Terminal, Viewer

if TYPE_CHECKING:
    from . import DeckyTerminal

MAX_REQUEST = 65536
# receive a few, so extra fds are closed by us instead of silently truncated
MAX_FDS = 4
MAX_CONNECTIONS = 16
MAX_TITLE = 128
REQUEST_TIMEOUT = 5.0


class APIError(Exception):
    pass


def socket_path() -> str:
    uid = os.getuid()
    # Decky's service env may carry root's XDG_RUNTIME_DIR: use it only if it is ours
    for runtime in (os.environ.get("XDG_RUNTIME_DIR"), "/run/user/%d" % uid):
        try:
            if runtime and os.stat(runtime).st_uid == uid:
                return os.path.join(runtime, "decky-terminal.sock")
        except OSError:
            pass
    return os.path.join(decky.DECKY_PLUGIN_RUNTIME_DIR, "decky-terminal.sock")


def peer_allowed(uid: int) -> bool:
    return uid == os.getuid() or uid == 0


async def _recv_fds(sock: socket.socket, size: int):
    loop = asyncio.get_running_loop()
    while True:
        try:
            # received fds must not leak into shells we spawn; macOS can't mark them on receipt
            data, fds, flags, address = socket.recv_fds(sock, size, MAX_FDS, getattr(socket, "MSG_CMSG_CLOEXEC", 0))
            for fd in fds:
                os.set_inheritable(fd, False)
            return data, fds, flags, address
        except BlockingIOError:
            ready = loop.create_future()
            loop.add_reader(sock.fileno(), lambda: ready.done() or ready.set_result(None))
            try:
                await ready
            finally:
                loop.remove_reader(sock.fileno())


class APIServer:
    def __init__(self, terminals: "DeckyTerminal", path: Optional[str] = None):
        self._terminals = terminals
        self.path = path or socket_path()
        self._sock: Optional[socket.socket] = None
        self._inode: Optional[int] = None
        self._accept_task: Optional[asyncio.Task] = None
        self._clients = set()

    async def start(self):
        directory = os.path.dirname(self.path)
        os.makedirs(directory, mode=0o700, exist_ok=True)
        st = os.stat(directory)
        if not stat.S_ISDIR(st.st_mode) or st.st_uid != os.getuid():
            raise PermissionError("%s is not our directory" % directory)
        try:
            os.unlink(self.path)  # stale socket from a crashed run
        except FileNotFoundError:
            pass
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        try:
            sock.bind(self.path)
            os.chmod(self.path, 0o600)
            self._inode = os.stat(self.path).st_ino
            sock.listen(8)
            sock.setblocking(False)
        except BaseException:
            sock.close()
            raise
        self._sock = sock
        self._accept_task = asyncio.ensure_future(self._accept_loop())
        decky.logger.info("terminal API listening on %s", self.path)

    async def stop(self):
        tasks = [t for t in (self._accept_task, *self._clients) if t is not None]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        self._accept_task = None
        if self._sock is not None:
            self._sock.close()
            self._sock = None
            try:
                # after a reload the path can already be the next server's
                if os.stat(self.path).st_ino == self._inode:
                    os.unlink(self.path)
            except OSError:
                pass

    async def _accept_loop(self):
        loop = asyncio.get_running_loop()
        while True:
            conn, _ = await loop.sock_accept(self._sock)
            if len(self._clients) >= MAX_CONNECTIONS:
                conn.close()
                continue
            task = asyncio.ensure_future(self._serve(conn))
            self._clients.add(task)
            task.add_done_callback(self._clients.discard)

    async def _serve(self, conn: socket.socket):
        fds: List[int] = []
        try:
            conn.setblocking(False)
            pid, uid = peer_cred(conn)
            try:
                if not peer_allowed(uid):
                    decky.logger.warning("terminal API: rejected pid %s (uid %s)", pid, uid)
                    raise APIError("permission denied")
                while True:
                    request = await asyncio.wait_for(self._read(conn, fds), REQUEST_TIMEOUT)
                    if request is None:
                        return
                    if "attach" in request:
                        terminal = self._terminal(request["attach"])
                        await self._stream(conn, terminal, _size(request["attach"]) or (terminal.rows, terminal.cols), fds)
                        return
                    await self._send(conn, **await self._handle(request, fds, pid))
            except asyncio.TimeoutError:
                await self._send(conn, error=dict(message="timeout"))
            except (APIError, ValueError, OSError, RuntimeError) as e:
                await self._send(conn, error=dict(message=str(e)))
        except (BrokenPipeError, ConnectionError):
            pass  # the client is gone
        except Exception as e:
            decky.logger.warning("terminal API: request failed: %s", e)
        finally:
            for fd in fds:
                os.close(fd)
            conn.close()

    @staticmethod
    async def _send(conn: socket.socket, **response):
        await asyncio.get_running_loop().sock_sendall(conn, wire.frame("Response", **response))

    async def _read(self, conn: socket.socket, fds: List[int]) -> Optional[dict]:
        """The next request, None at the end; its fds go into the caller's list, so they
        are closed even on timeout."""
        header = await self._read_exactly(conn, wire.HEADER.size, fds)
        if header is None:
            return None
        size, = wire.HEADER.unpack(header)
        if size > MAX_REQUEST:
            raise APIError("request too large")
        body = await self._read_exactly(conn, size, fds)
        return None if body is None else wire.decode("Request", body)

    @staticmethod
    async def _read_exactly(conn: socket.socket, size: int, fds: List[int]) -> Optional[bytes]:
        data = b""
        while len(data) < size:
            chunk, received, flags, _ = await _recv_fds(conn, size - len(data))
            fds.extend(received)
            if flags & socket.MSG_CTRUNC or len(fds) > MAX_FDS:
                raise APIError("too many fds")
            if not chunk:
                return None
            data += chunk
        return data

    def _terminal(self, request: dict) -> Terminal:
        terminal = self._terminals.get_terminal(request.get("id", ""))
        if terminal is None:
            raise APIError("no such terminal")
        return terminal

    async def _handle(self, request: dict, fds: List[int], pid: Optional[int]) -> dict:
        if "list" in request:
            return dict(terminals=dict(terminals=[describe(t) for t in self._terminals.get_terminals().values()]))
        if "spawn" in request:
            spawn = request["spawn"]
            terminal_id = await self._terminals.spawn_terminal(
                spawn.get("command", []), spawn.get("cwd", ""), spawn.get("title", ""), _size(spawn)
            )
            decky.logger.info("terminal API: pid %s opened terminal %s", pid, terminal_id)
            return dict(created=describe(self._terminals.get_terminal(terminal_id)))
        if "kill" in request:
            self._terminal(request["kill"])
            await self._terminals.remove_terminal(request["kill"]["id"])
            await decky.emit("terminals_changed")
            return dict(killed={})
        if "share" in request:
            return dict(created=await self._share(request["share"], fds, pid))
        raise APIError("unknown request")

    async def _share(self, request: dict, fds: List[int], pid: Optional[int]) -> dict:
        if len(fds) != 1:
            raise APIError("share needs exactly one pty master fd (SCM_RIGHTS)")
        if not os.isatty(fds[0]):
            raise APIError("fd is not a terminal")
        fd = fds.pop()
        try:
            terminal_id = await self._terminals.adopt_terminal(fd, request.get("title", "")[:MAX_TITLE], pid)
        except BaseException:
            os.close(fd)
            raise
        decky.logger.info("terminal API: pid %s shared terminal %s", pid, terminal_id)
        return describe(self._terminals.get_terminal(terminal_id))

    async def _stream(self, conn: socket.socket, terminal: Terminal, size: Tuple[int, int], fds: List[int]):
        viewer = terminal.attach_viewer(*size)
        tasks = []
        try:
            await self._send(conn, attached=describe(terminal))
            tasks = [
                asyncio.ensure_future(self._stream_output(conn, viewer)),
                asyncio.ensure_future(self._stream_input(conn, viewer, fds)),
            ]
            done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for task in done:
                task.result()
        finally:
            viewer.detach()
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)

    async def _stream_output(self, conn: socket.socket, viewer: Viewer):
        while True:
            kind, value = await viewer.next()
            if kind == "output":
                await self._send(conn, output=value)
            elif kind == "exited":
                return await self._send(conn, exited=dict(exit_code=value))
            else:
                return await self._send(conn, closed={})

    async def _stream_input(self, conn: socket.socket, viewer: Viewer, fds: List[int]):
        while True:
            try:
                request = await self._read(conn, fds)
            except (APIError, ValueError) as e:
                # answering could land inside an output message still being sent
                decky.logger.warning("terminal API: bad request from an attached client: %s", e)
                return
            if request is None or "detach" in request:
                return
            if "input" in request:
                await viewer.send(request["input"])
            elif "resize" in request:
                size = _size(request)
                if size is not None:
                    viewer.resize(*size)


def _size(request: dict) -> Optional[Tuple[int, int]]:
    size = request.get("size") or request.get("resize") or {}
    rows, cols = size.get("rows", 0), size.get("cols", 0)
    return (rows, cols) if rows and cols else None


def describe(terminal: Terminal) -> dict:
    """A terminal as the API's Terminal message."""
    pid = terminal.peer_pid if terminal.external else terminal.process and terminal.process.pid
    return dict(
        id=terminal.id,
        title=terminal.title,
        external=terminal.external,
        persistent=terminal.persistent,
        exited=terminal.completed,
        exit_code=terminal.exitcode,
        pid=pid,
        size=dict(rows=terminal.rows, cols=terminal.cols),
        attached=len(terminal.viewers),
    )
