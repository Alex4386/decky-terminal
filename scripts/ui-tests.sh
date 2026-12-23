#!/bin/bash
# Run the UI tests in the container CI uses, so screenshots match pixel for pixel.
# Arguments go to Playwright: scripts/ui-tests.sh --update-snapshots=changed
set -euo pipefail
cd "$(dirname "$0")/.."

rm -rf test-results playwright-report  # never report an earlier run

# the image has to have the browser this Playwright version drives
version="$(node -p 'require("@playwright/test/package.json").version')"
image="decky-terminal-ui-tests:$version"
docker build --quiet --build-arg "PLAYWRIGHT_VERSION=$version" --tag "$image" - < tests/ui/Dockerfile > /dev/null

pnpm run ui:build
# --ipc=host: Chromium runs out of shared memory with Docker's default
exec docker run --rm --init --ipc=host --user "$(id -u):$(id -g)" \
  --volume "$PWD:/work" --workdir /work \
  --env HOME=/tmp --env CI --env UI_TESTS_PINNED=1 \
  "$image" node node_modules/@playwright/test/cli.js test "$@"
