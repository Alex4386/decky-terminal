import asyncio
import importlib.util
import json
import os
import time
import unittest

from tests import helpers  # noqa: F401  (sets sys.path)
import decky
from decky_terminal import DeckyTerminal

HAVE_AIOHTTP = importlib.util.find_spec("aiohttp") is not None
if HAVE_AIOHTTP:
    import aiohttp


async def wait_for(predicate, timeout=5.0):
    deadline = time.monotonic() + timeout
    while not predicate():
        if time.monotonic() > deadline:
            raise TimeoutError("condition not met")
        await asyncio.sleep(0.02)


class Client:
    def __init__(self):
        self.received = []
        self.close_code = None

    async def open(self, dt, terminal_id, secret=None):
        endpoint = dt.get_io_endpoint()
        self.session = aiohttp.ClientSession()
        try:
            self.ws = await self.session.ws_connect(
                "http://127.0.0.1:%d/terminal/%s" % (endpoint["port"], terminal_id),
                protocols=[secret or endpoint["secret"]],
            )
        except BaseException:
            await self.session.close()
            raise
        self.reader = asyncio.ensure_future(self._read())
        return self

    async def _read(self):
        async for msg in self.ws:
            if msg.type == aiohttp.WSMsgType.TEXT:
                self.received.append(msg.data)
        self.close_code = self.ws.close_code

    def text(self):
        return "".join(self.received)

    async def send(self, **message):
        await self.ws.send_str(json.dumps(message))

    async def close(self):
        await self.ws.close()
        await self.reader
        await self.session.close()


@unittest.skipUnless(HAVE_AIOHTTP, "aiohttp not installed")
class IOServerTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        decky.emitted.clear()
        self.dt = DeckyTerminal()
        await self.dt.append_config({"login_shell": False})
        await self.dt.setup()
        self.clients = []

    async def asyncTearDown(self):
        for c in self.clients:
            if not c.ws.closed:
                await c.close()
            else:
                await c.session.close()
        await self.dt.unload()
        path = self.dt.get_config_filename()
        if os.path.exists(path):
            os.remove(path)

    async def connect(self, tid):
        client = await Client().open(self.dt, tid)
        self.clients.append(client)
        return client

    async def test_endpoint_has_port_and_secret(self):
        endpoint = self.dt.get_io_endpoint()
        self.assertGreater(endpoint["port"], 0)
        self.assertGreater(len(endpoint["secret"]), 32)

    async def test_rejects_wrong_secret_and_unknown_terminal(self):
        tid = await self.dt.create_terminal(cmdline="/bin/sh")
        with self.assertRaises(aiohttp.WSServerHandshakeError) as ctx:
            await Client().open(self.dt, tid, secret="dt.wrong")
        self.assertEqual(ctx.exception.status, 403)

        client = await self.connect("missing")
        await asyncio.wait_for(client.reader, 5)
        self.assertEqual(client.close_code, 4404)

    async def test_failed_start_releases_runner(self):
        from unittest import mock
        from decky_terminal import io_server

        taken = self.dt.get_io_endpoint()["port"]
        start, servers = io_server.IOServer.start, []

        async def start_on_taken_port(server, host="127.0.0.1", port=0):
            servers.append(server)
            await start(server, host, taken)

        other = DeckyTerminal()
        with mock.patch.object(io_server.IOServer, "start", start_on_taken_port):
            await other.setup()
        self.assertIsNone(other.get_io_endpoint())
        self.assertIsNone(servers[0]._runner)

    def test_non_ascii_protocol_is_rejected_not_crashing(self):
        server = self.dt.io_server
        request = type("R", (), {"headers": {"Sec-WebSocket-Protocol": "dt.\u00e9, x"}})()
        self.assertFalse(server._authorized(request))
        request.headers = {"Sec-WebSocket-Protocol": "x, " + server.endpoint()["secret"]}
        self.assertTrue(server._authorized(request))

    async def test_output_input_resize_and_no_decky_events(self):
        tid = await self.dt.create_terminal(cmdline="/bin/sh")
        client = await self.connect(tid)
        await client.send(r=[30, 100])
        await client.send(i="stty size; echo ws-$((6*7))\n")
        await wait_for(lambda: "ws-42" in client.text() and "30 100" in client.text())

        await client.ws.send_bytes(b"echo bin-\xc3\xb6k\n")
        await wait_for(lambda: "bin-ök" in client.text())

        # terminal content must never go through Decky, which logs it
        self.assertEqual([e for e, _ in decky.emitted if e.startswith("terminal_output#")], [])

    async def test_refresh_replays_only_to_requesting_client(self):
        tid = await self.dt.create_terminal(cmdline="/bin/sh")
        first = await self.connect(tid)
        await first.send(i="echo once-$((1+1))\n")
        await wait_for(lambda: "once-2" in first.text())

        second = await self.connect(tid)
        await second.send(refresh=True)
        await wait_for(lambda: "once-2" in second.text())
        await first.send(i="echo after-$((2+2))\n")
        await wait_for(lambda: "after-4" in first.text() and "after-4" in second.text())
        self.assertEqual(first.text().count("once-2"), 1)
        self.assertEqual(second.text().count("once-2"), 1)

    async def test_decky_and_websocket_receivers_each_get_output_once(self):
        tid = await self.dt.create_terminal(cmdline="/bin/sh")
        client = await self.connect(tid)
        await self.dt.subscribe(tid)
        await client.send(i="echo both-$((3+3))\n")
        await wait_for(lambda: "both-6" in client.text())
        decky_out = lambda: "".join(a[0] for e, a in decky.emitted if e == "terminal_output#" + tid)
        await wait_for(lambda: "both-6" in decky_out())
        self.assertEqual(client.text().count("both-6"), 1)
        self.assertEqual(decky_out().count("both-6"), 1)

    async def test_exit_event_and_remove_closes_with_4404(self):
        tid = await self.dt.create_terminal(cmdline="/bin/sh")
        client = await self.connect(tid)
        await client.send(i="exit 5\n")
        await wait_for(lambda: ("terminal_exit#" + tid, (5,)) in decky.emitted)
        await wait_for(lambda: "[process exited]" in client.text())

        await self.dt.remove_terminal(tid)
        await asyncio.wait_for(client.reader, 5)
        self.assertEqual(client.close_code, 4404)

    async def test_unload_is_fast_with_open_clients(self):
        tid = await self.dt.create_terminal(cmdline="/bin/sh")
        for _ in range(3):
            await self.connect(tid)
        started = time.monotonic()
        await self.dt.unload()
        self.assertLess(time.monotonic() - started, 3.5)
        self.assertIsNone(self.dt.get_io_endpoint())
        for c in self.clients:
            await asyncio.wait_for(c.reader, 5)


if __name__ == "__main__":
    unittest.main()
