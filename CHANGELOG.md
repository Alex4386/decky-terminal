# Changelog

## 0.6.0

### Fixes

- Add Terminal works again on current Decky Loader versions (#27).
- Terminals open on Steam clients where `useParams()` is missing (#24).
- The font setting is applied (#9).
- Ctrl+V and the Paste button on the on-screen keyboard paste (#20).
- Reopening a terminal no longer types stray characters into the shell.
- Shells no longer keep running after a plugin reload or update.
- F1 to F4 send the right keys.
- Keystrokes and terminal output are no longer written to Steam's logs.

### Additions

- Menu on the terminal page for switching and adding terminals (#13).
- Extra keys profiles, and custom keys that send several keys at once (#11).
- Ctrl and Alt as extra keys that apply to the next key (#11).
- Font picker, scrollback size and Unicode 11 widths.
- Notifications when a terminal in the background rings the bell.
- Arrows, Esc and F-keys of a physical keyboard go to the terminal.
- The mouse wheel works in terminal applications.
- Reset to Defaults in Settings.
- aarch64 support (#21).

### Experimental

These are off by default.

- `decky-terminal` command and API, see [docs/API.md](./docs/API.md) (#22).
- Persistent sessions, using tmux.
- Captured input, with the controller's buttons as terminal keys.

### Changes

- New terminals open right away. Turn this off with `open_terminal_on_create`.
- Shells start as login shells. Turn this off with `login_shell`.
- Shells start with your user's environment, not the one of Decky's service. Turn this off with `clean_environment`.

[docs/CONFIG.md](./docs/CONFIG.md) lists all settings.
