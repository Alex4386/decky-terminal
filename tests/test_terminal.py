import asyncio
import fcntl
import os
import re
import shutil
import struct
import termios
import unittest

from tests import helpers  # noqa: F401  (sets sys.path)
import decky
from decky_terminal import environment
from decky_terminal import terminal as terminal_module
from decky_terminal.terminal import OutputScanner, Terminal


async def wait_for(predicate, timeout=5.0):
    deadline = asyncio.get_running_loop().time() + timeout
    while not predicate():
        if asyncio.get_running_loop().time() > deadline:
            raise TimeoutError("condition not met")
        await asyncio.sleep(0.02)


def output_of(terminal_id):
    return "".join(
        "".join(str(a) for a in args)
        for event, args in decky.emitted
        if event == "terminal_output#" + terminal_id
    )


def is_dead(pid):
    try:
        with open("/proc/%d/stat" % pid) as f:
            return f.read().rsplit(")", 1)[1].split()[0] == "Z"
    except FileNotFoundError:
        return True


class ScannerTest(unittest.TestCase):
    def test_bell_outside_osc(self):
        self.assertEqual(OutputScanner().feed(b"hi\x07"), (1, None))

    def test_bel_terminating_title_is_not_a_bell(self):
        self.assertEqual(OutputScanner().feed(b"\x1b]0;Claude Code\x07"), (0, "Claude Code"))

    def test_st_terminator_and_split_chunks(self):
        s = OutputScanner()
        self.assertEqual(s.feed(b"\x1b]2;sp"), (0, None))
        self.assertEqual(s.feed(b"lit \xe2\x9c"), (0, None))
        self.assertEqual(s.feed(b"\xbb\x1b\\\x07"), (1, "split ✻"))

    def test_bel_inside_dcs_ignored(self):
        self.assertEqual(OutputScanner().feed(b"\x1bPtmux;\x07\x1b\\"), (0, None))

    def test_other_osc_is_not_a_title(self):
        self.assertEqual(OutputScanner().feed(b"\x1b]9;notify\x07"), (0, None))


class TerminalTest(unittest.IsolatedAsyncioTestCase):
    shell = ["/bin/sh"]

    async def asyncSetUp(self):
        decky.emitted.clear()
        self.term = Terminal("t-1", self.shell, env=environment.terminal_env(), cwd=environment.home_dir())
        self.term.subscribe()
        await self.term.start()

    async def asyncTearDown(self):
        await self.term.shutdown()

    async def test_echo_roundtrip(self):
        await self.term.send_input("echo hello-$((40+2))\n")
        await wait_for(lambda: "hello-42" in output_of("t-1"))

    async def test_serialize_reports_running_process(self):
        data = self.term.serialize()
        self.assertTrue(data["is_started"])
        self.assertFalse(data["is_completed"])
        self.assertIn("pid", data)

    async def test_split_utf8_is_not_lost(self):
        await self.term.send_input("printf '\\342\\234'; sleep 0.2; printf '\\273 done\\n'\n")
        await wait_for(lambda: "✻ done" in output_of("t-1"))
        self.assertNotIn("�", output_of("t-1"))

    async def test_title_from_osc(self):
        await self.term.send_input("printf '\\033]2;my-title\\007'\n")
        await wait_for(lambda: self.term.title == "my-title")

    async def test_resize_sets_winsize_without_typing_into_shell(self):
        await self.term.change_window_size(30, 100)
        packed = fcntl.ioctl(self.term.master_fd, termios.TIOCGWINSZ, b"\0" * 8)
        self.assertEqual(struct.unpack("HHHH", packed)[:2], (30, 100))
        await self.term.send_input("stty size\n")
        await wait_for(lambda: "30 100" in output_of("t-1"))
        self.assertNotIn("[8;", output_of("t-1"))

    async def test_exit_is_detected(self):
        await self.term.send_input("exit 3\n")
        await wait_for(lambda: self.term.completed)
        self.assertEqual(self.term.serialize()["exitcode"], 3)
        self.assertIsNone(self.term.master_fd)
        await wait_for(lambda: ("terminal_exit#t-1", (3,)) in decky.emitted)
        await wait_for(lambda: "[process exited]" in output_of("t-1"))

    async def test_no_output_while_unsubscribed_then_replay(self):
        self.term.unsubscribe()
        await self.term.send_input("echo quiet-$((1+1))\n")
        await asyncio.sleep(0.3)
        self.assertNotIn("quiet-2", output_of("t-1"))
        self.term.subscribe()
        await self.term.send_current_buffer()
        await wait_for(lambda: "quiet-2" in output_of("t-1"))


class ReplayTest(unittest.IsolatedAsyncioTestCase):
    async def test_replay_does_not_duplicate_pending_or_split_chars(self):
        term = Terminal("t-3", ["/bin/true"], env={}, cwd="/")
        term.subscribe()
        term._handle_output(b"abc\xe2\x9c")  # queued live, ends mid-character
        await term.send_current_buffer()
        term._handle_output(b"\xbb")
        self.assertEqual("".join(term._outbox["decky"]), terminal_module.RESET + "abc✻")

    async def test_replay_resets_output_sent_before_it(self):
        sent = []

        class Socket:
            async def send_str(self, data):
                sent.append(data)

        term = Terminal("t-6", ["/bin/true"], env={}, cwd="/")
        ws = Socket()
        term.attach(ws)
        sender = asyncio.ensure_future(term._sender())
        try:
            term._handle_output(b"live")  # reaches the view before it asks for the replay
            await wait_for(lambda: sent)
            await term.send_current_buffer(ws)
            await wait_for(lambda: len(sent) == 2)
        finally:
            sender.cancel()
        screen = "".join(sent).rsplit(terminal_module.RESET, 1)[1]
        self.assertEqual(screen, "live")


class BellTest(unittest.IsolatedAsyncioTestCase):
    async def test_bell_calls_back_once_per_throttle_window(self):
        rung = []

        async def on_bell(term):
            rung.append(term.id)

        term = Terminal("t-4", ["/bin/true"], env={}, cwd="/", on_bell=on_bell)
        term._handle_output(b"\x07\x07")
        term._handle_output(b"\x1b]0;title\x07")  # BEL ending a title is not a bell
        term._handle_output(b"\x07")  # throttled
        await asyncio.sleep(0)
        self.assertEqual(rung, ["t-4"])

        term._last_bell -= terminal_module.BELL_THROTTLE_SECONDS
        term._handle_output(b"\x07")
        await asyncio.sleep(0)
        self.assertEqual(rung, ["t-4", "t-4"])

    async def test_bell_without_callback_is_ignored(self):
        Terminal("t-5", ["/bin/true"], env={}, cwd="/")._handle_output(b"\x07")


@unittest.skipIf(shutil.which("bash") is None, "bash not installed")
class ShutdownTest(unittest.IsolatedAsyncioTestCase):
    async def test_shutdown_kills_background_children_and_closes_pty(self):
        decky.emitted.clear()
        term = Terminal("t-2", [shutil.which("bash"), "--norc", "-i"], env=environment.terminal_env(), cwd="/")
        term.subscribe()
        await term.start()
        await term.send_input("sleep 999 & echo BG=$!\n")
        await wait_for(lambda: re.search(r"BG=(\d+)", output_of("t-2")))
        pid = int(re.search(r"BG=(\d+)", output_of("t-2")).group(1))
        shell_pid = term.process.pid

        await term.shutdown()
        self.assertIsNone(term.master_fd)
        await wait_for(lambda: is_dead(shell_pid) and is_dead(pid))


if __name__ == "__main__":
    unittest.main()
