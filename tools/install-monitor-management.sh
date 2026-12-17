#!/usr/bin/env bash
# Explicit initial installation by an authorized admin. Never runs cleanup.
set -Eeuo pipefail
[[ $(id -u) == 0 && $(hostname -s) == server-hainamtech ]]
mountpoint -q /Data
SRC=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)
D=/Data/deployment/infrastructure/netdata
C=/Data/deployment/infrastructure/docker/scripts/docker-cleanup.sh
VHOST=/etc/nginx/sites-available/monitor.hainamtech.vn.conf
INC=/etc/nginx/snippets/hnt-monitor-admin.conf
AUTH=/etc/nginx/.htpasswd-monitor-admin
exec 9>/run/lock/hnt-monitor-management-install.lock
flock -n 9
[[ -f "$VHOST" && -f "$AUTH" && -s "$AUTH" && ! -L "$AUTH" ]]
[[ -d "$D/dashboard/assets/monitor-data" ]]
if systemctl is-active --quiet hnt-monitor-api.service; then
    echo 'STOP: API already active. Do not reinstall while a cleanup job may be running.' >&2
    exit 1
fi
# Never grant sudo to a script or ancestor writable by non-root.
python3 - "$C" <<'PY'
import os, stat, sys
from pathlib import Path
p=Path(sys.argv[1]); assert p.resolve()==p, 'Cleanup path must not contain symlinks'
for f in [p,*p.parents]:
    s=f.stat()
    if s.st_uid!=0 or s.st_mode & (stat.S_IWGRP|stat.S_IWOTH):
        raise SystemExit(f'STOP: non-root-writable cleanup path: {f}')
assert p.is_file() and os.access(p,os.X_OK)
PY
bash -n "$C"
if ! id hnt-monitor-api >/dev/null 2>&1; then
    useradd --system --user-group --no-create-home --shell /usr/sbin/nologin hnt-monitor-api
fi
[[ $(id -u hnt-monitor-api) != 0 ]]
if id -nG hnt-monitor-api | grep -Eq '(^| )(sudo|docker|root|adm)( |$)'; then
    echo 'STOP: service account has privileged groups' >&2; exit 1
fi
chown root:www-data "$AUTH"
chmod 640 "$AUTH"
runuser -u www-data -- test -r "$AUTH"
install -d -o root -g root -m 755 "$D/backend"
install -o root -g root -m 644 "$SRC/backend/monitor_admin.py" "$D/backend/monitor_admin.py"
install -o root -g root -m 750 "$SRC/scripts/docker-storage-v3.py" "$D/scripts/docker-storage-v3.py"
visudo -cf "$SRC/config/sudoers/hnt-monitor-api"
install -o root -g root -m 440 "$SRC/config/sudoers/hnt-monitor-api" /etc/sudoers.d/hnt-monitor-api
visudo -c
runuser -u hnt-monitor-api -- sudo -n -l "$C" --check
runuser -u hnt-monitor-api -- sudo -n -l "$C" --apply
for f in hnt-monitor-api.service hnt-docker-storage.service hnt-docker-storage.timer; do
    install -o root -g root -m 644 "$SRC/systemd/$f" "/etc/systemd/system/$f"
done
systemctl daemon-reload
systemctl start hnt-docker-storage.service
systemctl enable --now hnt-docker-storage.timer
systemctl enable --now hnt-monitor-api.service
for i in $(seq 1 20); do
    [[ -S /run/hnt-monitor-api/api.sock ]] && break
    sleep 1
done
runuser -u www-data -- test -w /run/hnt-monitor-api/api.sock
# Verify the private API rejects requests without nginx's authenticated identity.
CODE=$(runuser -u www-data -- curl --unix-socket /run/hnt-monitor-api/api.sock -sS -o /dev/null -w '%{http_code}' http://localhost/monitor-admin/status)
[[ "$CODE" == 403 ]]
# Add only the separate admin location; preserve the existing monitoring config.
BACKUP=$(mktemp -d /Data/deployment/infrastructure/releases/monitoring/pre-management.XXXXXXXX)
chmod 700 "$BACKUP"
cp -a "$VHOST" "$BACKUP/vhost.conf"
if [[ -e "$INC" ]]; then cp -a "$INC" "$BACKUP/snippet.conf"; fi
rollback_nginx(){
    local rc=$?; trap - ERR
    cp -a "$BACKUP/vhost.conf" "$VHOST"
    if [[ -f "$BACKUP/snippet.conf" ]]; then cp -a "$BACKUP/snippet.conf" "$INC"; else rm -f "$INC"; fi
    nginx -t && systemctl reload nginx || true
    echo "NGINX_ROLLED_BACK=$BACKUP" >&2
    exit "$rc"
}
trap rollback_nginx ERR
install -o root -g root -m 644 "$SRC/config/nginx/monitor-admin.inc" "$INC"
python3 - "$VHOST" <<'PY'
from pathlib import Path
import sys
p=Path(sys.argv[1]); s=p.read_text()
anchor='    auth_basic_user_file /etc/nginx/.htpasswd-monitor;'
include='    include /etc/nginx/snippets/hnt-monitor-admin.conf;'
if s.count(include)==0:
    if s.count(anchor)!=1 or '/monitor-admin/' in s:
        raise SystemExit('STOP: unexpected nginx config; review manually')
    p.write_text(s.replace(anchor,anchor+'\n'+include,1))
elif s.count(include)!=1:
    raise SystemExit('STOP: duplicate management include')
PY
nginx -t
systemctl reload nginx
CODE=$(curl --noproxy '*' --resolve monitor.hainamtech.vn:443:127.0.0.1 -sS --max-time 15 -o /dev/null -w '%{http_code}' https://monitor.hainamtech.vn/monitor-admin/status)
[[ "$CODE" == 401 ]]
trap - ERR
printf '%s\n' 'MONITOR_MANAGEMENT_INSTALLED=YES' 'UNAUTHENTICATED_API=401' 'CLEANUP_EXECUTED=NO' "NGINX_BACKUP=$BACKUP"
