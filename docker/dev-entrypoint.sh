#!/bin/sh
set -e

# node_modules lives in the bind-mounted project folder, so re-sync it whenever
# package-lock.json changes (e.g. after a git pull or a dependency bump).
LOCK_HASH="$(sha256sum package-lock.json | cut -d' ' -f1)"
STAMP="node_modules/.dailo-lock-hash"

if [ ! -f "$STAMP" ] || [ "$(cat "$STAMP")" != "$LOCK_HASH" ]; then
  echo "▸ Installing npm dependencies…"
  npm install --no-audit --no-fund
  sha256sum package-lock.json | cut -d' ' -f1 > "$STAMP"
fi

exec "$@"
