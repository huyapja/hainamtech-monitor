#!/usr/bin/env bash
# Run as admin1 AFTER building, not as root. Does not replace production index.html.
set -Eeuo pipefail
[[ "$(id -u)" != 0 ]] || { echo 'Run as admin1.' >&2; exit 1; }
[[ "$(hostname -s)" = server-hainamtech ]] || { echo 'Unexpected host.' >&2; exit 1; }
cd "$(dirname "${BASH_SOURCE[0]}")/.."
D=/Data/deployment/infrastructure/netdata/dashboard
B="$PWD/frontend/dist"
[[ -s "$B/index.html" && -d "$B/assets/v3" ]]
[[ -z "$(find "$B" -type l -print -quit)" ]]
sudo test -f "$D/index.html"
sudo install -d -o root -g root -m 0755 "$D/assets/v3" "$D/assets/legacy" "$D/assets/v3-preview"
# Keep all earlier content-hashed bundles for rollback; copy only V3 build files.
while IFS= read -r -d '' f; do
    name=${f##*/}
    [[ "$name" =~ ^[A-Za-z0-9._-]+$ ]]
    sudo install -o root -g root -m 0644 "$f" "$D/assets/v3/$name"
done < <(find "$B/assets/v3" -maxdepth 1 -type f -print0)
# Save current v2 entrypoint once; its original /assets/*.js and CSS remain in place.
if ! sudo test -e "$D/assets/legacy/index.html"; then
    sudo install -o root -g root -m 0644 "$D/index.html" "$D/assets/legacy/index.html"
fi
sudo install -o root -g root -m 0644 "$B/index.html" "$D/assets/v3-preview/index.html.new"
sudo mv -T "$D/assets/v3-preview/index.html.new" "$D/assets/v3-preview/index.html"
echo 'PREVIEW=https://monitor.hainamtech.vn/assets/v3-preview/index.html#/overview'
echo 'PRODUCTION_INDEX_CHANGED=NO'
