"""Private WebSocket channel for terminal input and output.

Decky's frontend logs every call() argument and every emitted event verbatim
into Steam's log files (~/.local/share/Steam/logs/webhelper_js.txt). Terminal
I/O therefore bypasses Decky: the page connects straight to this server on
127.0.0.1. The secret is sent as the WebSocket subprotocol, so it never
appears in a URL.

Client -> server text frames are JSON:
  {"i": "<input>"}          keyboard input (UTF-8 text)
  {"r": [rows, cols]}       resize
  {"refresh": true}         repaint the whole screen
Client -> server binary frames are raw bytes for the pty (e.g. X10 mouse reports).
Server -> client text frames are terminal output.
"""

import asyncio
import json
import secrets
from typing import Callable, Optional, Set

import decky
from aiohttp import WSMsgType, web

PROTOCOL_PREFIX = "dt."
CLOSE_NOT_FOUND = 4404


class IOServer:
    def __init__(self, get_terminal: Callable[[str], Optional[object]]):
        self._get_terminal = get_terminal
        self._protocol = PROTOCOL_PREFIX + secrets.token_urlsafe(32)
        self._runner: Optional[web.AppRunner] = None
        self._sockets: Set[web.WebSocketResponse] = set()
        self.port: Optional[int] = None

    async def start(self, host: str = "127.0.0.1", port: int = 0):
        app = web.Application()
        app.router.add_get("/terminal/{id}", self._handle)
        # Decky gives plugins only a few seconds to stop; don't wait for clients
        try:
            self._runner = web.AppRunner(app, access_log=None, handle_signals=False, shutdown_timeout=1.0)
        except TypeError:  # aiohttp < 3.9
            self._runner = web.AppRunner(app, access_log=None, handle_signals=False)
        await self._runner.setup()
        site = web.TCPSite(self._runner, host, port)
        await site.start()
        addresses = getattr(self._runner, "addresses", None)
        self.port = addresses[0][1] if addresses else site._server.sockets[0].getsockname()[1]
        decky.logger.info("terminal I/O server listening on %s:%s", host, self.port)

    async def stop(self):
        for ws in list(self._sockets):
            try:
                await asyncio.wait_for(ws.close(code=1012, message=b"plugin restarting"), 1)
            except Exception:
                pass
        self._sockets.clear()
        if self._runner is not None:
            await self._runner.cleanup()
            self._runner = None

    def endpoint(self) -> dict:
        # the secret is the whole subprotocol; the client offers it verbatim
        return dict(port=self.port, secret=self._protocol)

    def _authorized(self, request: web.Request) -> bool:
        offered = request.headers.get("Sec-WebSocket-Protocol", "")
        expected = self._protocol.encode()
        # bytes: compare_digest raises TypeError on non-ASCII str
        return any(secrets.compare_digest(p.strip().encode("utf-8", "replace"), expected) for p in offered.split(","))

    async def _handle(self, request: web.Request):
        if not self._authorized(request):
            return web.Response(status=403)

        ws = web.WebSocketResponse(protocols=[self._protocol], heartbeat=30, max_msg_size=16 * 1024 * 1024)
        await ws.prepare(request)
        self._sockets.add(ws)
        try:
            await self._serve(request, ws)
        finally:
            self._sockets.discard(ws)
        return ws

    async def _serve(self, request: web.Request, ws: web.WebSocketResponse):
        terminal = self._get_terminal(request.match_info["id"])
        if terminal is None:
            await ws.close(code=CLOSE_NOT_FOUND, message=b"terminal not found")
            return

        terminal.attach(ws)
        try:
            async for msg in ws:
                if msg.type == WSMsgType.TEXT:
                    await self._on_text(terminal, ws, msg.data)
                elif msg.type == WSMsgType.BINARY:
                    await terminal.send_bytes(msg.data)
        finally:
            terminal.detach(ws)

    async def _on_text(self, terminal, ws, data: str):
        try:
            message = json.loads(data)
        except ValueError:
            return
        if not isinstance(message, dict):
            return
        if isinstance(message.get("i"), str):
            await terminal.send_input(message["i"])
        size = message.get("r")
        if isinstance(size, list) and len(size) == 2 and all(isinstance(n, int) for n in size):
            await terminal.change_window_size(size[0], size[1])
        if message.get("refresh"):
            await terminal.send_current_buffer(ws)
