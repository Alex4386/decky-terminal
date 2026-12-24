# Configuration
Everything is set from the plugin's Settings page and stored in `config.json` in the plugin's Decky settings directory (`~/homebrew/settings/<plugin folder>/config.json`). Experimental settings are off by default.

## Shell
How new terminals start.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `default_shell` | string | `""` | no | Change the default shell of the terminal |
| `login_shell` | boolean | `true` | no | Start the shell as a login shell |
| `clean_environment` | boolean | `true` | no | Start the shell with your user's environment |

## Appearance
Font and screen.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `font_family` | string | `""` | no | Change the font of the terminal, picked from the installed monospace fonts (empty: default) |
| `font_size` | number \| null | `null` | no | Change the font size of the terminal (6 to 48, set next to the font) |
| `scrollback` | number | `5000` | no | Change the number of lines kept in the scrollback |
| `unicode11_widths` | boolean | `true` | no | Use Unicode 11 widths for emoji and wide symbols |

## Input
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

## Extra Keys
On-screen soft keys.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `extra_keys` | boolean | `false` | no | Add a row for arrow keys, Ctrl+C,D,Z, modifiers and custom keys |
| `extra_keys_profiles` | list | `[]` | no | Key profiles (`name`, `keys`), edited on the Extra Keys page; a custom key is `{"label": "wq", "keys": ["esc", ":", "w", "q", "enter"]}`; a new config gets Default (Esc, Tab, Ctrl, Alt and the arrows) |
| `extra_keys_profile` | number | `0` | no | Index of the profile shown in the extra keys row |

A config from before 0.6.0 that has `extra_keys`, `extra_keys_tab`, `extra_keys_nano` or `custom_keys` also gets a **Migrated** profile, selected, with the row those settings showed. This happens once, on the first load after the update.

## Behavior
Panel and notifications.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `open_terminal_on_create` | boolean | `true` | no | Open a terminal right after adding it |
| `bell_notifications` | boolean | `true` | no | Show a notification when a terminal in the background rings the bell |

## Experimental
Off by default.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `use_display` | boolean | `false` | yes | Set Display environment variable to allow GUI Applications to run |
| `capture_input` | boolean | `false` | yes | Keep arrows, Tab, Esc and Enter in the terminal |
| `gamepad_ab_keys` | boolean | `false` | yes | Send Enter with A and Esc with B while input is captured |
| `persistent_sessions` | boolean | `false` | yes | Keep terminals running after the page or plugin closes |
| `external_api` | boolean | `false` | yes | Use terminals from other plugins, scripts and the `decky-terminal` command |

## Internal
Not shown in Settings.

| Key | Type | Default | Experimental | What it does |
|---|---|---|---|---|
| `__version__` | number | `1` | no | Config format version (internal) |
