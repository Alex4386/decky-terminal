"""The termios constants the backend needs, with termios' names.

Decky Loader's binary has no termios since v3.3.0, and the system's Python can be a
different version whose termios doesn't load there (#27). These are Linux's numbers,
the same on x86_64 and aarch64.
"""

TIOCSCTTY = 0x540E
TIOCSWINSZ = 0x5414
