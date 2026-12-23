import ast
import glob
import os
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
    "asyncio", "codecs", "errno", "fcntl", "json", "os", "platform", "pwd", "re", "shutil",
    "signal", "socket", "stat", "subprocess", "time", "typing", "uuid",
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
            self.assertEqual(set(imports(path)) - AVAILABLE - OURS, set(), os.path.relpath(path, ROOT))

    def test_fake_termios_matches_termios(self):
        names = [name for name in vars(fake_termios) if name.isupper()]
        self.assertEqual({n: getattr(fake_termios, n) for n in names}, {n: getattr(termios, n) for n in names})
        self.assertIn("TIOCSWINSZ", names)


if __name__ == "__main__":
    unittest.main()
