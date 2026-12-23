"""Which user is on the other end of a UNIX socket, per platform."""

import errno
import os
import socket
import struct
import sys
from typing import Optional, Tuple


def peer_cred(sock: socket.socket) -> Tuple[Optional[int], int]:
    """(pid, uid) of the connected peer; the pid only where the platform tells. Raises OSError."""
    if sys.platform.startswith("linux"):
        pid, uid, _ = struct.unpack("3i", sock.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize("3i")))
        return pid, uid

    # elsewhere the option, its level and its struct differ, but libc has one call for it
    import ctypes

    libc = ctypes.CDLL(None, use_errno=True)
    if hasattr(libc, "getpeereid"):  # macOS and the BSDs
        uid, gid = ctypes.c_uint32(), ctypes.c_uint32()
        if libc.getpeereid(sock.fileno(), ctypes.byref(uid), ctypes.byref(gid)) != 0:
            raise _error(ctypes.get_errno())
        return _macos_pid(sock), uid.value
    if hasattr(libc, "getpeerucred"):  # illumos and Solaris
        libc.ucred_geteuid.argtypes = libc.ucred_getpid.argtypes = libc.ucred_free.argtypes = [ctypes.c_void_p]
        libc.ucred_free.restype = None
        ucred = ctypes.c_void_p()
        if libc.getpeerucred(sock.fileno(), ctypes.byref(ucred)) != 0:
            raise _error(ctypes.get_errno())
        try:
            uid, pid = libc.ucred_geteuid(ucred), libc.ucred_getpid(ucred)
        finally:
            libc.ucred_free(ucred)
        if uid < 0:
            raise _error(errno.EINVAL)
        return pid if pid > 0 else None, uid
    raise _error(errno.ENOTSUP)


def _macos_pid(sock: socket.socket) -> Optional[int]:
    if sys.platform != "darwin":
        return None
    try:
        return sock.getsockopt(0, 2)  # SOL_LOCAL, LOCAL_PEERPID
    except OSError:
        return None


def _error(code: int) -> OSError:
    return OSError(code, os.strerror(code))
