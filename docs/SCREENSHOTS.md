# Screenshots

These are taken by the UI tests with a mock of Steam's UI, so fonts and focus look different on a device.
To update them, see [TESTING.md](./TESTING.md#ui-tests).

## Side panel

![Side panel](../tests/ui/__screenshots__/panel.spec.ts/panel.png)
Quick access panel: the loader's title bar with our settings cog, Add Terminal, an exited terminal and an external one.

## Settings

![Settings page](../tests/ui/__screenshots__/settings.spec.ts/settings.png)
Settings page, full length: every section and row with its control.

![Reset to defaults dialog](../tests/ui/__screenshots__/settings.spec.ts/settings-reset-modal.png)
"Reset to defaults" confirmation dialog.

![Extra Keys page](../tests/ui/__screenshots__/settings.spec.ts/settings-extra-keys.png)
Extra Keys page: the toggle, the profile and its keys.

![Add Key picker](../tests/ui/__screenshots__/settings.spec.ts/settings-extra-keys-picker.png)
"Add Key" keyboard with Shift, Ctrl and Alt, the special keys (sticky Ctrl and Alt, Fn for F1-F12) and Custom Key.

![Custom Key](../tests/ui/__screenshots__/settings.spec.ts/settings-extra-keys-custom.png)
"Custom Key": the keys it sends and its label.

![Acknowledgement page](../tests/ui/__screenshots__/settings.spec.ts/settings-acknowledgement.png)
Acknowledgement page.

## Terminal

![Terminal, default](../tests/ui/__screenshots__/terminal.spec.ts/terminal-default.png)
Default terminal page: colored `ls`, Korean and emoji, a box-drawing TUI.

![Extra keys below](../tests/ui/__screenshots__/terminal.spec.ts/terminal-keys-bottom.png)
Extra keys as a single row below the terminal.

![Menu](../tests/ui/__screenshots__/terminal.spec.ts/terminal-menu.png)
The menu drawer open over the left of the terminal: the terminal's status, PID and size, the terminals, Add Terminal and Settings.

![Nano and Tab keys](../tests/ui/__screenshots__/terminal.spec.ts/terminal-keys-nano-tab.png)
The Migrated profile of a config from before profiles, with Tab/Shift+Tab and the nano ^O/^X keys.

![Fullscreen](../tests/ui/__screenshots__/terminal.spec.ts/terminal-fullscreen.png)
Fullscreen: no header or extra keys, only the menu and "Exit fullscreen" buttons.

![Shell exited](../tests/ui/__screenshots__/terminal.spec.ts/terminal-exited.png)
Shell exited: the exit code next to the title, input blocked.

![Terminal not found](../tests/ui/__screenshots__/terminal.spec.ts/terminal-not-found.png)
A terminal id that no longer exists.
