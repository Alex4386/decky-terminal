# Configuration
You can change these on the plugin's Settings page. They are stored in `~/homebrew/settings/Decky Terminal/config.json`.

## Shell

| Key | Type | Default | Experimental | Description |
|---|---|---|---|---|
| `default_shell` | string | `""` | no | Change the default shell of the terminal |
| `login_shell` | boolean | `true` | no | Start the shell as a login shell |
| `clean_environment` | boolean | `true` | no | Start the shell with your user's environment |

## Appearance

| Key | Type | Default | Experimental | Description |
|---|---|---|---|---|
| `font_family` | string | `""` | no | Change the font of the terminal |
| `font_size` | number \| null | `null` | no | Change the font size of the terminal (6 to 48) |
| `scrollback` | number | `5000` | no | Change the number of lines kept in the scrollback |
| `unicode11_widths` | boolean | `true` | no | Use Unicode 11 widths for emoji and wide symbols |

## Input

| Key | Type | Default | Experimental | Description |
|---|---|---|---|---|
| `use_dpad` | boolean | `false` | no | Use DPads as arrow key in terminal |
| `disable_virtual_keyboard` | boolean | `false` | no | Don't open the virtual keyboard |
| `capture_physical_keys` | boolean | `true` | no | Send arrows, Esc and F-keys of a physical keyboard to the terminal |
| `shift_enter_sends_meta_enter` | boolean | `false` | no | Send Meta+Enter to the terminal on Shift+Enter |
| `alternate_paste_handler` | boolean | `true` | no | Paste with Ctrl+V and the Paste button on the virtual keyboard. When off, Ctrl+V sends ^V |
| `custom_wheel_handling` | boolean | `true` | no | Send the mouse wheel to terminal applications |
| `handheld_mode` | boolean | `false` | no | Keep the area of the virtual keyboard free |
| `refocus_after_osk` | boolean | `true` | no | Focus the terminal again when the virtual keyboard closes |

## Extra Keys

| Key | Type | Default | Experimental | Description |
|---|---|---|---|---|
| `extra_keys` | boolean | `false` | no | Add a row for arrow keys, Ctrl+C,D,Z, modifiers and custom keys |
| `extra_keys_profiles` | list | `[]` | no | Key profiles, edited on the Extra Keys page |
| `extra_keys_profile` | number | `0` | no | Index of the profile shown in the extra keys row |

Extra keys set up before 0.6.0 are kept in a profile named **Migrated**.

## Behavior

| Key | Type | Default | Experimental | Description |
|---|---|---|---|---|
| `open_terminal_on_create` | boolean | `true` | no | Open a terminal right after adding it |
| `bell_notifications` | boolean | `true` | no | Show a notification when a terminal in the background rings the bell |

## Experimental

| Key | Type | Default | Experimental | Description |
|---|---|---|---|---|
| `use_display` | boolean | `false` | yes | Set Display environment variable to allow GUI Applications to run |
| `capture_input` | boolean | `false` | yes | Keep arrows, Tab, Esc and Enter in the terminal |
| `gamepad_ab_keys` | boolean | `false` | yes | Send Enter with A and Esc with B while input is captured |
| `persistent_sessions` | boolean | `false` | yes | Keep terminals running after the page or plugin closes |
| `external_api` | boolean | `false` | yes | Use terminals from other plugins, scripts and the `decky-terminal` command |
