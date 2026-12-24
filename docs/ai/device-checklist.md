# Device checklist

This note may be out of date. The source comes first: read it before acting on anything here.

Run it on a Steam Deck in Game Mode. Copy the sections a change touches into the pull request.

## Terminals

- [ ] Adding a terminal opens it. With `open_terminal_on_create` off, it only appears in the list.
- [ ] Going back and opening a terminal again shows the earlier output once.
- [ ] Removing a terminal also ends what was running in it.
- [ ] `exit` shows "Shell exited (0)", leaves fullscreen and stops taking input.
- [ ] Fullscreen refits the terminal both ways. Compare with `tput cols; tput lines`.
- [ ] Docking to an external display refits the terminal.
- [ ] After sleep and resume, the terminal keeps working.
- [ ] Reloading the plugin leaves no shells behind.

## On-screen keyboard

- [ ] The keyboard button and tapping the terminal open it.
- [ ] Typing, Enter, Backspace and Paste work (#20).
- [ ] With `alternate_paste_handler` off, Ctrl+V sends `^V`. Check with `cat -v`.
- [ ] The terminal gets the focus back when it closes (`refocus_after_osk`).
- [ ] With `handheld_mode`, it doesn't cover the prompt.
- [ ] With `disable_virtual_keyboard`, it doesn't open.

## Shell

- [ ] `default_shell`: the chosen shell starts in new terminals.
- [ ] `login_shell`: the profile files are loaded.
- [ ] `clean_environment`: `env` has no variables from Decky's service.
- [ ] `use_display`: `$DISPLAY` is set and a GUI app starts.

## Appearance

- [ ] `font_family`: the list has the monospace fonts of the device, and a font with spaces works (#9).
- [ ] `font_size`: the terminal refits, and the size stops at 6 and 48.
- [ ] `scrollback`: with 100, `seq 1000` keeps about 100 lines.
- [ ] `unicode11_widths`: emoji in a prompt don't shift the cursor.

## Extra keys

- [ ] A new install has one profile, Default.
- [ ] An upgrade from 0.5.x with extra keys on also has Migrated, selected, with the same keys as before.
- [ ] Keys can be added, edited, moved and removed.
- [ ] Profiles can be added, renamed, duplicated, deleted and switched.
- [ ] Ctrl and Alt apply to the next key and release, also inside vim and tmux (#11).
- [ ] Fn unfolds F1 to F12.
- [ ] A custom key with Esc `:` `w` `q` Enter saves and quits vim.
- [ ] A long row scrolls sideways.

## Menu

- [ ] ☰ opens and closes it on the first press (#13).
- [ ] The terminal doesn't resize when it opens.
- [ ] B or tapping the terminal closes it, and the terminal gets the focus back.
- [ ] Switching, Add Terminal and Settings work.

## Physical keyboard and mouse

- [ ] `capture_physical_keys`: arrows, Esc and F-keys go to the terminal. Steam's shortcuts still work.
- [ ] `shift_enter_sends_meta_enter`: Shift+Enter makes a new line in apps that support it.
- [ ] `use_dpad`: one arrow for each press.
- [ ] `custom_wheel_handling`: the wheel scrolls the history, `less`, and apps with mouse support such as htop.
- [ ] Touch scrolling and selecting text work.

## Bell

- [ ] `sleep 5; printf '\a'`, then switch to a game: a notification appears, and clicking it opens the terminal.
- [ ] No notification for the terminal in front.
- [ ] Repeated bells give at most one notification every 3 seconds.

## Captured input

- [ ] `capture_input`: arrows, Tab and Esc go to the terminal while a header button has the focus, once for each press.
- [ ] Ctrl+Shift+F10 releases it. Tapping the terminal captures it again.
- [ ] With the Quick Access Menu open, the controller moves the menu, not the terminal.
- [ ] `gamepad_ab_keys`: A sends Enter and B sends Esc. Holding B releases the input.

## Persistent sessions

- [ ] `persistent_sessions`: with `top` running, going back or reloading the plugin keeps it running.
- [ ] Removing the terminal ends its tmux session.
- [ ] Without tmux, terminals start normally.
- [ ] Uninstalling the plugin stops its tmux server. Updating doesn't.

## Terminal API

- [ ] `external_api`: the socket and `~/.local/bin/decky-terminal` appear when it is turned on, and go away when it is turned off.
- [ ] It also works when the user isn't uid 1000.
- [ ] Over SSH, `decky-terminal spawn vim` fits the window, and Ctrl+A D leaves a clean shell.
- [ ] A terminal open on both sides takes input from both.
- [ ] `decky-terminal share htop` appears in the side panel and works.
