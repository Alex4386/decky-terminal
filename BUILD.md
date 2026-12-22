# Build Directions

## Prerequisites
* Latest LTS version of NodeJS
* pnpm
* Python 3 (for packing the zip; Decky Loader runs the backend with Python 3.14)

The backend is pure Python, so no Docker or Decky CLI is needed.

## How to Build
1. Resolve pnpm dependencies with `pnpm i`
2. Run `pnpm build-zip` (`scripts/build-zip.sh`)
3. Your bundle is now available at `./out/decky-terminal.zip`. Install it on the Deck from Decky's developer settings ("Install Plugin from ZIP File"). Enjoy!

Every CI run also uploads this zip as an artifact; see [docs/TESTING.md](./docs/TESTING.md).

## Releases
Bump `version` in `package.json`, commit, and push a tag `v<version>` (for example `v1.0.0`, or `v1.0.0-rc.1` for a release candidate). `.github/workflows/release.yml` checks the tag matches `package.json`, runs the tests, and publishes a GitHub release with the zip. Versions with a `-` suffix are published as prereleases.

The old Decky CLI scripts are still in `.vscode/` (`setup.sh`, `build.sh`, `deploy.sh`).
