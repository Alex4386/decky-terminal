# Changelog

## 0.6.0

Settings keys are listed in the README's [Configuration](./README.md#configuration) table. Experimental settings are off by default.

### Fixed issues

- **#9** The font setting is applied: font names are quoted, with a monospace fallback.
- **#11** One-shot Ctrl/Alt modifiers and your own extra keys. Modifiers now apply to every soft key (Esc, Tab, arrows, F-keys, ^C row, your own keys) and to physical typing, using xterm's modifier codes for arrows and F-keys. Focus reports from vim/tmux no longer use up a soft modifier.
- **#13** Menu on the terminal page: a drawer over the left of the terminal with the terminal's status, PID and size, the list of terminals, Add Terminal and Settings. Opening it doesn't resize the terminal.
- **#20** Ctrl+V (the Paste button on the on-screen keyboard) pastes. Turn off Alternate Paste Handler (`alternate_paste_handler`) to send ^V instead; `disable_ctrl_v_paste` from an existing config still applies.
- **#21** aarch64: the plugin is pure Python and JavaScript, and CI now runs the tests on an aarch64 runner too. (Steam Machine lightstrip support is not done.)
- **#22** Experimental terminal API (`external_api`, see [docs/API.md](./docs/API.md)): the `decky-terminal` command opens, lists, closes and attaches to terminals from any shell (`spawn`, `ls`, `kill`, `attach`; Ctrl+A D detaches), and other plugins and scripts can show a pty they own (`share`). Underneath is a protobuf protocol over a UNIX socket. Works on Linux, macOS and the BSDs.
- **#24** Opening a terminal no longer breaks on Steam clients where `@decky/ui` has no `useParams()`; the terminal is taken from Steam's route instead.
- **#27** Add Terminal did nothing on current Decky Loader releases: their Python has no `termios`, so the plugin's backend didn't start. The backend no longer needs it, and Add Terminal shows an error when the backend doesn't respond. Also updated for Decky Loader 4 (`@decky/ui` 5), still working on Decky Loader 3: navigation goes through the stock `Navigation` API, and text no longer uses the `staticClasses` entries `@decky/ui` 5 removed.

### Features

- New terminals open right away (`open_terminal_on_create`).
- Login shell with a clean environment (`login_shell`, `default_shell` "Login shell").
- Scrollback size (`scrollback`) and Unicode 11 character widths (`unicode11_widths`).
- Correct F1-F4 sequences, arrows in application cursor mode, Tab and Shift+Tab keys, X10 mouse reports.
- Physical keyboard keys reach the terminal instead of Steam (`capture_physical_keys`); Shift+Enter can send Meta+Enter (`shift_enter_sends_meta_enter`).
- Bell notifications for terminals you aren't looking at; clicking one opens the terminal (`bell_notifications`).
- Mouse wheel: mouse reports, arrow keys in full-screen apps, or scrollback (`custom_wheel_handling`).
- Terminal page: one xterm per terminal without leaked listeners, "Shell exited (code)" on exit, an "Exit fullscreen" button, typing goes on after entering or leaving fullscreen, no reconnect on fullscreen, an inline message for missing terminals.
- Stock `@decky/ui` components instead of custom markup: `PanelSectionRow`/`ButtonItem` in the side panel (the settings cog moved to the title bar, next to the loader's back button), `ToggleField`/`DropdownItem`/`TextField` with label and description and Steam's section headers on the settings pages.
- Settings page rebuilt from one list of rows, grouped into sections (Shell, Appearance, Input, Behavior, Experimental), and "Reset to Defaults". Rows follow Steam's settings layout: the control sits in the row next to its label (number fields, the Reset button).
- Acknowledgement page: Websockets is no longer listed, as the plugin no longer uses it.
- Settings and terminal page text is plain: section titles only, one short sentence per setting.
- New toggles: clean environment (`clean_environment`), refocus after the on-screen keyboard closes (`refocus_after_osk`).
- Extra keys profiles (`extra_keys_profiles`, `extra_keys_profile`): make new ones, pick one, rename, duplicate or delete it. On the Extra Keys page, add keys from an on-screen keyboard (Shift, Ctrl and Alt for chords like ^C or Alt+X, sticky Ctrl/Alt, Fn that unfolds F1-F12, or a key typed on a physical keyboard), make custom keys that send several keys in a row (Esc `:wq` Enter) under a label of your own, and edit, move or remove a key from its menu. New installs start with a Default profile (Esc, Tab, Ctrl, Alt and the arrows); a config with extra keys settings from before 0.6.0 (`extra_keys`, `extra_keys_tab`, `extra_keys_nano`, `custom_keys`) also gets a Migrated profile with its old row, selected. Tab and Shift+Tab show →| and |←.
- Font picker: the font is chosen from the monospace fonts installed on the device, with the font size next to it.
- The terminal refits and sends the new size when the window resizes (e.g. docking to an external display).
- The Menu button opens and closes the menu, and Steam's footer shows what the buttons do.
- Experimental: captured terminal input (`capture_input`), with A, B, X, Y and View as terminal keys while the on-screen keyboard is hidden (`gamepad_ab_keys`), persistent tmux sessions (`persistent_sessions`, needs tmux).

### Backend

- Event-driven pty I/O, with incremental UTF-8 decoding and titles read from the output.
- Removing a terminal or unloading the plugin hangs up the whole process group and closes the pty. Shells are no longer orphaned on reload or update.
- Reopening a terminal no longer types stray characters (`^[[I`, colors, cursor positions) into the shell after vim or emacs ran in it.
- `config.json` writes are atomic and serialised; a corrupt file falls back to defaults.

### Privacy

- Keystrokes and terminal output are no longer logged by the frontend.
- Bell events carry only the terminal id.

### Breaking and behaviour changes

- **Clean login environment:** shells start with an environment built from your user account instead of inheriting Decky's service environment. Variables you got from the service are gone; set them in your shell profile, or turn off `clean_environment` for the old behaviour.
- **Login shell:** known shells start with `-l`, so profile files are loaded. Turn off `login_shell` for the old behaviour.
- Resize no longer types an escape sequence into the shell.

### Build and release

- `pnpm build-zip` (`scripts/build-zip.sh`) builds an installable zip without Docker or the Decky CLI.
- Every CI run uploads an installable zip; tagged versions are released automatically, `-rc` versions as prereleases. See [docs/TESTING.md](./docs/TESTING.md).
- Browser UI tests (Playwright, 1280x800), once per `@decky/ui` flavour (4.x for Loader 3, 5.x for Loader 4): screenshots compared in CI on pull requests and `main`, layout checks and user flows for the side panel, settings and terminal pages; a [screenshot gallery](./docs/SCREENSHOTS.md) of every baseline. See [docs/TESTING.md](./docs/TESTING.md).
- Dependencies updated to the current Decky plugin template: xterm.js 6, `@decky/api` 1.2, React 19 types, react-icons 5, TypeScript 5.9, rollup 4.71. Types come from `@decky/ui` 5.x (what Decky Loader 4 injects); the plugin only uses exports that 4.x (Decky Loader 3) has too, and the UI tests run against both. Unused `@xterm/addon-attach` and `rollup-plugin-import-css` were removed.
