"""Terminal API (#22): other processes hand Decky Terminal a pty to show.

A UNIX socket (see socket_path()) takes one newline-terminated JSON request per
connection and answers with one JSON line:
  {"op": "attach", "title": "..."}  + exactly one pty master fd via SCM_RIGHTS
      -> {"ok": true, "id": "<terminal id>"}
  {"op": "list"}  -> {"ok": true, "terminals": [{"id", "title", "external"}]}
  errors          -> {"ok": false, "error": "..."}
There is deliberately no way to run a command: a peer can only show a pty it
already owns. Only our own uid and root may connect (SO_PEERCRED). See docs/API.md.
"""

import asyncio
import json
import os
import socket
import stat
import struct
from typing import Awaitable, Callable, List, Optional

import decky

MAX_REQUEST = 4096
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
                return os.path.join(runtime, "decky-terminal", "api.sock")
        except OSError:
            pass
    return os.path.join(decky.DECKY_PLUGIN_RUNTIME_DIR, "api.sock")


def peer_cred(sock: socket.socket):
    """(pid, uid, gid) of the connected peer."""
    return struct.unpack("3i", sock.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize("3i")))


def peer_allowed(uid: int) -> bool:
    return uid == os.getuid() or uid == 0


async def _recv_fds(sock: socket.socket, size: int):
    loop = asyncio.get_running_loop()
    while True:
        try:
            # CLOEXEC: received fds must not leak into shells we spawn
            return socket.recv_fds(sock, size, MAX_FDS, socket.MSG_CMSG_CLOEXEC)
        except BlockingIOError:
            ready = loop.create_future()
            loop.add_reader(sock.fileno(), lambda: ready.done() or ready.set_result(None))
            try:
                await ready
            finally:
                loop.remove_reader(sock.fileno())


class APIServer:
    def __init__(
        self,
        adopt: Callable[[int, str, Optional[int]], Awaitable[str]],
        list_terminals: Callable[[], List[dict]],
        path: Optional[str] = None,
    ):
        self._adopt = adopt
        self._list = list_terminals
        self.path = path or socket_path()
        self._sock: Optional[socket.socket] = None
        self._accept_task: Optional[asyncio.Task] = None
        self._clients = set()

    async def start(self):
        directory = os.path.dirname(self.path)
        os.makedirs(directory, mode=0o700, exist_ok=True)
        st = os.lstat(directory)
        if not stat.S_ISDIR(st.st_mode) or st.st_uid != os.getuid():
            raise PermissionError("%s is not our directory" % directory)
        os.chmod(directory, 0o700)
        try:
            os.unlink(self.path)  # stale socket from a crashed run
        except FileNotFoundError:
            pass
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        try:
            sock.bind(self.path)
            os.chmod(self.path, 0o600)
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
            pid, uid, _ = peer_cred(conn)
            try:
                if not peer_allowed(uid):
                    decky.logger.warning("terminal API: rejected pid %s (uid %s)", pid, uid)
                    raise APIError("permission denied")
                line = await asyncio.wait_for(self._read_request(conn, fds), REQUEST_TIMEOUT)
                response = await self._handle(line, fds, pid)
            except asyncio.TimeoutError:
                response = dict(ok=False, error="timeout")
            except (APIError, ValueError) as e:
                response = dict(ok=False, error=str(e))
            await asyncio.get_running_loop().sock_sendall(conn, json.dumps(response).encode() + b"\n")
        except Exception as e:
            decky.logger.warning("terminal API: request failed: %s", e)
        finally:
            for fd in fds:
                os.close(fd)
            conn.close()

    async def _read_request(self, conn: socket.socket, fds: List[int]) -> bytes:
        # fds go into the caller's list, so they are closed even on timeout
        data = b""
        while b"\n" not in data:
            chunk, received, flags, _ = await _recv_fds(conn, MAX_REQUEST + 1 - len(data))
            fds.extend(received)
            if flags & socket.MSG_CTRUNC:
                raise APIError("too many fds")
            if not chunk:
                break
            data += chunk
            if len(data) > MAX_REQUEST:
                raise APIError("request too large")
        return data.split(b"\n", 1)[0]

    async def _handle(self, line: bytes, fds: List[int], pid: int) -> dict:
        try:
            request = json.loads(line)
        except ValueError:
            raise APIError("invalid JSON")
        if not isinstance(request, dict):
            raise APIError("request must be an object")
        op = request.get("op")
        if op == "list":
            return dict(ok=True, terminals=self._list())
        if op != "attach":
            raise APIError("unknown op")
        if len(fds) != 1:
            raise APIError("attach needs exactly one pty master fd (SCM_RIGHTS)")
        if not os.isatty(fds[0]):
            raise APIError("fd is not a terminal")
        title = request.get("title")
        title = title[:MAX_TITLE] if isinstance(title, str) else ""
        fd = fds.pop()
        try:
            terminal_id = await self._adopt(fd, title, pid)
        except BaseException:
            os.close(fd)
            raise
        decky.logger.info("terminal API: pid %s attached terminal %s", pid, terminal_id)
        return dict(ok=True, id=terminal_id)
