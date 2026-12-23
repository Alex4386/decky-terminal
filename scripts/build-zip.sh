#!/bin/bash
# Build an installable Decky zip without Docker or the Decky CLI.
# The backend is pure Python, so the plugin files are packed as they are.
set -euo pipefail
cd "$(dirname "$0")/.."

pnpm build
mkdir -p out
rm -f out/decky-terminal.zip
python3 -I - <<'PY'
import os, zipfile

ROOT = "Decky Terminal"  # Decky's installer looks for <folder>/plugin.json
FILES = ["dist/index.js", "main.py", "plugin.json", "package.json", "LICENSE", "README.md"]
for base, dirs, files in os.walk("py_modules"):
    dirs[:] = sorted(d for d in dirs if d != "__pycache__")
    FILES += [os.path.join(base, f) for f in sorted(files) if not f.endswith(".pyc")]

with zipfile.ZipFile("out/decky-terminal.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for f in FILES:
        z.write(f, f"{ROOT}/{f}")

names = zipfile.ZipFile("out/decky-terminal.zip").namelist()
for required in ("plugin.json", "main.py", "dist/index.js", "py_modules/decky_terminal/__init__.py"):
    assert f"{ROOT}/{required}" in names, f"missing {required}"
assert not any("__pycache__" in n for n in names), "__pycache__ in zip"
PY
echo "built out/decky-terminal.zip"
