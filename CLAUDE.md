# Decky Terminal

## Anti-patterns

- The plugin must not run its own WebSocket/HTTP server for frontend↔backend
  terminal I/O. Terminal I/O goes through Decky `call()`/events only
  (guarded by `tests/test_antipatterns.py`).
- UNIX domain sockets are fine (e.g. the #22 Terminal API in
  `py_modules/decky_terminal/api_server.py`).

## Rules

- Don't invent design: use Steam / `@decky/ui` system conventions.
- No meta, how-it-works, dependency, history, credit or instruction text in
  user-facing UI, except the Acknowledgement page.
- Never label features by where they came from (UI, data, README,
  CHANGELOG, docs, tests, comments).
- Don't change layout or sizing values tested on a device (e.g. handheld
  padding in `src/common/fit.ts`) because of the UI harness; it is a mock.
