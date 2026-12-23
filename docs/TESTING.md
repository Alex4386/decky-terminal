# Testing Decky Terminal

Two kinds of testing: automated tests that run on every push, and a manual
checklist run on a real Steam Deck before a feature graduates or a release ships.

## 1. Automated tests

### Running them

```sh
pnpm install
pnpm typecheck
pnpm build
pnpm test             # frontend + backend
pnpm test:frontend    # node --test "tests/frontend/*.test.ts"
pnpm test:backend     # python3 -m unittest discover -s tests -t . -v
pnpm test:ui          # UI screenshots, layout checks and user flows in Chromium (not part of `pnpm test`)
```

Decky Loader runs the backend with Python 3.14. To match it locally:

```sh
uv venv -p 3.14 .venv
PATH="$PWD/.venv/bin:$PATH" pnpm test
```

Without tmux the persistent session tests are skipped. CI installs it, so
nothing is skipped there.

### What each suite covers

Frontend (`tests/frontend/*.test.ts`, Node's built-in test runner with type
stripping; tested modules must not import `@decky/*` or React):

| File | Covers |
|---|---|
| `config.test.ts` | `withDefaults`: junk input, wrong types, enum fallbacks, experimental keys default off |
| `docs.test.ts` | README's configuration table has a row for every config key with the right default and experimental flag; this file lists every experimental key; `docs/SCREENSHOTS.md` shows every UI baseline and links no missing image |
| `fit.test.ts` | Terminal size and page padding for every extra-keys, handheld and fullscreen combination |
| `focus.test.ts` | "Is the user looking at this terminal" check used to skip bell toasts |
| `font.test.ts` | Font family quoting (#9) |
| `keys.test.ts` | Soft-key sequences, Ctrl/Alt modifiers (#11), cursor modes, Shift+Enter, focus reports, captured input and A/B mapping |
| `mouse.test.ts` | Wheel accumulation and SGR / SGR-pixel / X10 encoding, pointer-to-cell |
| `steam_screenshot.test.ts` | `scripts/steam-screenshot.mjs` argument parsing and debug-target choice |

Backend (`tests/test_*.py`, stdlib `unittest` with the `tests/stubs/decky.py` stub):

| File | Covers |
|---|---|
| `test_terminal.py` | pty I/O, split UTF-8, OSC titles, resize, exit code event, replay without duplicates, shutdown kills the process group, bell throttling |
| `test_decky_terminal.py` | Config load/corrupt fallback/concurrent writes/reset, clean login environment, `-l` rule, create/remove/unload, bell event content |
| `test_main.py` | `send_terminal_binary` latin-1 encoding and rejection |
| `test_tmux.py` | Persistent sessions: off never runs tmux, plain pty without tmux, restore after shutdown, re-attach re-sends modes, removal kills the session, uninstall watchdog (most need tmux) |
| `test_api_server.py` | Terminal API: socket path per uid, private permissions, the peer's uid and pid, uid check, live toggle, spawn, list, kill, attach (replay, resize, several clients, slow client, persistent terminals), sharing a pty, bad requests, off by default; the `decky-terminal` command in a pty: attach, Ctrl+A keys, exit codes, terminal restored |
| `test_wire.py` | Protobuf codec: round trip, malformed and unknown fields, same result as Google's `protobuf` when installed |
| `test_common.py` | Config merge helper |
| `test_loader_modules.py` | The backend imports only standard library modules the released Decky Loader binary has (#27); `fake_termios` has the same values as `termios` |
| `test_antipatterns.py` | No plugin-owned WebSocket/HTTP server in `main.py`, `py_modules/` or `src/` (UNIX sockets allowed) |

### CI

`.github/workflows/test.yml` runs on every push and pull request on two
runners: `ubuntu-latest` (x86_64) and `ubuntu-24.04-arm` (aarch64, #21). Each
installs tmux on Python 3.14 and Node 24, then runs typecheck,
build, and both test suites. A `macos` job runs the backend tests on macOS (without
tmux). There is no BSD runner; run `pnpm test:backend` there by hand. The x86_64 leg also runs `pnpm build-zip` and
uploads the zip as the artifact `decky-terminal-<short sha>`.

`.github/workflows/ui.yml` runs the UI tests below on pull requests and on pushes
to `main`. It fails when a screenshot differs from its baseline.

`.github/workflows/steam.yml` takes the Steam screenshots below on pull requests and
on pushes to `main`, and posts them as a comment on the pull request.

`.github/workflows/release.yml` runs on `v*.*.*` tags. It fails unless the tag
is `v` + the `package.json` version, runs both workflows, and publishes
a GitHub release with `decky-terminal.zip`. If there is a release for the tag already
(e.g. a draft), it keeps its notes and adds the zip. Versions with a `-` suffix
(`v0.6.0-rc.1`) are published as prereleases.

### UI tests

The UI tests render the real pages from `src/` (side panel, terminal, settings)
in Chromium at the Steam Deck's 1280x800, with `@decky/ui` and `@decky/api`
swapped for browser stand-ins. They are slower than `pnpm test` and need a
browser, so they run on their own.

```sh
pnpm exec playwright install chromium   # once; or PLAYWRIGHT_CHROMIUM=/usr/bin/chromium
pnpm test:ui                            # build the harness, run tests/ui/*.spec.ts
pnpm test:ui:docker                     # the same in the container CI uses
pnpm test:ui:docker:update              # rewrite the screenshot baselines that changed
```

**The harness** (`ui-harness/`) is a separate rollup build
(`ui-harness/rollup.config.js` -> `ui-harness/dist/harness.js`); the plugin
bundle `dist/index.js` is built as before and never includes it.

- `mocks/decky-ui.tsx`: every `@decky/ui` export `src/` uses, rendering the
  DOM and class names Steam's components do, without the hash suffix
  (`gamepaddialog_Field` > `FieldLabelRow` > `FieldLabel` + `FieldChildren`,
  `FieldDescription`; Toggle rail and switch; `DialogDropDown` opening a
  context menu; `DialogTextInputBase`; `GenericConfirmDialog`; the loader's
  title bar with its back button and our `titleView`), styled like Game Mode
  (`steam.css`: dark background, Steam blue toggles, "Motiva Sans"/Arial,
  the status header and button-hint footer drawn over the page). `TextField`
  is a class component with `m_elInput` like Steam's; `findModuleExport`
  finds nothing, so callers take their fallbacks. A keyboard Esc inside a
  `Focusable` with `onCancelButton` calls it, standing in for B.
- Two `@decky/ui` flavours (`?dfl=4|5`): 4.x as Decky Loader 3 injects it
  (old Steam client) and 5.x as Decky Loader 4 does (ES-module Steam
  client, #27). In 5.x `staticClasses` has no `Text`/`Label`/
  `PanelSectionTitle`, and the mock's `Router` does nothing (real 5.x still
  has it; this only keeps navigation on the stock `Navigation`), so code that
  still relies on either fails. Playwright runs every test in both projects
  (`loader4-dfl5`, `loader3-dfl4`) against the same screenshots.
- `mocks/decky-api.ts`: an in-memory backend for the RPCs in `main.py`,
  Decky events, and recorded toasts. A terminal replays a fixed screen
  (colored prompt, Korean and emoji, a box-drawing meter) and echoes input.
  Unknown RPC names throw, so a renamed call fails the tests.
- `window.__harness` exposes `calls`, `toasts` and `navigations` (the
  `Navigation` calls; `Router.*` when the code falls back to it) to the tests, `emit` to push Decky events (terminal output,
  `terminal_exit#<id>`) into the page, and `backend` to change the fake
  terminals or config mid-test (e.g. remove the open terminal, or make an RPC
  reject with `backend.failing.push('<route>')`).

To look at a page by hand:

```sh
pnpm ui:build && pnpm ui:serve     # http://127.0.0.1:4173/
```

| URL parameter | Values |
|---|---|
| `page` | `settings` (default), `extrakeys`, `acknowledgement`, `terminal`, `panel` |
| `config` | URL-encoded JSON merged into `config.json`, e.g. `{"extra_keys":true,"handheld_mode":true}` |
| `terminal` | `running` (default), `exited`, `missing` |
| `fullscreen` | `1` presses the fullscreen button once the terminal is connected |
| `dfl` | `5` (default; Decky Loader 4) or `4` (Decky Loader 3): the `@decky/ui` flavour |
| `navigation` | `missing`: `Navigation` is empty, as when `@decky/ui` failed to set it up |
| `useparams` | `missing`: `@decky/ui` has no `useParams` (#24); the terminal is in the page's path instead |

**Scenarios** (`tests/ui/`). Every test fails on a console error or page
error.

| File | Covers |
|---|---|
| `settings.spec.ts` | The section headers in order, each with its rows; every row of `settings_rows.ts` in order as a stock field with its description and control; a toggle, the shell dropdown and number fields write `append_config` with the right value (number fields drop `abc`, `0`, `-3`; they save once, debounced, and right away when leaving the page); the font dropdown lists `get_fonts` after Default and keeps a font that isn't installed; the font size buttons step and stop at 6 and 48; Reset to defaults reloads the defaults, Cancel keeps the config; Extra Keys page: old extra keys settings become the first profile, the toggle, a key's menu moves and removes it, the Add Key picker (Ctrl turns `c` into ^C, a typed key is added, Esc cancels), a custom key records on-screen and typed keys, takes a label and opens again with Edit, a new profile starts empty, duplicate, rename, switch and delete profiles, saved profiles load as saved |
| `panel.spec.ts` | Side panel with an exited terminal and an external one ("(external)"); opening one navigates, then closes the side menu; Add Terminal calls `create_terminal`, lists it and opens it through `Navigation` (#27; stays in the panel with `open_terminal_on_create` off); with `Navigation` empty it falls back to `Router`; a failing `create_terminal`, or one that is never answered, shows a toast; removing a terminal drops it from the list; the title-bar cog opens settings |
| `terminal.spec.ts` | Default page; extra keys bottom row; square menu button at the top left (also in fullscreen), the menu drawer over the left of the terminal with the terminal's status and no resize when it opens or closes, Add Terminal in the drawer creates and opens one terminal, B (Esc in the mock) closes it and focus goes back to the terminal; fullscreen (URL and button: more rows, then the old size back); nano/tab keys shown and hidden from old settings; custom keys from old settings show up and send their sequence; the selected profile's keys show up and send; soft Ctrl/Alt latch for one typed key and clear; window resize sends the new size; keyboard button and tapping the terminal click the hidden text field that opens Steam's keyboard, or only focus with `disable_virtual_keyboard`; OSC 0 title in the header; shell exited (input dropped), exit while fullscreen, terminal removed while open; Capture Terminal Input with Ctrl+Shift+F10 and tapping the terminal; terminal not found; typing echoes; the mouse wheel sends SGR reports through our handler (guards the private xterm field it reads) |

Layout checks on each terminal scenario: the terminal box is inside the
viewport and above Game Mode's 40px button-hint footer; xterm isn't clipped on the right; the blank strip under the last row
is under one row (plus the rows `terminalSize()` drops on purpose: one in
fullscreen, three for bottom keys in handheld mode); rows >= 10 and cols >= 60;
every extra key is on screen (above the footer) or inside such a scroll
container. Soft keys send `^C` -> `\x03`,
`F1` -> `\x1bOP`, and soft Ctrl then Left -> `\x1b[1;5D` through the mock.

**Adding a scenario.** Open the page with `page.goto(harnessUrl(<page>, {
config, terminal, fullscreen }))` from `tests/ui/fixtures.ts`, act like a user
(`getByRole` buttons, `fill` inputs, `page.keyboard`), then assert on what the
user sees and on what reached the backend or router: `calls(page)`,
`savedConfig(page)` (`append_config` patches), `sentInput(page)`
(`send_terminal_input` data), `navigations(page)`. On the terminal page use
`openTerminal()` so the test starts after the first fit. Poll (`expect.poll`)
for anything debounced or async. If a flow needs something the mocks don't do,
extend `ui-harness/mocks/` minimally and keep it deterministic; don't change
`src/` to suit the harness. A new screenshot goes in
`docs/SCREENSHOTS.md` (checked by `docs.test.ts`).

**Baselines** live in `tests/ui/__screenshots__/<spec file>/`. After an
intended UI change run `pnpm test:ui:docker:update`, look at the changed PNGs, and
commit them with the change. [SCREENSHOTS.md](./SCREENSHOTS.md) shows them
all with a caption. They are made in a container with a fixed browser and
fonts (`tests/ui/Dockerfile`, run by `scripts/ui-tests.sh`), where a comparison
allows 50 pixels to differ, so a changed icon or word fails. Outside it, 1% may
differ (fonts and anti-aliasing vary between machines): `pnpm test:ui` is fine
for working on a page, but don't commit baselines from `pnpm test:ui:update`. Text uses fixed fonts so glyphs don't depend
on what the machine prefers: the harness sets `font_family` to
`DejaVu Sans Mono, WenQuanYi Zen Hei Mono, Noto Color Emoji` unless a scenario
overrides it, and the UI falls back from Motiva Sans to Arial (Liberation Sans).
Without Docker, download the `*-actual.png` files from the CI artifact, check
them, and commit those.

**CI artifacts.** The `ui` job always uploads `ui-screenshots`, with
`playwright-report/` (open `index.html`: each test with its screenshot, and
expected/actual/diff images on failure) and `test-results/` (the final
screenshot of every test). Reviewers can see how a PR's pages look there
without a Deck. The job summary lists the screenshots that differ from their
baseline and links the artifact.

**What the mocks can't tell you.** They approximate Steam's styles, not copy
them: fonts, spacing, focus rings and controller navigation differ, the
on-screen keyboard isn't there, the dropdown menu and modals only imitate
Steam's, `SteamSpinner` is text. Use
the screenshots to catch layout regressions and the on-device checklist below
for how it really looks and feels. Only a device can check:

- the on-screen keyboard: that the hidden text field really opens it, Paste
  (#20), refocus after it closes, handheld mode keeping it off the prompt;
- gamepad focus and buttons: d-pad between header, terminal, extra keys and the menu, B closing the menu,
  `use_dpad`, A/B with `gamepad_ab_keys`, holding B, QAM over the page;
- real Steam routing (`useParams`, the Router context), bell toasts, sleep and
  resume, and a resolution change when docked.

### Steam screenshots

`scripts/steam-screens.mjs` runs the plugin in real Steam: Game Mode at 1280x800 in a
container (`tests/steam/`), without a GPU or a sign-in, with the latest released Decky
Loader. It opens each screen of the plugin and takes a picture. It needs Docker, about
4 GB of disk and a CPU with AVX2 (Decky Loader's binary uses it).

```sh
pnpm build-zip
scripts/build-zip-at.sh main base.zip   # what to compare with
node scripts/steam-screens.mjs --base base.zip --head out/decky-terminal.zip
node scripts/steam-compare.mjs out/steam-screens
```

- It fails when the plugin's backend doesn't start (#27) or a screen can't be opened. A
  screen that looks different doesn't fail; look at the comment.
- `--loader v3.2.10` uses another Decky Loader, `--keep` leaves Steam running for the next run.
- Both builds run in the same Steam, so an update of Steam doesn't show up as a change.
- A new screen goes in `SCREENS`. The top bar, process ids and the blinking cursor are
  hidden, because they differ every time.

In CI the comment has the pictures before and after, and where they differ, and is
updated on every push. The pictures are on the `ci-screenshots` branch, which only has the
latest ones of each pull request. Pull requests from forks can't write there: their
pictures are in the `steam-screenshots` artifact. Not covered: the on-screen keyboard, a
physical controller, touch, and SteamOS itself.

**Screenshots of a device** (manual, not CI):
`scripts/steam-screenshot.mjs` talks to Steam's CEF remote debugger (enable
Decky > Developer > Allow Remote CEF Debugging) with Node 22+ and no
dependencies. It navigates with Decky's `DFL.Router` in `SharedJSContext`,
waits, and captures the Big Picture window to `out/steam-<name>.png`:

```sh
node scripts/steam-screenshot.mjs --host steamdeck.local --list          # debug targets
node scripts/steam-screenshot.mjs --host steamdeck.local --settings
node scripts/steam-screenshot.mjs --host steamdeck.local --terminal <id> # id from the side panel
node scripts/steam-screenshot.mjs --host steamdeck.local --route /library/home --name library
```

The debugger port gives full control of Steam to anyone on the network; turn
it off afterwards, and check screenshots for private data before sharing them.

## 2. UI/UX test rollout

Things that depend on Steam's UI, the controller, the on-screen keyboard or
CEF can only be checked on a device. The rollout goes in stages:

1. **Install a test build on a Deck.**
   - A branch or PR build: open the CI run, download the
     `decky-terminal-<short sha>` artifact, and unzip it once (GitHub wraps it)
     to get `decky-terminal.zip`.
   - A release candidate: download `decky-terminal.zip` from a GitHub
     prerelease (`v0.6.0-rc.N`).
   - On the Deck, enable Decky's developer mode, then Decky settings >
     Developer > Install Plugin from ZIP File. Or copy the unzipped
     `Decky Terminal` folder into `~/homebrew/plugins/` and restart Decky.
2. **Run the checklist below** for everything the change touches, plus the
   basic flows and the regression items.
3. **Experimental features are opt-in.** New or risky behaviour ships behind a
   config key in `EXPERIMENTAL_KEYS` (`src/common/config.ts`). These keys are
   off by default and shown in the Experimental section of Settings, so
   testers turn them on one at a time. Current experimental keys:
   - `use_display`
   - `capture_input`
   - `gamepad_ab_keys`
   - `persistent_sessions`
   - `external_api`
4. **Graduating a feature.** A feature leaves Experimental (its key is removed
   from `EXPERIMENTAL_KEYS` and its default may flip) only after its checklist
   section below passes on a device, with no open regressions. Update the
   README table and CHANGELOG in the same change.
5. **Resetting.** Settings > "Reset to defaults" restores every default,
   including custom keys. If the UI won't load, delete `config.json` in the
   plugin's settings directory: `~/homebrew/settings/<plugin folder>/config.json`,
   where `<plugin folder>` is the directory under `~/homebrew/plugins/` (for
   example `Decky Terminal`). Then reload the plugin.

### Where the logs are

- Backend: `~/homebrew/logs/<plugin folder>/` (Decky's plugin log). It never
  contains keystrokes or terminal output.
- Frontend: Steam's CEF console. Enable "Allow Remote CEF Debugging" in Decky's
  developer settings and open `http://<deck-ip>:8081` from a desktop Chromium,
  or read `~/.local/share/Steam/logs/webhelper_js.txt`.
- When filing a result, attach logs only after checking they hold no private
  data.

## 3. On-device checklist

Run on a Steam Deck in Game Mode. Each item gives the steps and the expected
result. Copy the relevant sections into the PR or release-candidate issue and
tick them.

### Basic flows

- [ ] Side panel: add a terminal. With `open_terminal_on_create` on, the side menu closes and the new terminal opens; with it off, the list refreshes and nothing opens.
- [ ] Reopen the side panel: the new terminal is in the list (no stale list).
- [ ] Open an existing terminal, type `echo hi`, go Back, reopen it: the earlier output is replayed once, not doubled, with no broken character at the end.
- [ ] Remove a terminal from the side panel: it disappears; a background `sleep 1000 &` started in it is gone (`pgrep sleep` in another terminal).
- [ ] Remove a terminal while its page is open (from the QAM): the page shows "Shell exited (unknown)" and stops taking input.
- [ ] `exit` in a shell: page leaves fullscreen, shows "Shell exited (0)" next to the title, blocks input.
- [ ] Open a terminal id that no longer exists: a dim "not found" message, no redirect loop.
- [ ] Fullscreen: enter and exit with the button; the terminal refits (no cut-off or blank columns/rows), does not reconnect, and the "Exit fullscreen" button doesn't overlap the terminal (7em padding).
- [ ] Dock to an external display (or change Steam's resolution) with a terminal open: it refits to the new size; `tput cols; tput lines` matches.
- [ ] On-screen keyboard (OSK): the keyboard button and tapping the terminal open it; typing, Enter and Backspace work; the terminal gets focus back when it closes.
- [ ] `refocus_after_osk` with `capture_input` on: closing the OSK gives input back to the terminal (keep typing on a physical keyboard); with `refocus_after_osk` off it doesn't, until you tap the terminal.
- [ ] `handheld_mode`: the area under the terminal is reserved; the OSK doesn't cover the prompt.
- [ ] `disable_virtual_keyboard`: tapping the terminal or the keyboard button doesn't open the OSK.
- [ ] Reload the plugin (or update it) with a terminal open: the page shows "Shell exited" and does not loop reconnecting; shells were stopped (no orphaned shells in `ps`).
- [ ] Sleep and resume the Deck with a terminal open: it keeps working; the screen is not drawn twice.
- [ ] Settings page: sections Shell, Appearance, Input, Behavior, Experimental in that order, each a title only; descriptions are one plain sentence. Number fields and the Reset button sit in their row like Steam's own settings.
- [ ] Settings > Reset to defaults: asks for confirmation, then every row shows its default.

### Regression: #9 font, #11 modifiers, #20 paste, #24 route

- [ ] #9: pick a font with spaces (for example `Noto Sans Mono`) from the Font dropdown; the terminal uses it. Default uses Hack / DejaVu Sans Mono / Noto Sans Mono.
- [ ] #11: soft Ctrl then `c` sends ^C; soft Alt then `b` moves back a word in bash; both release after one key. Keys added on the Extra Keys page work.
- [ ] #20: the OSK Paste button / Ctrl+V pastes the clipboard. With Alternate Paste Handler off, Ctrl+V sends `^V` instead (check with `cat -v`).
- [ ] #24: opening a terminal from the side panel and from a bell toast lands on the right terminal on the current Steam client (no TypeError in the console).

### Login shell and environment (`default_shell`, `login_shell`, `clean_environment`, `use_display`)

- [ ] `default_shell` "Login shell": the user's passwd shell starts; picking another shell from the list uses it for new terminals.
- [ ] `login_shell` on: `~/.bash_profile` / `~/.profile` is loaded (`shopt -q login_shell && echo login`). Off: it isn't.
- [ ] `env` shows a clean environment (HOME, USER, SHELL, PATH with `~/.local/bin`) and no Decky service variables. Note anything users may miss.
- [ ] `clean_environment` off, new terminal: `env` shows Decky's service variables (no `LD_LIBRARY_PATH`), `TERM=xterm-256color`, starts in `$HOME`; `use_display` and `persistent_sessions` (tmux) still work. On again: back to the clean environment.
- [ ] `use_display` (experimental): `echo $DISPLAY` is set and a simple GUI app can start; off: `DISPLAY` is unset.

### Fonts and display (`font_family`, `font_size`, `scrollback`, `unicode11_widths`)

- [ ] `font_family`: the Font dropdown lists Default and the monospace fonts installed on the Deck, including ones in `~/.local/share/fonts` (compare with `fc-list :spacing=mono family`); a font set by hand in `config.json` that isn't installed stays selected.
- [ ] `font_size`: the buttons next to the font resize text and the terminal refits; they stop at 6 and 48.
- [ ] `scrollback`: with 100, `seq 1000` keeps about 100 lines of history; clearing the field falls back to 5000.
- [ ] `unicode11_widths`: emoji and wide symbols in a prompt or TUI don't misalign the cursor.

### Extra keys (`extra_keys`, `extra_keys_profiles`, `extra_keys_profile`)

- [ ] Fresh install: one profile, Default (Esc, →|, Ctrl, Alt, arrows).
- [ ] Upgrade from 0.5.x with extra keys on, Tab off, nano on and a custom key: profiles Default and Migrated, Migrated selected with the same keys in the same order; the row under the terminal looks the same as 0.5.x. Turning a setting on later doesn't add another Migrated profile.
- [ ] Extra Keys page: the toggle shows and hides the row; A on a key opens Edit / Move Left / Move Right / Remove and the row under the terminal follows.
- [ ] Add Key: the on-screen keyboard is reachable with the d-pad; Shift, Ctrl and Alt latch and relabel the keys (Ctrl then `c` adds ^C); Special Keys adds sticky Ctrl/Alt and Fn, which unfolds F1-F12 in the row; typing a key on a physical keyboard adds it; B closes it without adding.
- [ ] Custom Key (in Add Key): the d-pad goes from the keyboard to Label and Save; keys record in order from the on-screen keyboard and a physical one (Enter records Enter, not the focused key); the button at the end of the recorded keys takes the last one off; an empty Label uses the keys as the label. A key with Esc `:` `w` `q` Enter saves and quits vim.
- [ ] Edit: a plain key is replaced by the one picked; a custom key opens with its keys and label, also one from 0.5.x custom keys.
- [ ] Profiles: + makes an empty one with the name you give; ⋯ has Rename, Duplicate and Delete (disabled for the last profile); switch from the Profile dropdown; the terminal shows the selected profile's keys; profiles survive a plugin reload.
- [ ] In nano, ^O and ^X from a profile save and exit; soft Alt then ^X sends `\e^X` and releases (check with `cat -v`).
- [ ] F1-F4 work in `mc`/`htop`/nano help; F5-F12 unchanged.
- [ ] Arrows work in the shell and in vim/less/htop (application cursor mode).
- [ ] Ctrl+Left sends `\e[1;5D`, Alt+F5 `\e[15;3~` (check with `cat -v`); Esc, Tab, Shift+Tab (`\e[Z`), ^C/^D/^R/^Z and custom keys take the one-shot Ctrl/Alt and release it.
- [ ] Menu (#13): the square button at the top left (and left of "Exit fullscreen") slides a drawer out over the left of the terminal; the terminal doesn't resize (`tput cols; tput lines` unchanged). It shows Status (Running, or Exited with the code), PID and Size (matches `tput cols; tput lines`); the terminal list marks the current one and opens another; Add Terminal opens a new one; Settings opens the settings page. With the OSK open (and with handheld mode on and off) the menu button stays reachable; B, tapping the terminal and the menu button close it and the terminal gets focus back; d-pad focus moves between the drawer and the header. Works with `extra_keys` off.
- [ ] ☰ (the Menu button) opens and closes the menu on the first press, with input captured or not; the footer shows "☰ Menu" while the terminal page is shown, and typing on a physical keyboard still reaches the shell.
- [ ] With input captured and Gamepad Keys on, the footer shows A Enter, B Esc, X Backspace, Y Space; after holding B it shows A Select, B Back again.
- [ ] Inside vim/neovim/tmux (focus reporting on): tapping soft Ctrl/Alt then a key still applies the modifier.
- [ ] Handheld mode + extra keys: 3 rows are taken off only when both are on; check the bottom keys aren't covered by the OSK.

### Physical keyboard and keys (`capture_physical_keys`, `shift_enter_sends_meta_enter`, `use_dpad`)

With a USB or Bluetooth keyboard:

- [ ] `capture_physical_keys` on: arrows, Esc and F-keys go to the terminal, not Steam navigation; Ctrl+1/Ctrl+2 and other Steam shortcuts still work.
- [ ] Ctrl+V pastes (#20).
- [ ] `shift_enter_sends_meta_enter` on: Shift+Enter makes a new line in Claude Code; off: plain Enter.
- [ ] `use_dpad` on: the d-pad sends arrows (one per press), in both cursor modes.

### Mouse wheel (`custom_wheel_handling`)

- [ ] Trackpad and stick scrolling scroll the shell's scrollback; the step size feels right with Steam's emulated wheel.
- [ ] In `less` / `vim` without mouse: the wheel sends arrow keys.
- [ ] In htop, vim with `mouse=a`, tmux, and Claude Code's fullscreen view: the wheel scrolls via mouse reports; clicks land on the right cell.
- [ ] Touchscreen scrolling and text selection still work.
- [ ] Ctrl+wheel over the terminal doesn't zoom Steam.
- [ ] Toggle off, reopen the terminal: xterm's own wheel handling is back.

### Bell (`bell_notifications`)

- [ ] Run `sleep 5; printf '\a'`, switch to a game or the library: a toast with the terminal title appears; clicking it brings the terminal page to the front, also during a game.
- [ ] With the terminal page in front: no toast, including while the OSK is up (bash tab-completion bell while typing on the OSK).
- [ ] Note whether `document.hasFocus()` turns false with a game in front (if not, background bells are skipped).
- [ ] Repeated bells give at most one toast per 3 s per terminal; the sound is acceptable.
- [ ] Turning the setting off stops toasts immediately.

### Captured input (`capture_input`, `gamepad_ab_keys`, experimental)

- [ ] With focus on a header button, physical arrows, Tab, Esc go to the terminal in vim/htop/less, in both cursor modes, each key once (no doubles, also when the controller event arrives a tick after the keydown).
- [ ] Ctrl+Shift+F10 releases and captures again; tapping the terminal captures again.
- [ ] Capture does nothing on other pages or after going Back; the console doesn't show "Steam router state unavailable; using page visibility for capture_input".
- [ ] The OSK's Enter and Backspace work while captured; the terminal gets focus back when it closes.
- [ ] With the QAM or Steam menu open over the terminal, the d-pad, A and a physical keyboard move through the menu, not into the terminal.
- [ ] `use_dpad` on: captured and released, one arrow per press.
- [ ] A shell exit releases capture.
- [ ] `gamepad_ab_keys` on: A sends Enter, short B sends Esc, holding B for 0.7 s releases and then B goes Back (holding B doesn't auto-repeat and restart the timer). Steam and QAM buttons always work. Known: A can't press on-screen buttons while captured; touch works.

### Persistent sessions (`persistent_sessions`, experimental)

- [ ] Install tmux into `~/.local/bin` (SteamOS root is read-only); turn the setting on and add a terminal: it runs in tmux (no status bar, no prefix key).
- [ ] Start `top`, go Back, reopen: it is still running; mouse tracking, alternate screen and bracketed paste work after reopen.
- [ ] Reload the plugin / restart Decky: the terminal is restored in the side panel with its process still running.
- [ ] The wheel scrolls tmux's history (always handled for persistent terminals).
- [ ] Removing the terminal ends its tmux session (`tmux -L decky-terminal ls`).
- [ ] Turning the setting off with sessions alive: existing ones stay listed and usable; new terminals are normal shells.
- [ ] Without tmux installed: the setting does nothing harmful; terminals start normally.
- [ ] Uninstall the plugin: within about a minute the private tmux server is gone. Update the plugin: sessions survive.

### Terminal API (`external_api`, experimental)

- [ ] Off: no `/run/user/$(id -u)/decky-terminal.sock` and no `~/.local/bin/decky-terminal`.
- [ ] On: both appear without restarting (socket 0600). Turning it off removes both and disconnects attached clients; their terminals keep running.
- [ ] On a system where the user isn't uid 1000 (e.g. some CachyOS installs): the same, with that uid in the path.
- [ ] Over SSH, `decky-terminal spawn vim`: vim fills the window and follows its resizes; Ctrl+A D detaches and leaves the SSH shell clean (echo, cursor, mouse, colors). `decky-terminal ls` lists it, `decky-terminal attach` shows vim as it was.
- [ ] With the same terminal open in Game Mode: typing on either side shows on both; after detaching, the page is back at its own size.
- [ ] Ctrl+A A moves to the start of the line in bash. No stray characters are typed into the shell after attaching to a terminal where vim ran.
- [ ] Attaching to a persistent terminal works the same (`persistent_sessions`).
- [ ] The side panel, while open, follows `decky-terminal spawn -d` and `kill`.
- [ ] `decky-terminal share -t demo htop` shows "demo (external)" in the side panel and it works (input, resize, Ctrl+C). Quitting htop ends it with `[process exited]`; removing it from the side panel sends the process SIGHUP.
- [ ] Uninstalling the plugin removes `~/.local/bin/decky-terminal`.

### aarch64 (#21)

- [ ] On an aarch64 device running Decky Loader (when available), the basic flows above pass.
