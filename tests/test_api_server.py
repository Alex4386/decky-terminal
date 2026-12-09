import asyncio
import json
import os
import pty
import shutil
import socket
import stat
import sys
import tempfile
import unittest
from unittest import mock

from tests import helpers  # noqa: F401  (sets sys.path)
import decky
import decky_terminal
from decky_terminal import DeckyTerminal, api_server
from tests.test_terminal import output_of, wait_for

ATTACH_SCRIPT = os.path.join(helpers.ROOT, "scripts", "decky_terminal_attach.py")


def request(path, message, fds=()):
    with socket.socket(socket.AF_UNIX) as s:
        s.connect(path)
        socket.send_fds(s, [message if isinstance(message, bytes) else json.dumps(message).encode() + b"\n"], list(fds))
        return json.loads(s.makefile().readline())


class PeerTest(unittest.TestCase):
    def test_peer_allowed(self):
        self.assertTrue(api_server.peer_allowed(os.getuid()))
        self.assertTrue(api_server.peer_allowed(0))
        self.assertFalse(api_server.peer_allowed(os.getuid() + 12345))


class APIServerTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.dir = tempfile.mkdtemp(prefix="dt-api-")
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.path = os.path.join(self.dir, "decky-terminal", "api.sock")
        patcher = mock.patch.object(api_server, "socket_path", return_value=self.path)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.dt = DeckyTerminal()
        await self.dt.append_config({"external_api": True})
        self.assertIsNotNone(self.dt.api_server)

    async def asyncTearDown(self):
        await self.dt.unload()
        os.remove(self.dt.get_config_filename())

    async def call(self, message, fds=()):
        return await asyncio.to_thread(request, self.path, message, fds)

    async def test_socket_and_directory_are_private(self):
        self.assertEqual(stat.S_IMODE(os.stat(self.path).st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(os.stat(os.path.dirname(self.path)).st_mode), 0o700)

    async def test_toggle_stops_and_starts_live(self):
        await self.dt.append_config({"external_api": False})
        self.assertIsNone(self.dt.api_server)
        self.assertFalse(os.path.exists(self.path))
        await self.dt.append_config({"external_api": True})
        self.assertEqual((await self.call({"op": "list"}))["ok"], True)

    async def test_attach_from_child_process(self):
        decky.emitted.clear()
        proc = await asyncio.create_subprocess_exec(
            sys.executable, ATTACH_SCRIPT, "--socket", self.path, "--title", "job", "--",
            "sh", "-c", "read x; echo got:$x",
        )
        await wait_for(lambda: self.dt.get_terminal_ids())
        terminal_id = self.dt.get_terminal_ids()[0]
        terminal = self.dt.get_terminal(terminal_id)
        data = terminal.serialize()
        self.assertTrue(data["external"])
        self.assertEqual(data["peer_pid"], proc.pid)
        self.assertEqual(data["title"], "job")
        listed = await self.call({"op": "list"})
        self.assertEqual(listed["terminals"], [dict(id=terminal_id, title="job", external=True)])

        await self.dt.subscribe(terminal_id)
        await terminal.send_input("hi\n")
        await wait_for(lambda: "got:hi" in output_of(terminal_id))
        # child exits -> last slave closes -> EOF/EIO on the master ends the terminal
        await wait_for(lambda: terminal.completed)
        self.assertIn(("terminal_exit#" + terminal_id, (None,)), decky.emitted)
        self.assertEqual(await asyncio.wait_for(proc.wait(), 5), 0)

    async def test_attach_without_fd_or_with_non_tty(self):
        self.assertEqual(await self.call({"op": "attach"}), dict(ok=False, error="attach needs exactly one pty master fd (SCM_RIGHTS)"))
        r, w = os.pipe()
        try:
            self.assertEqual((await self.call({"op": "attach"}, [r]))["error"], "fd is not a terminal")
        finally:
            os.close(r)
            os.close(w)
        self.assertEqual(self.dt.get_terminal_ids(), [])

    async def test_bad_requests(self):
        self.assertEqual((await self.call(b"nope\n"))["error"], "invalid JSON")
        self.assertEqual((await self.call({"op": "exec", "command": ["sh"]}))["error"], "unknown op")
        self.assertEqual((await self.call(b"x" * (api_server.MAX_REQUEST + 10)))["error"], "request too large")

    async def test_wrong_uid_rejected(self):
        master, slave = pty.openpty()
        try:
            with mock.patch.object(api_server, "peer_cred", return_value=(1, os.getuid() + 12345, 1)):
                reply = await self.call({"op": "attach"}, [master])
            self.assertEqual(reply, dict(ok=False, error="permission denied"))
            self.assertEqual(self.dt.get_terminal_ids(), [])
        finally:
            os.close(master)
            os.close(slave)

    async def test_unload_stops_api_before_terminals(self):
        master, slave = pty.openpty()
        self.addCleanup(os.close, slave)
        try:
            self.assertTrue((await self.call({"op": "attach"}, [master]))["ok"])
        finally:
            os.close(master)
        terminal = self.dt.get_terminal(self.dt.get_terminal_ids()[0])
        seen = []
        shutdown = terminal.shutdown

        async def record(**kwargs):
            # no attach may land while terminals shut down, or it is never closed
            seen.append(self.dt.api_server)
            await shutdown(**kwargs)

        terminal.shutdown = record
        await self.dt.unload()
        self.assertEqual(seen, [None])
        self.assertFalse(os.path.exists(self.path))

    async def test_external_terminal_cap(self):
        slaves = []
        try:
            with mock.patch.object(decky_terminal, "MAX_EXTERNAL_TERMINALS", 1):
                for expected in (True, False):
                    master, slave = pty.openpty()
                    slaves.append(slave)
                    try:
                        reply = await self.call({"op": "attach"}, [master])
                    finally:
                        os.close(master)
                    self.assertEqual(reply["ok"], expected)
            self.assertEqual(reply["error"], "too many external terminals")
            self.assertEqual(len(self.dt.get_terminal_ids()), 1)
        finally:
            for fd in slaves:
                os.close(fd)


class APIServerOffTest(unittest.IsolatedAsyncioTestCase):
    async def test_off_by_default(self):
        dt = DeckyTerminal()
        with mock.patch.object(api_server, "socket_path", side_effect=AssertionError("must not start")):
            await dt.sync_api_server()
        self.assertIsNone(dt.api_server)
