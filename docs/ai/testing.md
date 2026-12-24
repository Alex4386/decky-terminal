# Notes on the test setup

This note may be out of date. The source comes first: read it before acting on anything here.

## Unit tests

- Frontend tests run on Node's own test runner. The modules they test can't import `@decky/*` or React.
- Backend tests use the stub in `tests/stubs/decky.py`.
- `tests/test_loader_modules.py` lists the Python modules Decky Loader ships. A new import that isn't there breaks the plugin on a device, even if it works on your machine (#27).
- `tests/test_antipatterns.py` fails if the plugin starts its own WebSocket or HTTP server.
- `tests/frontend/docs.test.ts` checks `docs/CONFIG.md`, `docs/SCREENSHOTS.md` and the device checklist against the source.

## UI harness

`ui-harness/` is a separate build. It renders the pages from `src/` with these mocks:

- `mocks/decky-ui.tsx`: the `@decky/ui` components the plugin uses
- `mocks/decky-api.ts`: a backend in memory

The mock backend throws on an unknown RPC name, so a renamed call fails the tests.

Every test runs twice: with `@decky/ui` 4 (Decky Loader 3) and 5 (Decky Loader 4).

`window.__harness` gives the tests the calls, toasts and navigations that were made. It can also push Decky events and make an RPC fail.

The URL parameters are listed at the top of `ui-harness/entry.tsx`.

## Adding a UI test

1. Open the page with `harnessUrl()` or `openTerminal()` from `tests/ui/fixtures.ts`.
2. Act like a user: click by role, type with the keyboard.
3. Check what the user sees and what reached the backend.
4. Use `expect.poll` for anything debounced or async.
5. Add a new screenshot to `docs/SCREENSHOTS.md`.

If the mock is missing something, extend the mock. Don't change `src/` to suit it.

## Screenshots

- Baselines only match in the pinned container. Commit the ones from `pnpm test:ui:docker:update`, not from `pnpm test:ui:update`.
- In the container, 50 pixels may differ. Outside it, 1% may.

## Real Steam

`scripts/steam-screens.mjs` starts Steam without an account.

- It fails if the backend doesn't start or a screen can't be opened. A changed picture doesn't fail it.
- Both versions run in the same Steam, so a Steam update doesn't show up as a difference.
- A new screen goes in `SCREENS`.
- `--loader v3.2.10` uses another Decky Loader. `--keep` leaves the container running.

It doesn't cover the on-screen keyboard, a physical controller, touch or SteamOS.

`scripts/steam-screenshot.mjs` takes pictures from a real device, over Steam's remote debugger. Anyone on the network can control Steam while the debugger is on, so turn it off afterwards.

## Releases

- `release.yml` runs on a `v*.*.*` tag. The tag has to match the version in `package.json`.
- If a release for the tag exists already, for example a draft, it keeps the notes and adds the zip.
- A version with `-`, such as `v0.6.0-rc.1`, becomes a prerelease.

## Experimental settings

A new or risky setting goes in `EXPERIMENTAL_KEYS` in `src/common/config.ts` and is off by default. It leaves that list once its section in [device-checklist.md](./device-checklist.md) passes on a device.
