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

## Writing docs

Two kinds of docs live in a project: ones for people, and notes for agents.

### README and `docs/`

`README.md` and `docs/*.md` are read by humans. Write them the way the README is written: short
and plain, only what someone needs to set up and use the project.

- No dumps of internals.
- No list of every edge case.
- Nothing the code already says.

### `docs/ai/`

Handovers, context for the next session, how a part works: these go in `docs/ai/`.

Anything about the design (architecture, where things live, how parts talk) changes often. So:

- Say at the top of the note that it may be out of date, and that the source comes first.
- Read the source before acting on a note.

People review these notes too, so they must be readable.

- No one-line walls of text. Use short sentences, line breaks, headings and lists.
- No minified junk. A reviewer should be able to spot where a note disagrees with the design.

### Headings and tone

Docs are not a product. Do not sell or advertise anything, in the README or anywhere else.

- No marketing headings like "How it works", "Why X?" or "My decision".
- Add a heading only where the content changes to a different topic, and name it after that
  topic.
