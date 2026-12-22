# Screenshots

Every UI test baseline, so you can see how the pages look without a Deck.
They come from the browser harness (`ui-harness/`, see
[TESTING.md](./TESTING.md#ui-tests)): the real pages from `src/` in Chromium
at the Steam Deck's 1280x800, with Steam's UI approximated by mocks (fonts,
focus rings and the on-screen keyboard differ from Game Mode).

- Regenerate after an intended UI change: `pnpm test:ui:update`, then look at
  the changed PNGs before committing them.
- Real Steam captures from a device: `node scripts/steam-screenshot.mjs`
  (see [TESTING.md](./TESTING.md#ui-tests), "Real Steam screenshots").

`tests/frontend/docs.test.ts` fails if a baseline is missing here or a link
below points to a missing file.

## Side panel

![Side panel](../tests/ui/__screenshots__/panel.spec.ts/panel.png)
Quick access panel: the loader's title bar with our settings cog, Add Terminal, an exited terminal and an external one.

## Settings

![Settings page](../tests/ui/__screenshots__/settings.spec.ts/settings.png)
Settings page, full length: every section and row with its control.

![Reset to defaults dialog](../tests/ui/__screenshots__/settings.spec.ts/settings-reset-modal.png)
"Reset to defaults" confirmation dialog.

![Extra Keys page](../tests/ui/__screenshots__/settings.spec.ts/settings-extra-keys.png)
Extra Keys page with two custom keys and their decoded sequences.

## Terminal

![Terminal, default](../tests/ui/__screenshots__/terminal.spec.ts/terminal-default.png)
Default terminal page: colored `ls`, Korean and emoji, a box-drawing TUI.

![Extra keys below](../tests/ui/__screenshots__/terminal.spec.ts/terminal-keys-bottom.png)
Extra keys as a single row below the terminal.

![Extra keys left](../tests/ui/__screenshots__/terminal.spec.ts/terminal-keys-left.png)
Extra keys in a column left of the terminal.

![Extra keys right](../tests/ui/__screenshots__/terminal.spec.ts/terminal-keys-right.png)
Extra keys in a column right of the terminal.

![Extra keys right grid](../tests/ui/__screenshots__/terminal.spec.ts/terminal-keys-right-grid.png)
Extra keys as a 2-wide grid column on the right.

![Extra keys grid](../tests/ui/__screenshots__/terminal.spec.ts/terminal-keys-grid.png)
Extra keys as a grid below the terminal, inverted-T arrows.

![Extra keys grid, handheld](../tests/ui/__screenshots__/terminal.spec.ts/terminal-keys-grid-handheld.png)
Grid below the terminal with Handheld mode reserving room for the on-screen keyboard.

![Nano and Tab keys](../tests/ui/__screenshots__/terminal.spec.ts/terminal-keys-nano-tab.png)
Extra keys with Tab/Shift+Tab and the nano ^O/^X keys.

![Fullscreen](../tests/ui/__screenshots__/terminal.spec.ts/terminal-fullscreen.png)
Fullscreen: no header or extra keys, only the "Exit fullscreen" button.

![Capture Terminal Input](../tests/ui/__screenshots__/terminal.spec.ts/terminal-capture-input.png)
Experimental Capture Terminal Input: the status button in the header.

![Shell exited](../tests/ui/__screenshots__/terminal.spec.ts/terminal-exited.png)
Shell exited: the exit code next to the title, input blocked.

![Terminal not found](../tests/ui/__screenshots__/terminal.spec.ts/terminal-not-found.png)
A terminal id that no longer exists.
