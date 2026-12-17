#!/usr/bin/env bash
# Run as admin1 after a successful build. No service restart.
set -Eeuo pipefail
[[ $(id -u) != 0 && $(hostname -s) = server-hainamtech ]]
cd "$(dirname "${BASH_SOURCE[0]}")/.."
B="$PWD/frontend/dist"
[[ -s "$B/index.html" && -d "$B/assets/v3" ]]
[[ -z "$(find "$B" -type l -print -quit)" ]]
sudo bash -s -- "$B" <<'ROOT'
set -Eeuo pipefail
B=$1
D=/Data/deployment/infrastructure/netdata/dashboard
R=/Data/deployment/infrastructure/releases/monitoring
exec 9>/run/lock/hnt-monitor-publish.lock
flock -n 9
mountpoint -q /Data
[[ -f "$D/index.html" && -d "$D/assets/monitor-data" ]]
# Validate all entrypoint local asset references before publishing.
python3 - "$B" <<'PY'
import sys
from pathlib import Path
from html.parser import HTMLParser
base=Path(sys.argv[1]); refs=[]
class Parser(HTMLParser):
    def handle_starttag(self, tag, attrs):
        a=dict(attrs)
        if tag=='script' and a.get('src'): refs.append(a['src'])
        if tag=='link' and a.get('rel') in ('stylesheet','modulepreload'): refs.append(a.get('href',''))
Parser().feed((base/'index.html').read_text())
assert refs and all(r.startswith('/assets/v3/') and '/' not in r[len('/assets/v3/'):] and (base/r.lstrip('/')).is_file() for r in refs), refs
PY
BACKUP=$(mktemp -d "$R/pre-native-v3.XXXXXXXX")
chmod 700 "$BACKUP"
install -d -m 700 "$BACKUP/old-assets"
cp -a "$D/index.html" "$BACKUP/index.html"
install -d -o root -g root -m 755 "$D/assets/v3"
while IFS= read -r -d '' f; do
    name=${f##*/}; [[ "$name" =~ ^[A-Za-z0-9._-]+$ ]]
    install -o root -g root -m 644 "$f" "$D/assets/v3/$name"
    runuser -u www-data -- test -r "$D/assets/v3/$name"
done < <(find "$B/assets/v3" -maxdepth 1 -type f -print0)
legacy=(legacy v3-preview analytics.css analytics.js app.js explorer.css explorer.js metrics-catalog.js security.js style.css)
rollback(){ local rc=$?; trap - ERR; for n in "${legacy[@]}"; do if [[ -e "$BACKUP/old-assets/$n" ]]; then mv -T "$BACKUP/old-assets/$n" "$D/assets/$n"; fi; done; install -m 644 "$BACKUP/index.html" "$D/index.html.new"; mv -T "$D/index.html.new" "$D/index.html"; exit "$rc"; }
trap rollback ERR
install -o root -g root -m 644 "$B/index.html" "$D/index.html.new"
mv -T "$D/index.html.new" "$D/index.html"
for n in "${legacy[@]}"; do if [[ -e "$D/assets/$n" ]]; then mv -T "$D/assets/$n" "$BACKUP/old-assets/$n"; fi; done
runuser -u www-data -- test -r "$D/index.html"
runuser -u www-data -- test -r "$D/assets/monitor-data/security.json"
curl -fsS --max-time 15 http://127.0.0.1:19999/api/v1/charts -o /dev/null
cmp "$B/index.html" "$D/index.html"
trap - ERR
echo "MONITOR_V3_NATIVE=YES"
echo "LEGACY_REMOVED_FROM_WEBROOT=YES"
echo "ROLLBACK=$BACKUP"
ROOT
