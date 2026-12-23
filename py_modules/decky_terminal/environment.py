"""Build a clean login environment for terminal sessions.

Decky runs plugins from a root systemd service and only swaps the uid, so the
inherited environment is the service's (no locale, system PATH, PyInstaller
leftovers). Shells and AI CLIs get a small, predictable environment instead and
let the login shell fill in the rest.
"""

import os
import shutil
from typing import Dict, List, Optional

try:
    import pwd
except ImportError:  # pragma: no cover - not available on Windows
    pwd = None

SYSTEM_PATH = "/usr/local/sbin:/usr/local/bin:/usr/bin:/bin"
DEFAULT_LANG = "C.UTF-8"


def _user_info():
    uid = os.getuid()
    if pwd is not None:
        try:
            entry = pwd.getpwuid(uid)
            return entry.pw_name, entry.pw_dir, entry.pw_shell
        except KeyError:
            pass

    return os.environ.get("USER", str(uid)), os.environ.get("HOME", "/"), "/bin/sh"


def home_dir() -> str:
    return _user_info()[1]


def login_shell() -> Optional[str]:
    shell = _user_info()[2]
    if shell and os.path.isabs(shell) and os.access(shell, os.X_OK):
        return shell
    return None


def _read_locale() -> Optional[str]:
    for path in ("/etc/locale.conf", "/etc/default/locale"):
        try:
            with open(path, "r") as f:
                for line in f:
                    line = line.strip()
                    if line.startswith("LANG="):
                        value = line.split("=", 1)[1].strip().strip('"').strip("'")
                        if value:
                            return value
        except OSError:
            continue
    return None


def _user_paths(home: str) -> List[str]:
    candidates = [os.path.join(home, ".local", "bin"), os.path.join(home, "bin")]
    return [p for p in candidates if os.path.isdir(p)]


def terminal_env(use_display: bool = False, term: str = "xterm-256color") -> Dict[str, str]:
    user, home, shell = _user_info()
    uid = os.getuid()

    path_parts = _user_paths(home) + SYSTEM_PATH.split(":")
    env: Dict[str, str] = {
        "HOME": home,
        "USER": user,
        "LOGNAME": user,
        "SHELL": login_shell() or shell or "/bin/sh",
        "PATH": ":".join(dict.fromkeys(path_parts)),
        "LANG": _read_locale() or DEFAULT_LANG,
        "TERM": term,
        "COLORTERM": "truecolor",
        "TERM_PROGRAM": "decky-terminal",
        "DECKY_TERMINAL": "1",
    }

    runtime_dir = f"/run/user/{uid}"
    if os.path.isdir(runtime_dir):
        env["XDG_RUNTIME_DIR"] = runtime_dir
        bus = os.path.join(runtime_dir, "bus")
        if os.path.exists(bus):
            env["DBUS_SESSION_BUS_ADDRESS"] = f"unix:path={bus}"

    tz = os.environ.get("TZ")
    if tz:
        env["TZ"] = tz

    if use_display:
        env["DISPLAY"] = ":0"

    return env


def legacy_env(use_display: bool = False) -> Dict[str, str]:
    """0.5.x behaviour (clean_environment off): Decky's service environment as is."""
    env = dict(os.environ)
    # unsupported since decky-loader v3.1.10
    env.pop("LD_LIBRARY_PATH", None)
    # tmux socket path and nesting must match the clean env (Tmux.server_exists assumes /tmp)
    for key in ("TMUX", "TMUX_PANE", "TMUX_TMPDIR"):
        env.pop(key, None)
    env["TERM"] = "xterm-256color"
    env["DECKY_TERMINAL"] = "1"
    env["XDG_RUNTIME_DIR"] = f"/run/user/{os.getuid()}"
    if use_display:
        env["DISPLAY"] = ":0"
    return env


def which(binary: str) -> Optional[str]:
    # the terminal's PATH: SteamOS's root is read-only, so user tools live in ~/.local/bin
    return shutil.which(binary, path=terminal_env()["PATH"])
