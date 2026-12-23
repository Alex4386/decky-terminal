"""Installs ~/.local/bin/decky-terminal, the command line client of the terminal API."""

import os

import decky

from . import environment

MARKER = "# Written by Decky Terminal"
SCRIPT = """\
#!/bin/sh
%s. Changes are overwritten.
export DECKY_TERMINAL_SOCKET="${DECKY_TERMINAL_SOCKET:-%s}"
exec python3 -I -B %s "$@"
"""


def script_path() -> str:
    return os.path.join(environment.home_dir(), ".local", "bin", "decky-terminal")


def client_path() -> str:
    modules = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(modules, "decky_terminal_api", "client.py")


def _is_ours(path: str) -> bool:
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            return MARKER in f.read(1024)
    except OSError:
        return False


def install(socket_path: str) -> bool:
    path = script_path()
    try:
        if os.path.lexists(path) and not _is_ours(path):
            decky.logger.warning("%s is not ours, leaving it alone", path)
            return False
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(SCRIPT % (MARKER, _in_quotes(socket_path), _quoted(client_path())))
        os.chmod(tmp, 0o755)
        os.replace(tmp, path)
        return True
    except OSError as e:
        decky.logger.warning("could not install %s: %s", path, e)
        return False


def _quoted(value: str) -> str:
    return "'" + value.replace("'", "'\\''") + "'"


def _in_quotes(value: str) -> str:
    for char in '\\"$`}':
        value = value.replace(char, "\\" + char)
    return value


def uninstall() -> None:
    path = script_path()
    try:
        if _is_ours(path):
            os.unlink(path)
    except OSError as e:
        decky.logger.warning("could not remove %s: %s", path, e)
