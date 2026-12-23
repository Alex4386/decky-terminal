"""decky-terminal: open, list and attach to Decky Terminal's terminals from any shell."""

import argparse
import fcntl
import json
import os
import pty
import re
import select
import signal
import socket
import struct
import subprocess
import sys
import termios
import tty
from typing import List, NoReturn, Optional, Tuple

if __name__ == "__main__":
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from decky_terminal_api import wire

CHUNK = 32768
PREFIX = 0x01  # Ctrl+A
# Ctrl+A as terminals send it while a program has the kitty or modifyOtherKeys protocol on
ENCODED_PREFIX = re.compile(rb"\x1b\[(?:97;5(?::1)?u|27;5;97~)")
ALTERNATE_SCREEN = re.compile(rb"\x1b\[\?(?:1049|1047|47)([hl])")
# undo what the program may have turned on: mouse, focus and paste reports, cursor and
# keypad modes, key protocols, scroll region, hidden cursor, colors
RESTORE = (
    b"\x18\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1006l\x1b[?1004l\x1b[?2004l\x1b[?1l\x1b>"
    b"\x1b[<u\x1b[>4m\x1b7\x1b[r\x1b8\x1b[?25h\x1b[0m"
)


class ClientError(Exception):
    pass


def default_socket() -> str:
    runtime = os.environ.get("XDG_RUNTIME_DIR") or "/run/user/%d" % os.getuid()
    return os.environ.get("DECKY_TERMINAL_SOCKET") or os.path.join(runtime, "decky-terminal.sock")


class Connection:
    def __init__(self, path: str):
        self.sock = socket.socket(socket.AF_UNIX)
        self._buffer = b""
        try:
            self.sock.connect(path)
        except OSError as e:
            raise ClientError("cannot connect to %s: %s\nIs Decky Terminal running, with Terminal API on in its settings?" % (path, e.strerror))

    def __enter__(self) -> "Connection":
        return self

    def __exit__(self, *_):
        self.sock.close()

    def send(self, fds: Optional[List[int]] = None, **request):
        data = wire.frame("Request", **request)
        if fds:
            sent = socket.send_fds(self.sock, [data], fds)
            data = data[sent:]
        self.sock.sendall(data)

    def receive(self) -> Optional[dict]:
        """The next response, None once the server closed the connection."""
        while True:
            response = self.next_buffered()
            if response is not None:
                return response
            if not self.fill():
                return None

    def fill(self) -> bool:
        try:
            chunk = self.sock.recv(65536)
        except ConnectionError:
            return False
        self._buffer += chunk
        return bool(chunk)

    def next_buffered(self) -> Optional[dict]:
        header = wire.HEADER.size
        if len(self._buffer) < header:
            return None
        size, = wire.HEADER.unpack(self._buffer[:header])
        if len(self._buffer) < header + size:
            return None
        body, self._buffer = self._buffer[header:header + size], self._buffer[header + size:]
        return wire.decode("Response", body)

    def request(self, fds: Optional[List[int]] = None, **request) -> dict:
        self.send(fds, **request)
        response = self.receive()
        if response is None:
            raise ClientError("Decky Terminal closed the connection")
        if "error" in response:
            raise ClientError(response["error"].get("message", "unknown error"))
        return response


class PrefixKeys:
    """Ctrl+A, then: d detaches, a (or Ctrl+A) sends Ctrl+A; other keys go through as typed."""

    def __init__(self):
        self._prefixed = False

    def feed(self, data: bytes) -> Tuple[bytes, bool]:
        """(input for the terminal, whether to detach)"""
        out = bytearray()
        for byte in ENCODED_PREFIX.sub(bytes([PREFIX]), data):
            if self._prefixed:
                self._prefixed = False
                if byte in b"dD\x04":
                    return bytes(out), True
                out.append(PREFIX)
                if byte not in (PREFIX, ord("a")):
                    out.append(byte)
            elif byte == PREFIX:
                self._prefixed = True
            else:
                out.append(byte)
        return bytes(out), False


def terminal_size() -> dict:
    rows, cols, _, _ = struct.unpack("HHHH", fcntl.ioctl(1, termios.TIOCGWINSZ, b"\0" * 8))
    return dict(rows=rows or 24, cols=cols or 80)


def write_all(data: bytes):
    while data:
        data = data[os.write(1, data):]


def exit_status(code: Optional[int]) -> int:
    if code is None:
        return 0
    return 128 - code if code < 0 else code


