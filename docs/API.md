# Decky Terminal API (experimental)

Shells, scripts and other Decky plugins can list Decky Terminal's terminals, open new
ones, attach to them, and show a process they run themselves. There is a command for
all of it, `decky-terminal`, and a protobuf protocol over a UNIX socket underneath.

## Enabling

Settings > Experimental > **Terminal API** (`external_api` in `config.json`, off by
default). It applies as soon as the setting changes: the socket and the
`~/.local/bin/decky-terminal` command appear, and go away when it is turned off.

If your shell can't find `decky-terminal`, `~/.local/bin` isn't in its `PATH`. Terminals
opened in Decky Terminal have it, unless your shell profile sets `PATH` from scratch.

## Command line

| Command | |
|---|---|
| `decky-terminal spawn [-d] [-t TITLE] [-c DIR] [--] [COMMAND...]` | Open a terminal and attach to it. Without a command, your default shell. `-d` only prints its id |
| `decky-terminal ls [--json]` | List terminals |
| `decky-terminal attach [TARGET]` | Attach to a terminal; the newest running one without a target |
| `decky-terminal kill TARGET` | Close a terminal |
| `decky-terminal share [-t TITLE] [--] COMMAND...` | Run a command here, in your own environment, and show it in Decky Terminal. Exits with its exit code |
| `decky-terminal share [-t TITLE] --fd N` | Show a pty whose master is open as fd N |

`TARGET` is a title, an id, or the start of an id. `new`, `list` and `a` are short for
`spawn`, `ls` and `attach`.

While attached:

| Keys | |
|---|---|
| Ctrl+A D | Detach; the terminal keeps running |
| Ctrl+A A | Send Ctrl+A |

- A terminal has one size. While clients are attached, the last one to attach sets it,
  and the page in Game Mode shows that size. Once they detach, the page sets it again.
- `spawn` and `attach` exit with the command's exit code when it ends, and 0 on detach.
- Terminals set `DECKY_TERMINAL=1`. Inside one, `attach` refuses to run and `spawn`
  doesn't attach.

## Socket

- `$XDG_RUNTIME_DIR/decky-terminal.sock`, which is `/run/user/<uid>/decky-terminal.sock`.
  `<uid>` is the user Decky runs plugins as; it isn't 1000 on every system. If that
  directory doesn't exist (macOS, the BSDs) or belongs to someone else, the socket is
  `decky-terminal.sock` in the plugin's Decky data directory.
- `~/.local/bin/decky-terminal` has the path in use. `DECKY_TERMINAL_SOCKET` overrides it.
- The socket is mode 0600, and only the plugin's own uid and root may connect.
  Other peers get the error `permission denied`.

## Protocol

[`decky_terminal.proto`](../py_modules/decky_terminal_api/decky_terminal.proto) defines
the messages; `protoc` generates code for them in most languages. Each message on the
socket is a 4-byte big-endian length followed by that many bytes: `Request` from the
client, `Response` from the server.

| Request | Response |
|---|---|
| `list` | `terminals` |
| `spawn` | `created` |
| `kill` | `killed` |
| `share`, sent with exactly one pty **master** fd (`SCM_RIGHTS`) | `created` |
| `attach` | `attached`, then `output` until `exited` or `closed` |
| `input`, `resize`, `detach`, once attached | none |
| anything wrong | `error` |

- A connection can carry several requests, one after the other, until `attach`. A request
  is 64 KiB at most, and has to follow within 5 s.
- The first `output` clears the screen and repaints it. The same happens when a client
  reads too slowly, instead of slowing the terminal down.
- `exit_code` is unset for a shared pty. A negative one is the signal that ended the process.
- Answers to terminal queries (cursor position, colors...) count only from the last
  client attached.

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

- The program shows up as `<title> (external)`. It can still change its title with an
  OSC 0/2 sequence.
- Up to 8 shared terminals can run at once. The next one fails with
  `too many external terminals`.
- Decky Terminal sets the open file to non-blocking, which also affects any copy you keep.
- The terminal ends when every slave fd is closed, normally when your process exits.
- Removing the terminal, or unloading the plugin, closes the master, and your process
  gets SIGHUP.
- Without `setsid` and `TIOCSCTTY`, Ctrl+C and window resizes don't reach your process.
