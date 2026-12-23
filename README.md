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
* Extra keys below the terminal: Esc, Tab, arrows, F-keys, one-shot Ctrl/Alt (#11) and your own keys, in profiles you can switch between and arrange from an on-screen keyboard
* Menu at the top left of the terminal page: the terminal's status, PID and size, the other terminals, Add Terminal and Settings (#13)
* Physical keyboard support: arrows, Esc and F-keys reach the terminal, Ctrl+V pastes (#20)
* Mouse wheel and mouse reports for apps like htop, vim and tmux
* Bell notifications for terminals you aren't looking at
* Private terminal I/O: keystrokes and output stay out of Steam's logs
* Runs on x86_64 and aarch64 (pure Python and JavaScript, tested on both in CI)
* Experimental: persistent tmux sessions, captured input with gamepad keys, a [`decky-terminal` command and API](./docs/API.md) to use terminals from other shells, scripts and plugins

## Configuration
Everything is set from the plugin's Settings page and stored in `config.json` in the plugin's Decky settings directory (`~/homebrew/settings/<plugin folder>/config.json`). Settings are grouped into the sections below, in the same order as the Settings page. Experimental settings are off by default. "Reset to defaults" at the bottom of Settings restores this table.

### Shell
How new terminals start.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `default_shell` | string | `""` | no | Change the default shell of the terminal |
| `login_shell` | boolean | `true` | no | Start the shell as a login shell |
| `clean_environment` | boolean | `true` | no | Start the shell with your user's environment |

### Appearance
Font and screen.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `font_family` | string | `""` | no | Change the font of the terminal, picked from the installed monospace fonts (empty: default) |
| `font_size` | number \| null | `null` | no | Change the font size of the terminal (6 to 48, set next to the font) |
| `scrollback` | number | `5000` | no | Change the number of lines kept in the scrollback |
| `unicode11_widths` | boolean | `true` | no | Use Unicode 11 widths for emoji and wide symbols |

### Input
Keyboard, controller and mouse.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `use_dpad` | boolean | `false` | no | Use DPads as arrow key in terminal |
| `disable_virtual_keyboard` | boolean | `false` | no | Use if you don't want virtual keyboard to popup when terminal is clicked or keyboard button is pressed |
| `capture_physical_keys` | boolean | `true` | no | Send arrows, Esc and F-keys of a physical keyboard to the terminal |
| `shift_enter_sends_meta_enter` | boolean | `false` | no | Send Meta+Enter to the terminal on Shift+Enter |
| `alternate_paste_handler` | boolean | `true` | no | Paste with Ctrl+V and the Paste button on the virtual keyboard; off sends ^V. Replaces `disable_ctrl_v_paste`, which is still read when this isn't set |
| `custom_wheel_handling` | boolean | `true` | no | Send the mouse wheel to terminal applications |
| `handheld_mode` | boolean | `false` | no | Enabling this will pre-allocate the area used by virtual keyboard |
| `refocus_after_osk` | boolean | `true` | no | Focus the terminal again when the virtual keyboard closes |

### Extra Keys
On-screen soft keys.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `extra_keys` | boolean | `false` | no | Add a row for arrow keys, Ctrl+C,D,Z, modifiers and custom keys |
| `extra_keys_profiles` | list | `[]` | no | Key profiles (`name`, `keys`), edited on the Extra Keys page; a custom key is `{"label": "wq", "keys": ["esc", ":", "w", "q", "enter"]}`; a new config gets Default (Esc, Tab, Ctrl, Alt and the arrows) |
| `extra_keys_profile` | number | `0` | no | Index of the profile shown in the extra keys row |

A config from before 0.6.0 that has `extra_keys`, `extra_keys_tab`, `extra_keys_nano` or `custom_keys` also gets a **Migrated** profile, selected, with the row those settings showed. This happens once, on the first load after the update.

### Behavior
Panel and notifications.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `open_terminal_on_create` | boolean | `true` | no | Open a terminal right after adding it |
| `bell_notifications` | boolean | `true` | no | Show a notification when a terminal in the background rings the bell |

### Experimental
Off by default.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `use_display` | boolean | `false` | yes | Set Display environment variable to allow GUI Applications to run |
| `capture_input` | boolean | `false` | yes | Keep arrows, Tab, Esc and Enter in the terminal |
| `gamepad_ab_keys` | boolean | `false` | yes | Send Enter with A and Esc with B while input is captured |
| `persistent_sessions` | boolean | `false` | yes | Keep terminals running after the page or plugin closes |
| `external_api` | boolean | `false` | yes | Use terminals from other plugins, scripts and the `decky-terminal` command |

### Internal
Not shown in Settings.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `__version__` | number | `1` | no | Config format version (internal) |

## Documentation
* [CHANGELOG.md](./CHANGELOG.md): what changed in each release
* [docs/TESTING.md](./docs/TESTING.md): automated tests and the on-device test checklist
* [docs/SCREENSHOTS.md](./docs/SCREENSHOTS.md): screenshots of every page (side panel, settings, terminal layouts)
* [docs/API.md](./docs/API.md): the `decky-terminal` command and the experimental terminal API

## Build Instructions
See [BUILD.md](./BUILD.md) for detailed build instructions.


## Credits
* [xterm.js](https://github.com/xtermjs/xterm.js) (MIT License)
* **Alex4386**: Maintainer
* **Gadgetoid**: Refactored Python backend
* **jadaml**: Helped and Troubleshooted Decky V3 Migration

## License
Distributed under BSD-3-Clause License  
(`./src/common/xterm_css.tsx` is exempt from BSD-3-Clause License and distributed under MIT License)

