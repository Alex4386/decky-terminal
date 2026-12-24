# Notes on the terminal API

This note may be out of date. The source comes first: read it before acting on anything here.

[API.md](../API.md) covers how to use it.

## Files

- `py_modules/decky_terminal/api_server.py`: the socket server in the plugin
- `py_modules/decky_terminal/cli.py`: installs and removes the `decky-terminal` command
- `py_modules/decky_terminal/peer.py`: the uid and pid of a client
- `py_modules/decky_terminal_api/`: the command itself (`client.py`), the messages and their encoding

Decky Loader has no `protobuf` module, so `wire.py` encodes the messages itself. It reads the `.proto` file, and only supports the field types used there.

## Socket

- The path comes from the uid of the user Decky runs plugins as. Don't assume 1000.
- If `/run/user/<uid>` doesn't exist or belongs to someone else, the socket goes in the plugin's data directory.
- Its mode is 0600, and the server also checks the uid of the client.

## Attached clients

- The last client to attach sets the size. The page sets it again once they detach.
- A client that reads too slowly gets the screen repainted, so it doesn't hold back the terminal.
- Only the last client's answers to terminal queries count, such as the cursor position. Otherwise the shell would get them twice.

## Shared terminals

- At most 8 run at once.
- The file is set to non-blocking. This also affects the copy in the process that shared it.
- Removing the terminal or unloading the plugin closes it, and the process gets SIGHUP.
