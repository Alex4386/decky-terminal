# Testing

## Automated tests

```sh
pnpm install
pnpm typecheck
pnpm build
pnpm test             # frontend and backend
pnpm test:frontend
pnpm test:backend
```

The persistent session tests are skipped without tmux.

## UI tests

These open the plugin's pages in Chromium with a mock of Steam's UI, and compare screenshots.

```sh
pnpm exec playwright install chromium   # once
pnpm test:ui
pnpm test:ui:docker                     # in the container CI uses
pnpm test:ui:docker:update              # update the screenshots
```

After changing the UI, update the screenshots with `pnpm test:ui:docker:update`, check them, and commit them with the change.
[SCREENSHOTS.md](./SCREENSHOTS.md) shows all of them.

To open the mock pages yourself, run `pnpm ui:build && pnpm ui:serve` and go to `http://127.0.0.1:4173/`.

## Steam screenshots

This runs the plugin in real Steam with Decky Loader, in a container.
It needs Docker, about 4 GB of disk and a CPU with AVX2.

```sh
pnpm build-zip
scripts/build-zip-at.sh main base.zip   # the version to compare with
node scripts/steam-screens.mjs --base base.zip --head out/decky-terminal.zip
```

The pictures are saved in `out/steam-screens`. On pull requests, CI posts them as a comment.

## Testing on a Steam Deck

1. Open the CI run of your branch and download the `decky-terminal-<commit>` artifact.
2. Unzip it once to get `decky-terminal.zip`.
3. In Decky's settings, turn on developer mode, then use Developer > Install Plugin from ZIP File.

Things to check, as the mock can't show them:

- Adding, opening and removing terminals from the side panel
- The on-screen keyboard opens, types and pastes
- Moving between the header, the terminal and the extra keys with the D-pad
- Entering and leaving fullscreen
- Sleep and resume with a terminal open

[ai/device-checklist.md](./ai/device-checklist.md) has a longer list for each setting.

## Logs

- Backend: `~/homebrew/logs/Decky Terminal/`
- Frontend: `~/.local/share/Steam/logs/webhelper_js.txt`

Check them for private data before sharing them.
