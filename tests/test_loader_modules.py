import ast
import glob
import os
import struct
import sys
import termios
import unittest

from tests.helpers import ROOT
from decky_terminal import fake_termios

# Standard library modules the backend may import. The released Decky Loader is a PyInstaller
# binary with part of the standard library; the rest comes from the system's Python, which
# fails for compiled modules (termios) and what needs them (pty, tty) when its version differs
# from Decky's (#27). Running Decky from source hides that, and so does this test's Python.
# Checked against the v4.0.0 binary; look there (PyInstaller's pyi-archive_viewer) before adding one.
AVAILABLE = {
    "asyncio", "codecs", "ctypes", "errno", "fcntl", "json", "os", "platform", "pwd", "re", "shutil",
    "signal", "socket", "stat", "subprocess", "sys", "time", "typing", "uuid",
    # pure Python on top of the bundled _struct, so the system's works
    "struct",
}
OURS = {"decky", "decky_terminal", "decky_terminal_api"}
# client.py runs in the user's own Python, not in Decky's
BACKEND = ["main.py", "py_modules/decky_terminal/*.py", "py_modules/decky_terminal_api/__init__.py", "py_modules/decky_terminal_api/wire.py"]


def imports(path):
    with open(path, encoding="utf-8") as f:
        tree = ast.parse(f.read())
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            yield from (alias.name.split(".")[0] for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.level == 0:
            yield node.module.split(".")[0]


class LoaderModulesTest(unittest.TestCase):
    def test_backend_imports_only_what_decky_has(self):
        files = [f for pattern in BACKEND for f in glob.glob(os.path.join(ROOT, pattern))]
        self.assertGreater(len(files), 5)
        for path in files:
            # its fallback for platforms it has no numbers for
            extra = {"termios"} if path.endswith("fake_termios.py") else set()
            self.assertEqual(set(imports(path)) - AVAILABLE - OURS - extra, set(), os.path.relpath(path, ROOT))

    def test_fake_termios_matches_termios(self):
        # not the fallback, which would compare termios with itself
        self.assertIsNotNone(fake_termios.lookup(sys.platform, os.uname().machine))
        self.assertEqual((fake_termios.TIOCSCTTY, fake_termios.TIOCSWINSZ), (termios.TIOCSCTTY, termios.TIOCSWINSZ))

    def test_fake_termios_per_platform(self):
        def bsd_io(group, number, write_size=0):
            # _IO / _IOW of BSD, macOS and the Linux ports with 3 direction bits
            return (0x80000000 if write_size else 0x20000000) | write_size << 16 | ord(group) << 8 | number

        winsize = struct.calcsize("HHHH")
        set_size = bsd_io("t", 103, winsize)
        generic_set_size = 1 << 30 | winsize << 16 | ord("t") << 8 | 103  # 2 direction bits
        expected = {
            ("linux", "x86_64"): (0x540E, 0x5414),
            ("linux", "aarch64"): (0x540E, 0x5414),
            ("linux", "armv7l"): (0x540E, 0x5414),
            ("linux", "riscv64"): (0x540E, 0x5414),
            ("linux", "s390x"): (0x540E, 0x5414),
            ("linux", "parisc64"): (0x540E, 0x5414),
            ("linux", "ppc64le"): (0x540E, set_size),
            ("linux", "mips64"): (0x5480, set_size),
            ("linux", "sparc64"): (bsd_io("t", 132), set_size),
            ("linux", "alpha"): (0x540E, set_size),
            ("linux", "sh4a"): (0x540E, generic_set_size),
            ("linux", "xtensa"): (0x540E, generic_set_size),
            ("darwin", "arm64"): (bsd_io("t", 97), set_size),
            ("freebsd14", "amd64"): (bsd_io("t", 97), set_size),
            # the CPU only matters on Linux
            ("openbsd7", "sparc64"): (bsd_io("t", 97), set_size),
            ("netbsd10", "alpha"): (bsd_io("t", 97), set_size),
            ("dragonfly6", "x86_64"): (bsd_io("t", 97), set_size),
            ("sunos5", "i86pc"): (ord("t") << 8 | 132, ord("T") << 8 | 103),
            ("aix", "00F84C"): None,
        }
        self.assertEqual({key: fake_termios.lookup(*key) for key in expected}, expected)


if __name__ == "__main__":
    unittest.main()
