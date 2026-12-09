import unittest
from unittest import mock

from tests import helpers  # noqa: F401  (sets sys.path)
from main import Plugin


class FakeTerminal:
    def __init__(self):
        self.sent = []

    async def send_bytes(self, data):
        self.sent.append(data)


class SendBinaryTest(unittest.IsolatedAsyncioTestCase):
    async def test_binary_is_sent_byte_per_char(self):
        term = FakeTerminal()
        with mock.patch.object(Plugin.decky_terminal, "get_terminal", lambda tid: term if tid == "t" else None):
            # X10 mouse report: ESC [ M then bytes up to 0xff, which UTF-8 would turn into two bytes each
            self.assertTrue(await Plugin().send_terminal_binary("t", "\x1b[M \xe9\xff"))
            self.assertFalse(await Plugin().send_terminal_binary("missing", "x"))
            self.assertFalse(await Plugin().send_terminal_binary("t", "Ā"))
        self.assertEqual(term.sent, [b"\x1b[M \xe9\xff"])


if __name__ == "__main__":
    unittest.main()
