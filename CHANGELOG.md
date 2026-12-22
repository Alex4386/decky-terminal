# Changelog

## 1.0.0

Settings keys are listed in the README's [Configuration](./README.md#configuration) table. Experimental settings are off by default.

### Fixed issues

- Handheld mode: bottom extra keys now sit above the on-screen keyboard area instead of inside it, where the keyboard covered them.
- **#9** The font setting is applied: font names are quoted, with a monospace fallback.
- **#11** One-shot Ctrl/Alt modifiers and custom extra keys (`custom_keys`). Modifiers now apply to every soft key (Esc, Tab, arrows, F-keys, ^C row, custom keys) and to physical typing, using xterm's modifier codes for arrows and F-keys. Focus reports from vim/tmux no longer use up a soft modifier.
- **#12** Grid layout for the extra keys with inverted-T arrows (`extra_keys_layout`).
- **#13** Extra keys in a column beside the terminal (`extra_keys_position`).
- **#20** Ctrl+V (the Paste button on the on-screen keyboard) pastes; `disable_ctrl_v_paste` sends ^V instead.
- **#21** aarch64: the plugin is pure Python and JavaScript, and CI now runs the tests on an aarch64 runner too. (Steam Machine lightstrip support is not done.)
- **#22** Experimental terminal API: other plugins and scripts can show a pty they own (`external_api`, see [docs/API.md](./docs/API.md)).
- **#24** Opening a terminal no longer breaks on Steam clients where `useParams()` throws.
- **#27** Works on the new Steam client with Decky Loader 4 (`@decky/ui` 5) and still on Decky Loader 3: navigation goes through the stock `Navigation` API (the Steam-internal `Router` is only a fallback), text no longer uses the `staticClasses` entries `@decky/ui` 5 removed, and a failing Add/Remove Terminal shows a toast instead of doing nothing.

### Features

- New terminals open right away (`open_terminal_on_create`).
- Login shell with a clean environment (`login_shell`, `default_shell` "Login shell (default)").
- Scrollback size (`scrollback`) and Unicode 11 character widths (`unicode11_widths`).
- Correct F1-F4 sequences, arrows in application cursor mode, Tab and Shift+Tab keys, X10 mouse reports.
- Physical keyboard keys reach the terminal instead of Steam (`capture_physical_keys`); Shift+Enter can send Meta+Enter (`shift_enter_sends_meta_enter`).
- Bell notifications for terminals you aren't looking at; clicking one opens the terminal (`bell_notifications`).
- Mouse wheel: mouse reports, arrow keys in full-screen apps, or scrollback (`custom_wheel_handling`).
- Terminal page: one xterm per terminal without leaked listeners, "Shell exited (code)" on exit, an "Exit fullscreen" button, no reconnect on fullscreen, an inline message for missing terminals.
- Stock `@decky/ui` components instead of custom markup: `PanelSectionRow`/`ButtonItem` in the side panel (the settings cog moved to the title bar, next to the loader's back button), `ToggleField`/`DropdownItem`/`TextField` with label and description and Steam's section headers on the settings pages.
- Settings page rebuilt from one list of rows, grouped into sections with a subtitle each (Shell, Appearance, Input, Extra Keys, Behavior, Privacy, Experimental), a note on options that came from a community fork, and "Reset to defaults".
- Fork features that were hard-coded can now be turned off: clean environment (`clean_environment`), Tab/Shift+Tab soft keys (`extra_keys_tab`), refocus after the on-screen keyboard closes (`refocus_after_osk`). Nano ^O/^X soft keys are opt-in (`extra_keys_nano`).
- The terminal refits and sends the new size when the window resizes (e.g. docking to an external display); the captured-input status button stays on one line.
- Experimental: captured terminal input and A/B keys (`capture_input`, `gamepad_ab_keys`), persistent tmux sessions (`persistent_sessions`, needs tmux).

### Backend

- Event-driven pty I/O, with incremental UTF-8 decoding and titles read from the output.
- Removing a terminal or unloading the plugin hangs up the whole process group and closes the pty. Shells are no longer orphaned on reload or update.
- `config.json` writes are atomic and serialised; a corrupt file falls back to defaults.

### Privacy

- Keystrokes and terminal output are no longer logged by the frontend.
- Terminal input and output use a private local WebSocket (127.0.0.1, per-start secret in the subprotocol) instead of Decky events, so they stay out of Steam's logs (`io_transport`).
- Bell events carry only the terminal id.

### Breaking and behaviour changes

- **Clean login environment:** shells start with an environment built from your user account instead of inheriting Decky's service environment. Variables you got from the service are gone; set them in your shell profile, or turn off `clean_environment` for the old behaviour.
- **Login shell:** known shells start with `-l`, so profile files are loaded. Turn off `login_shell` for the old behaviour.
- **WebSocket transport by default:** set `io_transport` to `decky` to go back to Decky events (falls back automatically if the socket can't open).
- Resize no longer types an escape sequence into the shell.

### Build and release

- `pnpm build-zip` (`scripts/build-zip.sh`) builds an installable zip without Docker or the Decky CLI.
- Every CI run uploads an installable zip; tagged versions are released automatically, `-rc` versions as prereleases. See [docs/TESTING.md](./docs/TESTING.md).
- Browser UI tests (Playwright, 1280x800), once per `@decky/ui` flavour (4.x for Loader 3, 5.x for Loader 4): screenshots, layout checks and user flows for the side panel, settings and terminal pages; a [screenshot gallery](./docs/SCREENSHOTS.md) of every baseline. See [docs/TESTING.md](./docs/TESTING.md).
- Dependencies updated to the current Decky plugin template: xterm.js 6, `@decky/api` 1.2, React 19 types, react-icons 5, TypeScript 5.9, rollup 4.71. Types come from `@decky/ui` 5.x (what Decky Loader 4 injects); the plugin only uses exports that 4.x (Decky Loader 3) has too, and the UI tests run against both. Unused `@xterm/addon-attach` and `rollup-plugin-import-css` were removed.

### Credits

Ideas and code were ported from community forks:

- **mweitl**: event-driven pty backend, clean login environment, private WebSocket I/O, tmux persistent sessions, physical key capture, Tab/Shift+Tab keys, mouse wheel handling, bell, build-zip script.
- **vrgimael**: captured terminal input, A/B gamepad keys, key-to-sequence mapping, Steam router lookup, refocus after the on-screen keyboard.
- **Efreak**: ^O/^X soft keys for nano.
- **honjow**: tag-driven GitHub release workflow.
- **Efreak**: nano-friendly control keys (^O/^X), now possible with custom keys and the one-shot Ctrl.
