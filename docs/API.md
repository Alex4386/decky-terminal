# Decky Terminal API (experimental)

Other Decky plugins and scripts can show a process they run in Decky Terminal.
They start the process in a pseudo terminal (pty) and hand the pty's master fd
to Decky Terminal over a UNIX socket. It then appears in the side panel as
`<title> (external)`, like any other terminal.

The API cannot run commands. A client can only show a pty it already owns.

## Enabling

Settings > Experimental > **Terminal API** (`external_api` in `config.json`,
off by default). The socket starts or stops as soon as the setting changes. It
also starts when the plugin loads with the setting on, and stops when the plugin
unloads.

## Socket

- `$XDG_RUNTIME_DIR/decky-terminal/api.sock`, normally `/run/user/1000/decky-terminal/api.sock`
  on a Steam Deck. The plugin runs as the `deck` user, not root. If that
  directory isn't owned by the plugin's user, the socket falls back to
  `api.sock` in the plugin's Decky runtime directory
  (`~/homebrew/data/decky-terminal/`).
- The directory is mode 0700 and the socket is mode 0600.
- Only the plugin's own uid and root may connect. This is checked with
  `SO_PEERCRED`. Other peers get `permission denied`.

## Protocol

Each connection carries one request: a single JSON object followed by `\n`
(4 KiB max, within 5 s). The server answers with one JSON line and closes the
connection.

| Request | Ancillary data | Reply |
|---|---|---|
| `{"op":"attach","title":"Installing foo"}` | exactly one pty **master** fd (`SCM_RIGHTS`) | `{"ok":true,"id":"<terminal id>"}` |
| `{"op":"list"}` | none | `{"ok":true,"terminals":[{"id":…,"title":…,"external":bool}]}` |
| anything wrong | | `{"ok":false,"error":"…"}` |

- `title` is optional and capped at 128 characters. The program can still change
  it with an OSC 0/2 title sequence.
- Up to 8 external terminals can run at once. The next attach fails with
  `too many external terminals`.
- After a successful attach, the plugin owns its own copy of the master fd. Close
  yours. The plugin sets the open file to non-blocking, which also affects any
  copy you keep.
- The terminal ends when every slave fd is closed, which normally happens when
  your process exits. The plugin then sees EOF or EIO on the master and shows
  `[process exited]` (with no exit code). `get_terminals` reports
  `external: true` and `peer_pid`, the pid of the process that connected.
- Removing the terminal in the side panel, or unloading the plugin, closes the
  master. Your process then gets SIGHUP. Turning the setting off only stops new
  attaches.
- Give the child the slave as its controlling terminal (`setsid` +
  `TIOCSCTTY`), or Ctrl+C and window resizes won't reach it.

## Client example

`scripts/decky_terminal_attach.py` is the full version, with `--list` and
`--socket`. To try it on the Deck: `python3 decky_terminal_attach.py --title demo -- htop`.

```python
import fcntl, json, os, pty, socket, subprocess, termios

SOCKET = "/run/user/1000/decky-terminal/api.sock"

def show_in_decky_terminal(command, title):
    master, slave = pty.openpty()
    child = subprocess.Popen(
        command, stdin=slave, stdout=slave, stderr=slave,
        start_new_session=True,  # setsid, then make the pty our controlling tty
        preexec_fn=lambda: fcntl.ioctl(0, termios.TIOCSCTTY, 0),
    )
    os.close(slave)  # the terminal ends when the last slave fd closes
    try:
        with socket.socket(socket.AF_UNIX) as s:
            s.connect(SOCKET)
            request = json.dumps({"op": "attach", "title": title}).encode() + b"\n"
            socket.send_fds(s, [request], [master])
            reply = json.loads(s.makefile().readline())
    finally:
        os.close(master)  # Decky Terminal holds its own copy now
    if not reply.get("ok"):
        child.kill()
        raise RuntimeError(reply.get("error"))
    return child  # child.wait() for the exit code

show_in_decky_terminal(["sh", "-c", "echo hello; sleep 5"], "hello").wait()
```
