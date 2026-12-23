import asyncio
import fcntl
import json
import os
import pty
import shutil
import signal
import socket
import stat
import struct
import subprocess
import sys
import tempfile
import termios
import unittest
from unittest import mock

from tests import helpers  # noqa: F401  (sets sys.path)
import decky
import decky_terminal
from decky_terminal import DeckyTerminal, api_server, peer, terminal as terminal_module, tmux
from decky_terminal_api import client, wire
from tests.test_terminal import output_of, wait_for


def request(path, fds=None, **message):
    with client.Connection(path) as connection:
        connection.send(fds, **message)
        return connection.receive()


class PeerTest(unittest.TestCase):
    def test_peer_allowed(self):
        self.assertTrue(api_server.peer_allowed(os.getuid()))
        self.assertTrue(api_server.peer_allowed(0))
        self.assertFalse(api_server.peer_allowed(os.getuid() + 12345))


class SocketPathTest(unittest.TestCase):
    def test_follows_the_uid(self):
        with tempfile.TemporaryDirectory() as runtime, mock.patch.dict(os.environ, XDG_RUNTIME_DIR=runtime):
            self.assertEqual(api_server.socket_path(), os.path.join(runtime, "decky-terminal.sock"))
            # root's directory in Decky's environment, and a uid without one
            with mock.patch.object(api_server.os, "getuid", return_value=54321):
                self.assertEqual(api_server.socket_path(), os.path.join(decky.DECKY_PLUGIN_RUNTIME_DIR, "decky-terminal.sock"))


class ReplayTest(unittest.TestCase):
    def test_queries_are_dropped_and_output_is_kept(self):
        queries = [b"\x1b[c", b"\x1b[>c", b"\x1b[6n", b"\x1b[?6n", b"\x1b[>q", b"\x1b[?2026$p", b"\x1b[?u", b"\x1b[18t",
                   b"\x1bP+q544e\x1b\\", b"\x1bP$qm\x1b\\", b"\x1b]11;?\x07", b"\x1b]4;1;?\x1b\\"]
        self.assertEqual(terminal_module.QUERY.sub(b"", b"a".join(queries)), b"a" * (len(queries) - 1))
        output = b"\x1b[1;31mred\x1b[0m\x1b[2J\x1b[?1049h\x1b[>4;1m\x1b]0;title?\x07\x1b]11;#fff\x07\x1b[22;0;0t\x1b[3 q"
        self.assertEqual(terminal_module.QUERY.sub(b"", output), output)

    def test_reports_are_not_typed_keys(self):
        for report in (b"\x1b[?62;4c", b"\x1b[>0;276;0c", b"\x1b[5;9R", b"\x1b[0n", b"\x1b[?2026;2$y", b"\x1b]11;rgb:0/0/0\x07",
                       b"\x1bP>|xterm\x1b\\", b"\x1b[?1;2c\x1b[1;1R"):
            self.assertTrue(terminal_module.REPORT.fullmatch(report), report)
        for typed in (b"c", b"\x1b", b"\x1b[A", b"\x1b[1;5D", b"\x1b[I", b"\x1b[15~", b"\x1b[<0;1;1M", b"\x1b[200~hi\x1b[201~", b"\x1b[97;5u"):
            self.assertFalse(terminal_module.REPORT.fullmatch(typed), typed)


class PeerCredTest(unittest.TestCase):
    def test_peer_is_us(self):
        ours, theirs = socket.socketpair(socket.AF_UNIX)
        with ours, theirs:
            pid, uid = peer.peer_cred(ours)
        self.assertEqual(uid, os.getuid())
        self.assertIn(pid, (os.getpid(), None))

    def test_not_a_unix_socket(self):
        with socket.socket() as sock, self.assertRaises(OSError):
            peer.peer_cred(sock)


class APIServerTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.dir = tempfile.mkdtemp(prefix="dt-api-")
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.path = os.path.join(self.dir, "run", "decky-terminal.sock")
        patcher = mock.patch.object(api_server, "socket_path", return_value=self.path)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.dt = DeckyTerminal()
        await self.dt.append_config({"external_api": True})
        self.assertIsNotNone(self.dt.api_server)
        decky.emitted.clear()

    async def asyncTearDown(self):
        await self.dt.unload()
        os.remove(self.dt.get_config_filename())

    async def call(self, fds=None, **message):
        return await asyncio.to_thread(request, self.path, fds, **message)

    async def error(self, fds=None, **message):
        return (await self.call(fds, **message))["error"]["message"]

    async def spawn(self, *command, **options):
        return (await self.call(spawn=dict(command=list(command), **options)))["created"]["id"]

    async def test_socket_is_private(self):
        self.assertEqual(stat.S_IMODE(os.stat(self.path).st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(os.stat(os.path.dirname(self.path)).st_mode), 0o700)

    async def test_toggle_stops_and_starts_live(self):
        self.assertTrue(os.access(helpers.SCRIPT_PATH, os.X_OK))
        await self.dt.append_config({"external_api": False})
        self.assertIsNone(self.dt.api_server)
        self.assertFalse(os.path.exists(self.path))
        self.assertFalse(os.path.exists(helpers.SCRIPT_PATH))
        await self.dt.append_config({"external_api": True})
        self.assertEqual(await self.call(list={}), {"terminals": {}})

    async def test_a_stopping_server_keeps_the_next_ones_socket(self):
        following = api_server.APIServer(self.dt)
        await following.start()
        try:
            await self.dt.api_server.stop()
            self.assertEqual(await self.call(list={}), {"terminals": {}})
        finally:
            await following.stop()
        self.assertFalse(os.path.exists(self.path))

    async def test_leaves_someone_elses_script_alone(self):
        await self.dt.append_config({"external_api": False})
        with open(helpers.SCRIPT_PATH, "w") as f:
            f.write("mine")
        self.addCleanup(os.remove, helpers.SCRIPT_PATH)
        await self.dt.append_config({"external_api": True})
        await self.dt.append_config({"external_api": False})
        with open(helpers.SCRIPT_PATH) as f:
            self.assertEqual(f.read(), "mine")

    async def test_spawn_list_kill(self):
        terminal_id = await self.spawn("sh", "-c", "pwd; stty size; exec sleep 60", cwd="/usr", size=dict(rows=30, cols=90))
        terminal = self.dt.get_terminal(terminal_id)
        await wait_for(lambda: b"/usr\r\n30 90" in terminal._replay)
        listed, = (await self.call(list={}))["terminals"]["terminals"]
        self.assertEqual((listed["id"], listed["title"], listed["size"], listed["exited"]),
                         (terminal_id, "sh -c pwd; stty size; exec sleep 60", dict(rows=30, cols=90), False))
        self.assertEqual(await self.call(kill=dict(id=terminal_id)), {"killed": {}})
        self.assertEqual(self.dt.get_terminal_ids(), [])
        self.assertEqual([e for e, _ in decky.emitted if e == "terminals_changed"], ["terminals_changed"] * 2)

    async def test_spawn_default_shell(self):
        terminal = self.dt.get_terminal(await self.spawn())
        self.assertEqual(terminal.command[0], await self.dt.get_default_shell())

    async def test_spawn_errors(self):
        self.assertEqual(await self.error(spawn=dict(command=["no-such-command-x"])), "command not found: no-such-command-x")
        self.assertEqual(await self.error(spawn=dict(cwd="/no/such")), "no such directory: /no/such")
        self.assertEqual(await self.error(spawn=dict(cwd="relative")), "no such directory: relative")
        self.assertIn("No such file", await self.error(spawn=dict(command=["/no/such"])))
        self.assertEqual(self.dt.get_terminal_ids(), [])

    async def test_bad_requests(self):
        self.assertEqual(await self.error(), "unknown request")
        self.assertEqual(await self.error(input=b"x"), "unknown request")
        for kind in ("attach", "kill"):
            self.assertEqual(await self.error(**{kind: dict(id="nope")}), "no such terminal")

        def raw(data):
            with client.Connection(self.path) as connection:
                connection.sock.sendall(data)
                return connection.receive()["error"]["message"]

        self.assertEqual(await asyncio.to_thread(raw, wire.HEADER.pack(api_server.MAX_REQUEST + 1)), "request too large")
        self.assertEqual(await asyncio.to_thread(raw, wire.HEADER.pack(2) + b"\x12\x7f"), "truncated message")
        with mock.patch.object(api_server, "REQUEST_TIMEOUT", 0.1):
            self.assertEqual(await asyncio.to_thread(raw, b"\0"), "timeout")

    async def test_wrong_uid_rejected(self):
        with mock.patch.object(api_server, "peer_cred", return_value=(1, os.getuid() + 12345)):
            self.assertEqual(await self.error(spawn=dict(command=["sh"])), "permission denied")
        self.assertEqual(self.dt.get_terminal_ids(), [])

    # ATTACH ================================================
    async def attach(self, terminal_id, rows=24, cols=80):
        """An attached connection, driven from this event loop."""
        connection = client.Connection(self.path)
        self.addCleanup(connection.sock.close)
        await asyncio.to_thread(connection.request, attach=dict(id=terminal_id, size=dict(rows=rows, cols=cols)))
        return connection

    async def read_until(self, connection, needle):
        data = b""
        while needle not in data:
            response = await asyncio.wait_for(asyncio.to_thread(connection.receive), 5)
            data += response["output"]
        return data

    async def test_attach_replays_streams_and_resizes(self):
        terminal_id = await self.spawn("sh", "-c", "echo before; read x; echo got:$x; stty size; exit 3")
        terminal = self.dt.get_terminal(terminal_id)
        await wait_for(lambda: b"before" in terminal._replay)
        await terminal.change_window_size(20, 70)  # the page
        connection = await self.attach(terminal_id, 33, 99)
        self.assertTrue((await self.read_until(connection, b"before")).startswith(terminal_module.CLEAR))
        self.assertEqual((terminal.rows, terminal.cols), (33, 99))
        await terminal.change_window_size(21, 71)
        self.assertEqual((terminal.rows, terminal.cols), (33, 99))
        connection.send(resize=dict(rows=34, cols=98))
        connection.send(input=b"hi\r")
        await self.read_until(connection, b"[process exited]")
        self.assertIn(b"got:hi\r\n34 98", terminal._replay)
        self.assertEqual(await asyncio.to_thread(connection.receive), {"exited": {"exit_code": 3}})
        self.assertIsNone(await asyncio.to_thread(connection.receive))
        # attaching again shows how it ended
        connection = await self.attach(terminal_id)
        await self.read_until(connection, b"got:hi")
        self.assertEqual(await asyncio.to_thread(connection.receive), {"exited": {"exit_code": 3}})

    async def test_detach_gives_the_size_back(self):
        terminal_id = await self.spawn("sleep", "60")
        terminal = self.dt.get_terminal(terminal_id)
        await terminal.change_window_size(20, 70)
        first, second = await self.attach(terminal_id, 30, 90), await self.attach(terminal_id, 40, 100)
        self.assertEqual((terminal.rows, terminal.cols), (40, 100))
        second.send(detach={})
        await wait_for(lambda: terminal.rows == 30)
        first.sock.close()
        await wait_for(lambda: terminal.rows == 20)
        self.assertEqual(terminal.viewers, [])
        self.assertFalse(terminal.completed)

    async def test_kill_and_stop_end_attached_clients(self):
        connection = await self.attach(await self.spawn("sleep", "60"))
        await self.call(kill=dict(id=self.dt.get_terminal_ids()[0]))
        self.assertIn("output", await asyncio.to_thread(connection.receive))
        self.assertEqual(await asyncio.to_thread(connection.receive), {"closed": {}})
        connection = await self.attach(await self.spawn("sleep", "60"))
        await self.dt.append_config({"external_api": False})
        await asyncio.to_thread(connection.receive)
        self.assertIsNone(await asyncio.to_thread(connection.receive))
        self.assertEqual(len(self.dt.get_terminal_ids()), 1)

    async def test_only_the_last_client_answers_queries(self):
        terminal_id = await self.spawn("sh", "-c", "stty raw -echo; echo ready; cat -v")
        terminal = self.dt.get_terminal(terminal_id)
        await wait_for(lambda: b"ready" in terminal._replay)
        first, last = await self.attach(terminal_id), await self.attach(terminal_id)
        await terminal.send_input("\x1b[?1;2c")
        first.send(input=b"\x1b[5;9R")
        first.send(input=b"A")
        await wait_for(lambda: b"A" in terminal._replay)
        last.send(input=b"\x1b[7;7R")
        await wait_for(lambda: b"7;7R" in terminal._replay)
        self.assertNotIn(b"1;2c", terminal._replay)
        self.assertNotIn(b"5;9R", terminal._replay)

    @unittest.skipUnless(shutil.which("tmux"), "tmux is not installed")
    async def test_attach_to_a_persistent_terminal(self):
        # a tmux server of its own, gone with its socket: other tests check that none exists
        name = "decky-terminal-api-test-%d" % os.getpid()
        patcher = mock.patch.object(tmux, "SOCKET_NAME", name)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(lambda: os.path.exists(path) and os.remove(path))
        path = "/tmp/tmux-%d/%s" % (os.getuid(), name)

        async def stop_tmux():
            await self.dt.tmux.kill_server()

        self.addAsyncCleanup(stop_tmux)
        await self.dt.append_config({"persistent_sessions": True})
        await self.dt._setup_tmux()
        terminal_id = await self.spawn("sh", "-c", "echo before; read x; echo got:$x; read y", cwd="/usr", title="keep me")
        self.addAsyncCleanup(self.dt.remove_terminal, terminal_id)
        self.assertTrue(self.dt.get_terminal(terminal_id).persistent)
        await asyncio.sleep(0.5)
        connection = await self.attach(terminal_id, 30, 90)
        await self.read_until(connection, b"before")
        self.assertEqual(self.dt.get_terminal(terminal_id).title, "keep me")
        connection.send(input=b"hi\r")
        await self.read_until(connection, b"got:hi")
        connection.sock.close()
        connection = await self.attach(terminal_id, 30, 90)
        await self.read_until(connection, b"got:hi")
        connection.send(input=b"\r")
        with self.assertRaises(KeyError) as ended:
            await self.read_until(connection, b"never")
        self.assertEqual(ended.exception.args, ("output",))

    async def test_only_answered_queries_are_left_out_of_a_replay(self):
        terminal_id = await self.spawn("sh", "-c", r"stty raw -echo; printf 'a\033[cb'; read x; printf 'c\033[6nd'; sleep 60")
        terminal = self.dt.get_terminal(terminal_id)
        await wait_for(lambda: terminal._replay.endswith(b"b"))
        # nobody was there to answer the first one yet
        connection = await self.attach(terminal_id)
        self.assertTrue((await self.read_until(connection, b"b")).endswith(b"a\x1b[cb"))
        connection.send(input=b"\n")
        await self.read_until(connection, b"d")
        connection.sock.close()
        await wait_for(lambda: not terminal.viewers)
        connection = await self.attach(terminal_id)
        self.assertTrue((await self.read_until(connection, b"d")).endswith(b"abcd"))
        # the page too
        await self.dt.subscribe(terminal_id)
        await terminal.send_current_buffer()
        await wait_for(lambda: output_of(terminal_id) == "\x1bcabcd")

    async def test_a_replay_only_has_the_last_focus_mode(self):
        on, off = b"\x1b[?1004h", b"\x1b[?1004l"
        for output, expected in (
            (b"plain", b"plain"),
            (b"a" + on + b"b" + off + b"c", b"ab" + off + b"c"),
            (b"a" + on + b"b" + off + b"c" + on + b"d", b"abc" + on + b"d"),
        ):
            terminal = terminal_module.Terminal("focus", ["true"], env={}, cwd="/")
            terminal._replay += output
            self.assertEqual(terminal._replay_output(), expected)

    async def test_slow_client_gets_a_fresh_replay(self):
        terminal_id = await self.spawn("sh", "-c", "read x; seq 1 400000; echo finished; sleep 60")
        terminal = self.dt.get_terminal(terminal_id)
        connection = await self.attach(terminal_id)
        connection.send(input=b"\r")
        await wait_for(lambda: b"finished" in terminal._replay, 20)
        data = await self.read_until(connection, b"finished")
        self.assertLess(len(data), 2700000)
        self.assertEqual(data.count(terminal_module.CLEAR), 2)

    # SHARE =================================================
    async def test_share_from_child_process(self):
        proc = await asyncio.create_subprocess_exec(
            helpers.SCRIPT_PATH, "share", "-t", "job", "--", "sh", "-c", "read x; echo got:$x; exit 4",
            stderr=asyncio.subprocess.DEVNULL,
        )
        await wait_for(lambda: self.dt.get_terminal_ids())
        terminal_id = self.dt.get_terminal_ids()[0]
        terminal = self.dt.get_terminal(terminal_id)
        data = terminal.serialize()
        self.assertTrue(data["external"])
        # the BSDs only tell the uid
        self.assertIn(data["peer_pid"], [proc.pid] if sys.platform in ("linux", "darwin") else [None])
        self.assertEqual(data["title"], "job")

        await self.dt.subscribe(terminal_id)
        await terminal.send_input("hi\n")
        await wait_for(lambda: "got:hi" in output_of(terminal_id))
        # child exits -> last slave closes -> EOF/EIO on the master ends the terminal
        await wait_for(lambda: terminal.completed)
        self.assertIn(("terminal_exit#" + terminal_id, (None,)), decky.emitted)
        self.assertEqual(await asyncio.wait_for(proc.wait(), 5), 4)

    async def test_share_fd(self):
        master, slave = pty.openpty()
        self.addCleanup(os.close, slave)
        try:
            result = await asyncio.to_thread(subprocess.run, [helpers.SCRIPT_PATH, "share", "--fd", str(master)],
                                             pass_fds=[master], capture_output=True, text=True)
        finally:
            os.close(master)
        self.assertEqual(result.stdout.split(), self.dt.get_terminal_ids())

    async def test_share_without_fd_or_with_non_tty(self):
        self.assertEqual(await self.error(share={}), "share needs exactly one pty master fd (SCM_RIGHTS)")
        r, w = os.pipe()
        try:
            self.assertEqual(await self.error([r], share={}), "fd is not a terminal")
        finally:
            os.close(r)
            os.close(w)
        self.assertEqual(self.dt.get_terminal_ids(), [])

    async def test_unload_stops_api_before_terminals(self):
        await self.spawn("sleep", "60")
        terminal = self.dt.get_terminal(self.dt.get_terminal_ids()[0])
        seen = []
        shutdown = terminal.shutdown

        async def record(**kwargs):
            # no request may land while terminals shut down, or its terminal is never closed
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
                for expected in ("created", "error"):
                    master, slave = pty.openpty()
                    slaves.append(slave)
                    try:
                        reply = await self.call([master], share={})
                    finally:
                        os.close(master)
                    self.assertIn(expected, reply)
            self.assertEqual(reply["error"]["message"], "too many external terminals")
            self.assertEqual(len(self.dt.get_terminal_ids()), 1)
        finally:
            for fd in slaves:
                os.close(fd)

    # COMMAND LINE ==========================================
    async def cli(self, *args, **env):
        environ = {k: v for k, v in os.environ.items() if k != "DECKY_TERMINAL"}
        result = await asyncio.to_thread(subprocess.run, [helpers.SCRIPT_PATH, *args], capture_output=True, text=True,
                                         stdin=subprocess.DEVNULL, env={**environ, **env})
        return result.returncode, result.stdout, result.stderr

    async def test_cli_without_a_terminal(self):
        code, out, _ = await self.cli("spawn", "-d", "-t", "Build", "-c", "/usr", "--", "sleep", "60")
        self.assertEqual((code, out.strip()), (0, self.dt.get_terminal_ids()[0]))
        self.assertEqual(self.dt.get_terminal(out.strip()).cwd, "/usr")
        _, listing, _ = await self.cli("ls")
        self.assertRegex(listing, r"ID .*TITLE\n%s  running +80x24 +0 +Build\n" % out[:8])
        self.assertEqual(json.loads((await self.cli("ls", "--json"))[1])[0]["title"], "Build")
        self.assertEqual((await self.cli("attach"))[::2], (1, "decky-terminal: attach needs a terminal\n"))
        self.assertEqual((await self.cli("kill", "nope"))[::2], (1, "decky-terminal: no terminal 'nope'\n"))
        self.assertEqual((await self.cli("kill", "build"))[0], 0)
        self.assertEqual(self.dt.get_terminal_ids(), [])

    async def test_cli_when_off(self):
        code, _, err = await self.cli("ls", DECKY_TERMINAL_SOCKET=self.path + ".no")
        self.assertEqual(code, 1)
        self.assertIn("Is Decky Terminal running", err)

    async def test_cli_attach_detach(self):
        term = UserTerminal([helpers.SCRIPT_PATH, "spawn", "--", "sh", "-c", "stty -echo; while read x; do echo got:$x | cat -v; done; exit 5"])
        self.addCleanup(term.close)
        before = termios.tcgetattr(term.master)
        await wait_for(lambda: self.dt.get_terminal_ids())
        terminal = self.dt.get_terminal(self.dt.get_terminal_ids()[0])
        await wait_for(lambda: terminal.viewers)
        self.assertEqual((terminal.rows, terminal.cols), (31, 91))
        term.type(b"one\r")
        await term.expect(b"got:one")
        term.type(b"\x01a\x1b[97;5ua\x01\x01b\r")
        await term.expect(b"got:^A^A^Ab")
        term.resize(32, 92)
        await wait_for(lambda: terminal.rows == 32)
        term.type(b"\x01d")
        self.assertEqual(await term.wait(), 0)
        await term.expect(b"[detached from sh -c")
        self.assertEqual(termios.tcgetattr(term.master), before)
        self.assertFalse(terminal.completed)

        again = UserTerminal([helpers.SCRIPT_PATH, "a", terminal.id[:6]])
        self.addCleanup(again.close)
        await again.expect(b"got:one")
        again.type(b"\x04")
        self.assertEqual(await again.wait(), 5)

    async def test_cli_restores_the_terminal_when_terminated(self):
        await self.spawn("sh", "-c", "printf '\\033[?1049h'; sleep 60")
        term = UserTerminal([helpers.SCRIPT_PATH, "attach"])
        self.addCleanup(term.close)
        before = termios.tcgetattr(term.master)
        await term.expect(b"\x1b[?1049h")
        os.killpg(term.process.pid, signal.SIGTERM)
        self.assertEqual(await term.wait(), 128 + signal.SIGTERM)
        await term.expect(b"\x1b[?1049l")
        self.assertEqual(termios.tcgetattr(term.master), before)

    async def test_cli_does_not_nest(self):
        await self.spawn("sleep", "60")
        with mock.patch.dict(os.environ, DECKY_TERMINAL="1"):
            term = UserTerminal([helpers.SCRIPT_PATH, "attach"], nested=True)
            self.addCleanup(term.close)
            self.assertEqual(await term.wait(), 1)
            await term.expect(b"already inside")


class UserTerminal:
    """The terminal a person runs decky-terminal in."""

    def __init__(self, argv, nested=False):
        self.master, slave = pty.openpty()
        self.output = b""
        self.resize(31, 91)
        env = {k: v for k, v in os.environ.items() if nested or k != "DECKY_TERMINAL"}
        # from a shell, like a person: BSD drops a terminal's unread output when its session leader exits
        shell = ["/bin/sh", "-c", 'trap : TERM; "$@"; code=$?; sleep 0.3; exit $code', "sh"]
        self.process = subprocess.Popen(shell + argv, stdin=slave, stdout=slave, stderr=slave, start_new_session=True, env=env,
                                        preexec_fn=lambda: fcntl.ioctl(0, termios.TIOCSCTTY, 0))
        self.slave = slave  # kept, so the attributes can still be read after it exits
        os.set_blocking(self.master, False)

    def resize(self, rows, cols):
        fcntl.ioctl(self.master, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))

    def type(self, data):
        os.write(self.master, data)

    def _read(self):
        try:
            self.output += os.read(self.master, 65536)
        except BlockingIOError:
            pass
        return True

    async def expect(self, needle):
        try:
            await wait_for(lambda: self._read() and needle in self.output)
        except TimeoutError:
            raise AssertionError("%r not in %r" % (needle, self.output))

    async def wait(self):
        await wait_for(lambda: self._read() and self.process.poll() is not None)
        return self.process.returncode

    def close(self):
        if self.process.poll() is None:
            os.killpg(self.process.pid, signal.SIGKILL)
        self.process.wait()
        os.close(self.master)
        os.close(self.slave)


class APIServerOffTest(unittest.IsolatedAsyncioTestCase):
    async def test_off_by_default(self):
        dt = DeckyTerminal()
        with mock.patch.object(api_server, "socket_path", side_effect=AssertionError("must not start")):
            await dt.sync_api_server()
        self.assertIsNone(dt.api_server)
