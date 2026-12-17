#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[[ -f dashboard/index.html && -f dashboard/assets/app.js ]] || { echo 'Copy this package into the existing repository first.' >&2; exit 1; }
[[ "$(id -u)" != 0 ]] || { echo 'Build as a normal user, not root.' >&2; exit 1; }
cd frontend
if [[ ! -f package-lock.json ]]; then
    echo 'No package-lock.json. Run npm install --package-lock-only and review/commit it first.' >&2
    exit 1
fi
npm ci --no-fund
npm run build
[[ -s dist/index.html && -d dist/assets/v3 ]]
echo "V3_BUILD_READY=$PWD/dist"
