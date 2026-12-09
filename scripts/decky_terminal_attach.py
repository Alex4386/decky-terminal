#!/usr/bin/env python3
"""Run a command in a pty and show it in Decky Terminal (Settings > Experimental > Terminal API).

usage: decky_terminal_attach.py [--title T] [--socket PATH] [--list] [command ...]
Exits with the command's exit code. See docs/API.md.
"""
import argparse, fcntl, json, os, pty, socket, subprocess, sys, termios


def request(path, message, fds=()):
    with socket.socket(socket.AF_UNIX) as s:
        s.connect(path)
        socket.send_fds(s, [json.dumps(message).encode() + b"\n"], list(fds))
        return json.loads(s.makefile().readline())


def attach(command, title, path):
    master, slave = pty.openpty()
    # new session with the pty as controlling terminal, so Ctrl+C and job control work
    child = subprocess.Popen(command, stdin=slave, stdout=slave, stderr=slave, start_new_session=True,
                             preexec_fn=lambda: fcntl.ioctl(0, termios.TIOCSCTTY, 0))
    os.close(slave)  # the terminal ends when the last slave fd closes
    try:
        reply = request(path, {"op": "attach", "title": title}, [master])
    except OSError as e:  # plugin not running or the API is off
        reply = {"ok": False, "error": e}
    finally:
        os.close(master)  # the plugin holds its own copy now
    if not reply.get("ok"):
        child.kill()
        sys.exit("decky-terminal: %s" % reply.get("error"))
    print("attached as", reply["id"], file=sys.stderr)
    return child.wait()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--title", default="")
    parser.add_argument("--socket", default=os.path.join(
        os.environ.get("XDG_RUNTIME_DIR") or "/run/user/%d" % os.getuid(), "decky-terminal", "api.sock"))
    parser.add_argument("--list", action="store_true")
    parser.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    command = args.command[1:] if args.command[:1] == ["--"] else args.command
    if args.list:
        print(json.dumps(request(args.socket, {"op": "list"}), indent=2))
    elif command:
        sys.exit(attach(command, args.title or " ".join(command), args.socket))
    else:
        parser.error("command required")