def attach(connection: Connection, terminal_id: str) -> int:
    terminal = connection.request(attach=dict(id=terminal_id, size=terminal_size()))["attached"]
    name = "%s (%s)" % (terminal.get("title", ""), terminal_id[:8])
    keys = PrefixKeys()
    alternate_screen = False
    tail = b""
    message = "disconnected from %s" % name
    status = 1

    # signals wake select() through this pipe
    wake_r, wake_w = os.pipe()
    os.set_blocking(wake_w, False)
    saved = termios.tcgetattr(0)

    def stop(number, _):
        sys.exit(128 + number)

    handlers = {number: signal.signal(number, stop) for number in (signal.SIGTERM, signal.SIGHUP)}
    handlers[signal.SIGWINCH] = signal.signal(signal.SIGWINCH, lambda *_: None)
    old_wakeup = signal.set_wakeup_fd(wake_w, warn_on_full_buffer=False)
    try:
        tty.setraw(0)
        while True:
            response = connection.next_buffered()
            if response is None:
                ready, _, _ = select.select([0, connection.sock, wake_r], [], [])
                if wake_r in ready:
                    os.read(wake_r, 512)
                    connection.send(resize=terminal_size())
                if 0 in ready:
                    typed = os.read(0, CHUNK)
                    data, detach = keys.feed(typed)
                    if data:
                        connection.send(input=data)
                    if detach or not typed:
                        connection.send(detach={})
                        message, status = "detached from %s" % name, 0
                        break
                if connection.sock in ready and not connection.fill():
                    break
                continue
            if "output" in response:
                output = response["output"]
                switches = ALTERNATE_SCREEN.findall(tail + output)
                if switches:
                    alternate_screen = switches[-1] == b"h"
                tail = output[-8:]
                write_all(output)
            elif "exited" in response:
                code = response["exited"].get("exit_code")
                message, status = None, exit_status(code)
                break
            elif "closed" in response:
                message = "%s was closed" % name
                break
    except (BrokenPipeError, ConnectionError):
        pass
    finally:
        signal.set_wakeup_fd(old_wakeup)
        for number, handler in handlers.items():
            signal.signal(number, handler)
        try:
            write_all(RESTORE + (b"\x1b[?1049l" if alternate_screen else b""))
            termios.tcsetattr(0, termios.TCSAFLUSH, saved)
        except (OSError, termios.error):
            pass  # the terminal itself is gone
        os.close(wake_r)
        os.close(wake_w)
    if message:
        # over what a full-screen program left below the cursor
        print("\n\x1b[J[%s]" % message)
    return status


def can_attach() -> bool:
    return os.isatty(0) and os.isatty(1)


def inside() -> bool:
    return bool(os.environ.get("DECKY_TERMINAL"))


def find(terminals: List[dict], target: Optional[str]) -> dict:
    """By id or its start, or by title; the newest running one without a target."""
    if target is None:
        running = [t for t in terminals if not t.get("exited")]
        if not running:
            raise ClientError("no running terminals")
        return running[-1]
    matches = (
        [t for t in terminals if t["id"] == target]
        or [t for t in terminals if t.get("title", "").lower() == target.lower()]
        or [t for t in terminals if target and t["id"].startswith(target.lower())]
    )
    if not matches:
        raise ClientError("no terminal %r" % target)
    if len(matches) > 1:
        raise ClientError("%r matches %s" % (target, ", ".join(t["id"][:8] for t in matches)))
    return matches[0]


def list_terminals(connection: Connection) -> List[dict]:
    return connection.request(list={})["terminals"].get("terminals", [])


def printable(text: str) -> str:
    return "".join(c if c.isprintable() else "?" for c in text)


def command_ls(args) -> int:
    with Connection(args.socket) as connection:
        terminals = list_terminals(connection)
    if args.json:
        print(json.dumps(terminals, indent=2))
        return 0
    if not terminals:
        return 0
    rows = [("ID", "STATUS", "SIZE", "ATTACHED", "TITLE")]
    for t in terminals:
        status = "running"
        if t.get("exited"):
            status = "exited" + (" (%d)" % t["exit_code"] if "exit_code" in t else "")
        size = t.get("size", {})
        rows.append((
            t["id"][:8], status, "%dx%d" % (size.get("cols", 0), size.get("rows", 0)),
            str(t.get("attached", 0)), printable(t.get("title", "")),
        ))
    widths = [max(len(row[i]) for row in rows) for i in range(4)]
    for row in rows:
        print("  ".join(cell.ljust(width) for cell, width in zip(row, widths)) + "  " + row[4])
    return 0


