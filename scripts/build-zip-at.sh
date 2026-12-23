#!/bin/bash
# Build the plugin zip of another commit: scripts/build-zip-at.sh <commit> <out.zip>
set -euo pipefail
cd "$(dirname "$0")/.."
commit="$1"; out="$(realpath -m "$2")"
tree="$(mktemp -d)"
trap 'git worktree remove --force "$tree" 2>/dev/null || rm -rf "$tree"' EXIT
git worktree add --quiet --detach "$tree" "$commit"
# this version of the script: older commits have none
mkdir -p "$tree/scripts"
cp scripts/build-zip.sh "$tree/scripts/"
cd "$tree"
pnpm install --frozen-lockfile
./scripts/build-zip.sh
cp out/decky-terminal.zip "$out"
