import os
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [os.path.join(ROOT, "tests", "stubs"), os.path.join(ROOT, "py_modules"), ROOT]

from decky_terminal import cli  # noqa: E402

# never the real ~/.local/bin
SCRIPT_PATH = os.path.join(tempfile.mkdtemp(prefix="decky-terminal-test-bin-"), "bin", "decky-terminal")
cli.script_path = lambda: SCRIPT_PATH
