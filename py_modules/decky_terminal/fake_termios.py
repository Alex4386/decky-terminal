"""The termios constants the backend needs, with termios' names, per platform.

Decky Loader's binary has no termios since v3.3.0, and the system's Python can be a
different version whose termios doesn't load there (#27). The numbers are from each
system's headers: Linux asm/ioctls.h, BSD and macOS sys/ttycom.h, illumos sys/termios.h.
"""

import os
import sys
from typing import Dict, Optional, Tuple

# (TIOCSCTTY, TIOCSWINSZ)
Numbers = Tuple[int, int]

LINUX: Numbers = (0x540E, 0x5414)
# CPUs whose Linux port has its own, by the start of uname's machine; all others use LINUX
LINUX_BY_MACHINE: Dict[str, Numbers] = {
    "alpha": (0x540E, 0x80087467),
    "mips": (0x5480, 0x80087467),
    "ppc": (0x540E, 0x80087467),
    "sh": (0x540E, 0x40087467),
    "sparc": (0x20007484, 0x80087467),
    "xtensa": (0x540E, 0x40087467),
}
BSD: Numbers = (0x20007461, 0x80087467)
# by the start of sys.platform, which can end in a version (freebsd14)
OTHERS: Dict[str, Numbers] = {
    "darwin": BSD,
    "dragonfly": BSD,
    "freebsd": BSD,
    "netbsd": BSD,
    "openbsd": BSD,
    "sunos": (0x7484, 0x5467),
}


def _match(table: Dict[str, Numbers], name: str) -> Optional[Numbers]:
    return next((numbers for prefix, numbers in table.items() if name.startswith(prefix)), None)


def lookup(platform: str, machine: str) -> Optional[Numbers]:
    if platform.startswith("linux"):
        return _match(LINUX_BY_MACHINE, machine) or LINUX
    return _match(OTHERS, platform)


_numbers = lookup(sys.platform, os.uname().machine)
if _numbers is not None:
    TIOCSCTTY, TIOCSWINSZ = _numbers
else:
    # a platform not listed here: only its own termios knows
    from termios import TIOCSCTTY, TIOCSWINSZ
