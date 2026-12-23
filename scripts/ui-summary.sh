#!/bin/bash
# Markdown for the CI job summary: which screenshots differ after scripts/ui-tests.sh
set -euo pipefail
cd "$(dirname "$0")/.."

echo '### UI screenshots'
changed=""
if [ -d test-results ]; then
  changed="$(find test-results -name '*-actual.png' | sed 's|.*/||; s|-actual\.png$||' | sort -u)"
else
  echo 'The tests did not run.'
fi
if [ -n "$changed" ]; then
  echo 'Different from the baseline:'
  echo
  while read -r name; do echo "- \`$name\`"; done <<< "$changed"
  echo
  echo 'If the change is intended, run `pnpm test:ui:docker:update` and commit the images.'
elif [ -d test-results ]; then
  echo 'No screenshot differs from its baseline.'
fi
if [ -n "${ARTIFACT:-}" ]; then
  echo
  echo "[Report with the expected, actual and diff images]($ARTIFACT)"
fi
