import os
import re
import unittest

from tests.helpers import ROOT

# A plugin-owned WebSocket/HTTP server for terminal I/O; UNIX domain sockets are fine.
PYTHON = re.compile(r"^\s*(?:import|from)\s+(?:aiohttp|websockets)\b|WebSocketResponse|web\.Application", re.M)
FRONTEND = re.compile(r"\bnew\s+WebSocket\s*\(")


def sources(rel, exts):
    path = os.path.join(ROOT, rel)
    if os.path.isfile(path):
        yield path
        return
    for dirpath, _, files in os.walk(path):
        for name in files:
            if name.endswith(exts):
                yield os.path.join(dirpath, name)


def offenders(rels, exts, pattern):
    found = []
    for rel in rels:
        for path in sources(rel, exts):
            with open(path, encoding="utf-8") as f:
                if pattern.search(f.read()):
                    found.append(os.path.relpath(path, ROOT))
    return found


class AntiPatternTest(unittest.TestCase):
    def test_no_websocket_or_http_server_in_backend(self):
        self.assertEqual(offenders(["main.py", "py_modules"], (".py",), PYTHON), [])

    def test_no_websocket_in_frontend(self):
        self.assertEqual(offenders(["src"], (".ts", ".tsx"), FRONTEND), [])

    def test_unix_sockets_are_allowed(self):
        sample = "import socket\nsocket.socket(socket.AF_UNIX)\nawait asyncio.start_unix_server(cb, path)\n"
        self.assertIsNone(PYTHON.search(sample))


if __name__ == "__main__":
    unittest.main()