def command_spawn(args) -> int:
    attached = not args.detach and can_attach() and not inside()
    with Connection(args.socket) as connection:
        spawn = dict(command=args.command, cwd=os.path.abspath(args.cwd or os.getcwd()), title=args.title)
        if attached:
            spawn["size"] = terminal_size()
        terminal = connection.request(spawn=spawn)["created"]
        if attached:
            return attach(connection, terminal["id"])
    print(terminal["id"])
    return 0


def command_attach(args) -> int:
    if not can_attach():
        raise ClientError("attach needs a terminal")
    if inside():
        raise ClientError("already inside Decky Terminal; unset DECKY_TERMINAL to attach anyway")
    with Connection(args.socket) as connection:
        return attach(connection, find(list_terminals(connection), args.target)["id"])


def command_kill(args) -> int:
    with Connection(args.socket) as connection:
        connection.request(kill=dict(id=find(list_terminals(connection), args.target)["id"]))
    return 0


def command_share(args) -> int:
    if args.fd is not None:
        with Connection(args.socket) as connection:
            print(connection.request([args.fd], share=dict(title=args.title))["created"]["id"])
        return 0
    if not args.command:
        raise ClientError("share needs a command or --fd")
    with Connection(args.socket) as connection:
        master, slave = pty.openpty()
        try:
            # new session with the pty as controlling terminal, so Ctrl+C and job control work
            child = subprocess.Popen(
                args.command, stdin=slave, stdout=slave, stderr=slave, start_new_session=True,
                preexec_fn=lambda: fcntl.ioctl(0, termios.TIOCSCTTY, 0),
            )
        except OSError as e:
            raise ClientError("%s: %s" % (args.command[0], e.strerror))
        finally:
            os.close(slave)  # the terminal ends when the last slave fd closes
        try:
            title = args.title or " ".join(args.command)
            print(connection.request([master], share=dict(title=title))["created"]["id"], file=sys.stderr)
        except ClientError:
            child.kill()
            raise
        finally:
            os.close(master)  # the plugin holds its own copy now
    return exit_status(child.wait())


def parser() -> argparse.ArgumentParser:
    main = argparse.ArgumentParser(
        prog="decky-terminal", description="Open, list and attach to Decky Terminal's terminals.",
        epilog="While attached: Ctrl+A D detaches, Ctrl+A A sends Ctrl+A.",
    )
    main.add_argument("--socket", default=default_socket(), help=argparse.SUPPRESS)
    commands = main.add_subparsers(dest="name", metavar="command", required=True)

    def add(name, run, help, aliases=()):
        command = commands.add_parser(name, aliases=aliases, help=help, description=help)
        command.set_defaults(run=run)
        return command

    spawn = add("spawn", command_spawn, "open a terminal and attach to it", ["new"])
    spawn.add_argument("-d", "--detach", action="store_true", help="don't attach, print its id")
    spawn.add_argument("-t", "--title", default="")
    spawn.add_argument("-c", "--cwd", help="directory to start in (default: the current one)")
    spawn.add_argument("command", nargs=argparse.REMAINDER, help="command to run (default: your shell)")

    ls = add("ls", command_ls, "list terminals", ["list"])
    ls.add_argument("--json", action="store_true")

    attach_ = add("attach", command_attach, "attach to a terminal", ["a"])
    attach_.add_argument("target", nargs="?", help="title, id or start of the id (default: the newest)")

    kill = add("kill", command_kill, "close a terminal")
    kill.add_argument("target", help="title, id or start of the id")

    share = add("share", command_share, "run a command here and show it in Decky Terminal")
    share.add_argument("-t", "--title", default="")
    share.add_argument("--fd", type=int, help="share this open pty master instead of running a command")
    share.add_argument("command", nargs=argparse.REMAINDER)
    return main


def main() -> NoReturn:
    args = parser().parse_args()
    if getattr(args, "command", None) and args.command[0] == "--":
        args.command = args.command[1:]
    try:
        sys.exit(args.run(args))
    except ClientError as e:
        sys.exit("decky-terminal: %s" % e)
    except KeyboardInterrupt:
        sys.exit(130)


if __name__ == "__main__":
    main()
