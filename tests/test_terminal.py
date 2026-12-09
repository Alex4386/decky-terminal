import asyncio
import unittest

from tests import helpers  # noqa: F401  (sets sys.path)
import decky
from decky_terminal.terminal import Terminal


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


class TerminalTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        decky.emitted.clear()
        self.term = Terminal("t-1", "/bin/sh")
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


if __name__ == "__main__":
    unittest.main()
