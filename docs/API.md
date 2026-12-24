# Decky Terminal API (experimental)

The `decky-terminal` command opens, lists and attaches to terminals from any shell.
Scripts and other Decky plugins can also use the socket directly.

## Setup

Turn on Settings > Experimental > **Terminal API**. This adds the command at `~/.local/bin/decky-terminal`.

If your shell can't find it, add `~/.local/bin` to your `PATH`.

## Command line

| Command | Description |
|---|---|
| `decky-terminal spawn [-d] [-t TITLE] [-c DIR] [--] [COMMAND...]` | Open a terminal and attach to it. Without a command, your default shell. `-d` only prints its id |
| `decky-terminal ls [--json]` | List terminals |
| `decky-terminal attach [TARGET]` | Attach to a terminal; the newest running one without a target |
| `decky-terminal kill TARGET` | Close a terminal |
| `decky-terminal share [-t TITLE] [--] COMMAND...` | Run a command here, in your own environment, and show it in Decky Terminal. Exits with its exit code |
| `decky-terminal share [-t TITLE] --fd N` | Show a pty whose master is open as fd N |

`TARGET` is a title, an id, or the start of an id. `new`, `list` and `a` are short for
`spawn`, `ls` and `attach`.

While attached, Ctrl+A D detaches and leaves the terminal running. Ctrl+A A sends Ctrl+A.

`spawn` and `attach` exit with the exit code of the command, or 0 when you detach.

## Protocol

The socket is `/run/user/<uid>/decky-terminal.sock`. On systems without that directory, it is in the plugin's Decky data directory.
Only the user the plugin runs as, and root, can connect.

Messages are defined in [`decky_terminal.proto`](../py_modules/decky_terminal_api/decky_terminal.proto).
Each one is sent as a 4-byte big-endian length, followed by the message. Send a `Request` and read a `Response`.

| Request | Response |
|---|---|
| `list` | `terminals` |
| `spawn` | `created` |
| `kill` | `killed` |
| `share`, with the master fd of the pty (`SCM_RIGHTS`) | `created` |
| `attach` | `attached`, then `output` until `exited` or `closed` |
| `input`, `resize`, `detach`, once attached | none |

Any request can also return `error`.

## Sharing a pty

A plugin that runs a program can show it by giving Decky Terminal the pty's master:

```python
import fcntl, os, pty, subprocess, termios

def show_in_decky_terminal(command, title):
    master, slave = pty.openpty()
    child = subprocess.Popen(
        command, stdin=slave, stdout=slave, stderr=slave,
        start_new_session=True,  # setsid, then make the pty our controlling tty
        preexec_fn=lambda: fcntl.ioctl(0, termios.TIOCSCTTY, 0),
    )
    os.close(slave)  # the terminal ends when the last slave fd closes
    try:
        cli = os.path.expanduser("~/.local/bin/decky-terminal")
        subprocess.run([cli, "share", "-t", title, "--fd", str(master)], pass_fds=[master], check=True)
    finally:
        os.close(master)  # Decky Terminal holds its own copy now
    return child  # child.wait() for the exit code
```

The terminal is listed as `<title> (external)` and ends when the program exits. Closing it in Decky Terminal sends the program SIGHUP.
