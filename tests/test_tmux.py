import asyncio
import os
import tempfile
import unittest
from unittest import mock

from tests import helpers  # noqa: F401  (sets sys.path)
import decky
from decky_terminal import DeckyTerminal, environment, tmux as tmux_module
from decky_terminal.tmux import Tmux

# never touch the real plugin's tmux server
tmux_module.SOCKET_NAME = "decky-terminal-test-%d" % os.getpid()
HAS_TMUX = environment.which("tmux") is not None


async def wait_for(predicate, timeout=5.0):
    deadline = asyncio.get_running_loop().time() + timeout
    while not await predicate():
        if asyncio.get_running_loop().time() > deadline:
            return False
        await asyncio.sleep(0.05)
    return True


def output_since(terminal_id, start):
    return "".join(
        "".join(str(a) for a in args)
        for event, args in decky.emitted[start:]
        if event == "terminal_output#" + terminal_id
    )


class RecordingTmux(Tmux):
    """A Tmux that never runs a process, to prove the toggle-off path doesn't use tmux."""

    def __init__(self, conf_dir):
        super().__init__("/nonexistent/tmux", conf_dir)
        self.calls = []

    async def run(self, *args, env=None):
        self.calls.append(args)
        return 1, ""

    def schedule_cleanup_if_removed(self, plugin_dir, delay=60):
        self.calls.append(("watchdog",))


class OffTest(unittest.IsolatedAsyncioTestCase):
    async def asyncTearDown(self):
        path = self.dt.get_config_filename()
        if os.path.exists(path):
            os.remove(path)

    async def test_off_never_runs_tmux(self):
        fake = RecordingTmux(tempfile.mkdtemp())
        with mock.patch.object(Tmux, "detect", return_value=fake):
            self.dt = DeckyTerminal()
            await self.dt.append_config({"login_shell": False})
            await self.dt._setup_tmux()
            tid = await self.dt.create_terminal(cmdline="/bin/sh")
            term = self.dt.get_terminal(tid)
            self.assertFalse(term.persistent)
            self.assertEqual(term.command, ["/bin/sh"])
            self.assertFalse(term.serialize()["persistent"])
            term.subscribe()
            await term.send_current_buffer()
            await self.dt.remove_terminal(tid)
            await self.dt.create_terminal(cmdline="/bin/sh")
            await self.dt.uninstall()
        self.assertEqual(fake.calls, [])

    async def test_on_without_tmux_is_a_plain_pty(self):
        with mock.patch.object(Tmux, "detect", return_value=None):
            self.dt = DeckyTerminal()
            await self.dt.append_config({"persistent_sessions": True, "login_shell": False})
            await self.dt._setup_tmux()
            tid = await self.dt.create_terminal(cmdline="/bin/sh")
            self.assertFalse(self.dt.get_terminal(tid).persistent)
            await self.dt.uninstall()


@unittest.skipUnless(HAS_TMUX, "tmux not installed")
class PersistentTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.dt = await self.new_plugin()
        await self.dt.append_config({"persistent_sessions": True, "login_shell": False})
        self.tmux = self.dt.tmux
        self.assertIsNotNone(self.tmux)

    async def asyncTearDown(self):
        await self.dt.unload()
        await self.tmux.kill_server()
        path = self.dt.get_config_filename()
        if os.path.exists(path):
            os.remove(path)

    async def new_plugin(self):
        dt = DeckyTerminal()
        await dt._setup_tmux()
        return dt

    async def create(self):
        tid = await self.dt.create_terminal(cmdline="/bin/sh")
        term = self.dt.get_terminal(tid)
        self.assertTrue(term.persistent)
        term.subscribe()
        await term.send_current_buffer()
        return tid, term

    async def type_and_wait(self, term, line, expect):
        start = len(decky.emitted)
        await term.send_input(line + "\r")

        async def seen():
            return expect in output_since(term.id, start)

        self.assertTrue(await wait_for(seen), output_since(term.id, start)[-300:])

    async def test_session_survives_shutdown_and_is_restored(self):
        tid, term = await self.create()
        await self.type_and_wait(term, "MARK=persist-42; echo ready-$MARK", "ready-persist-42")

        await self.dt.unload()  # plugin stops: shutdown(kill_session=False)
        self.assertTrue(await self.tmux.has_session(tid))

        self.dt = await self.new_plugin()
        restored = self.dt.get_terminal(tid)
        self.assertIsNotNone(restored)
        self.assertTrue(restored.persistent)
        restored.subscribe()
        await restored.send_current_buffer()
        await self.type_and_wait(restored, "echo still-$MARK", "still-persist-42")

    async def test_reattach_resends_modes(self):
        tid, term = await self.create()
        await self.type_and_wait(term, "printf '\\033[?1003h\\033[?1006h\\033[?2004h'; echo modes-$((40+2))", "modes-42")
        first_pid = term.process.pid

        # a view opens again: a blank xterm that has to learn the modes
        start = len(decky.emitted)
        await term.send_current_buffer()

        async def modes_sent():
            out = output_since(tid, start)
            return all(m in out for m in ("\x1b[?1003h", "\x1b[?1006h", "\x1b[?2004h"))

        self.assertTrue(await wait_for(modes_sent), repr(output_since(tid, start)[-300:]))
        self.assertNotEqual(term.process.pid, first_pid)

        async def one_client():
            _, clients = await self.tmux.run("list-clients", "-t", "=" + self.tmux.session_name(tid))
            return len(clients.strip().splitlines()) == 1

        # the old client's hangup reaches the server asynchronously
        self.assertTrue(await wait_for(one_client))
        self.assertLessEqual(len(term._tasks), 3)  # sender + at most the old and current waiters

    async def test_remove_kills_session(self):
        tid, _ = await self.create()
        self.assertTrue(await self.tmux.has_session(tid))
        await self.dt.remove_terminal(tid)
        self.assertFalse(await self.tmux.has_session(tid))
        self.assertIsNone(self.dt.get_terminal(tid))

    async def test_shell_exit_completes_terminal(self):
        tid, term = await self.create()
        await term.send_input("exit\r")

        async def completed():
            return term.completed

        self.assertTrue(await wait_for(completed))
        self.assertFalse(await self.tmux.has_session(tid))

    async def test_uninstall_watchdog_only_kills_when_plugin_dir_is_gone(self):
        tid, _ = await self.create()
        await self.dt.uninstall(cleanup_delay=0.3)  # an update: the plugin dir stays
        await asyncio.sleep(1.0)
        self.assertTrue(await self.tmux.has_session(tid))

        missing = os.path.join(tempfile.mkdtemp(), "removed-plugin")
        with mock.patch.object(decky, "DECKY_PLUGIN_DIR", missing):
            await self.dt.uninstall(cleanup_delay=0.3)

        async def gone():
            return not await self.tmux.has_session(tid)

        self.assertTrue(await wait_for(gone))


if __name__ == "__main__":
    unittest.main()
