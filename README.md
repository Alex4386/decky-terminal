![Banner](https://github.com/user-attachments/assets/bfe5fa56-0f64-4f16-beb8-e6a46b9c18bd)

<!--
<p align="center"><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fplugins.deckbrew.xyz%2Fplugins&query=%24%5B%3F(%40.name%20%3D%3D%20'Decky%20Terminal')%5D.downloads&suffix=%20installs&label=decky&color=3ea6a3" /></p>
-->

## What is this?
Decky Terminal is a terminal emulator plugin for Decky Loader, that allows you to run command line applications while in the game mode, without exiting to KDE or equivalent desktop environment (on non-SteamOS).  
It is a simple terminal emulator based on [xterm.js](https://xtermjs.org/) and [React](https://reactjs.org/) that runs on top of Decky Loader., allowing you to run some quick command line applications.

### Compatibility
Works with Decky Loader 4.x (needed by the current Steam client) and Decky Loader 3.x (older Steam clients).

### Use cases
Here are some use cases that you can do with Decky Terminal:
* Quickly run some command-line application in game-mode
* Show off your `"31337"` Linux command line skills to public on the go 
* Edit simple file with vim/emacs without exiting to KDE jumping all the hoops  
  <sup>(GNU/Emacs installed seperately)</sup>
* Use it as your dumb terminal for your ssh  
  <sup>(phone hotspot data plan sold seperately)</sup>
* Manage your network infrastructure with GNU/Screen   
  <sup>(GNU/Screen installed seperately, RS232 to USB converter sold seperately)</sup>
* [Decide NPC's fate](https://www.youtube.com/watch?v=cLT465WM8uw)
* [Play BadApple](https://www.youtube.com/watch?v=pSygAG933Yw)
* [Fix broken IME inputs](https://gall.dcinside.com/mgallery/board/view/?id=umpc&no=65008)

## Features
* Multiple terminals, managed from the side panel; new terminals open right away
* Login shell with a clean environment built from your user account, like a desktop terminal
* Fullscreen mode, handheld mode (space reserved for the on-screen keyboard)
* Extra keys: Esc, Tab, arrows, F-keys, one-shot Ctrl/Alt (#11), custom keys, below or beside the terminal, as a row or a grid (#12, #13)
* Physical keyboard support: arrows, Esc and F-keys reach the terminal, Ctrl+V pastes (#20)
* Mouse wheel and mouse reports for apps like htop, vim and tmux
* Bell notifications for terminals you aren't looking at
* Private terminal I/O: keystrokes and output stay out of Steam's logs
* Runs on x86_64 and aarch64 (pure Python and JavaScript, tested on both in CI)
* Experimental: persistent tmux sessions, captured input with A/B keys, a [terminal API](./docs/API.md) for other plugins

## Configuration
Everything is set from the plugin's Settings page and stored in `config.json` in the plugin's Decky settings directory (`~/homebrew/settings/<plugin folder>/config.json`). Settings are grouped into the sections below, in the same order as the Settings page. Experimental settings are off by default. "Reset to defaults" at the bottom of Settings restores this table.

### Shell
How new terminals start.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `default_shell` | string | `""` | no | Shell for new terminals; `""` uses your login shell |
| `login_shell` | boolean | `true` | no | Start known shells with `-l` so profile files are loaded |
| `clean_environment` | boolean | `true` | no | Build the shell environment from your user account; `false` inherits Decky's service environment like 0.5.x |

### Appearance
Font and screen.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `font_family` | string | `""` | no | Comma-separated font list; `""` uses Hack, DejaVu Sans Mono, Noto Sans Mono |
| `font_size` | number \| null | `null` | no | Font size in px; `null` uses the xterm default |
| `scrollback` | number | `5000` | no | Lines kept above the screen |
| `unicode11_widths` | boolean | `true` | no | Unicode 11 widths for emoji and wide symbols, so prompts and TUIs stay aligned |

### Input
Keyboard, controller and mouse.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `use_dpad` | boolean | `false` | no | D-pad sends arrow keys |
| `disable_virtual_keyboard` | boolean | `false` | no | Don't pop up the on-screen keyboard on tap or the keyboard button |
| `capture_physical_keys` | boolean | `true` | no | Physical arrows, Esc and F-keys go to the terminal instead of Steam |
| `shift_enter_sends_meta_enter` | boolean | `false` | no | Shift+Enter sends ESC CR (a new line in Claude Code; vi mode in bash) |
| `disable_ctrl_v_paste` | boolean | `false` | no | Send `^V` to the terminal instead of pasting (#20) |
| `custom_wheel_handling` | boolean | `true` | no | Wheel sends mouse reports, arrow keys in full-screen apps, or scrolls the scrollback |
| `refocus_after_osk` | boolean | `true` | no | Give captured input back to the terminal when the on-screen keyboard closes |

### Extra Keys
On-screen soft keys.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `handheld_mode` | boolean | `false` | no | Reserve the area the on-screen keyboard covers |
| `extra_keys` | boolean | `false` | no | Show the extra keys (Esc, Tab, arrows, Ctrl/Alt, F-keys, custom keys) |
| `extra_keys_position` | `bottom` \| `left` \| `right` | `bottom` | no | Extra keys below the terminal or in a scrollable column beside it (#13) |
| `extra_keys_layout` | `row` \| `grid` | `row` | no | One row, or a wrapped grid with inverted-T arrows (#12) |
| `extra_keys_tab` | boolean | `true` | no | Show the Tab and Shift+Tab extra keys |
| `extra_keys_nano` | boolean | `false` | no | Show ^O and ^X extra keys (save and exit in nano) |
| `custom_keys` | list | `[]` | no | Your own extra keys (`label`, `send`), edited on the Extra Keys page |

### Behavior
Panel and notifications.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `open_terminal_on_create` | boolean | `true` | no | Open a terminal right after adding it in the side panel |
| `bell_notifications` | boolean | `true` | no | Toast when a terminal you aren't looking at rings the bell |

### Privacy
Where terminal data goes.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `io_transport` | `websocket` \| `decky` | `websocket` | no | Private local WebSocket for terminal I/O, or the old Decky events path |

### Experimental
Off by default; may change or break on Steam updates.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `use_display` | boolean | `false` | yes | Set `DISPLAY` so GUI applications can start |
| `capture_input` | boolean | `false` | yes | Keep arrows, Tab, Esc and Enter in the terminal instead of moving Steam focus |
| `gamepad_ab_keys` | boolean | `false` | yes | While input is captured, A sends Enter and B sends Esc (hold B to release) |
| `persistent_sessions` | boolean | `false` | yes | New terminals run in tmux and survive page closes and plugin restarts (needs tmux) |
| `external_api` | boolean | `false` | yes | Let other plugins and scripts show their own pty through a local socket ([docs/API.md](./docs/API.md)) |

### Internal
Not shown in Settings.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `__version__` | number | `1` | no | Config format version (internal) |

## Documentation
* [CHANGELOG.md](./CHANGELOG.md): what changed in each release
* [docs/TESTING.md](./docs/TESTING.md): automated tests and the on-device test checklist
* [docs/SCREENSHOTS.md](./docs/SCREENSHOTS.md): screenshots of every page (side panel, settings, terminal layouts)
* [docs/API.md](./docs/API.md): the experimental terminal API

## Build Instructions
See [BUILD.md](./BUILD.md) for detailed build instructions.


## License
Distributed under BSD-3-Clause License  
(`./src/common/xterm_css.tsx` is exempt from BSD-3-Clause License and distributed under MIT License)

