# Monitor v3.1 RC1 — restricted Docker maintenance

This patch targets v3.0 RC2 with the SSL cards and native Security updates already applied. It leaves Netdata, existing metadata exporters, the official Docker cleanup script and its Jenkins/systemd hooks unchanged.

## Development

Apply the patch on a clean branch, run `python3 tests/test_monitor_management.py`, then `cd frontend && npm ci && npm run build`. Commit the patch files, review and push normally. The existing package lock is unchanged; no new npm or Python packages are required. The backend uses Python's standard library.

## Initial installation on server-hainamtech

Run as admin1 from the repository, after pulling the reviewed source. The existing production publish script remains the frontend deployment entrypoint.

```sh
git pull --ff-only origin main
bash tools/build-monitor-v3.sh
```

Create a separate cleanup administrator credential. Do not reuse the read-only monitoring password. Use a strong unique password; the command prompts interactively. If `htpasswd` is missing, install `apache2-utils` through APT. Never commit the resulting authentication file.

```sh
sudo test -e /etc/nginx/.htpasswd-monitor-admin || \
  sudo install -o root -g www-data -m 640 /dev/null /etc/nginx/.htpasswd-monitor-admin
sudo htpasswd -B /etc/nginx/.htpasswd-monitor-admin cleanupadmin
sudo bash tools/install-monitor-management.sh
bash tools/publish-monitor-v3.sh
```

Installer checks host, mount, fixed cleanup path and ownership, validates sudoers and Nginx, creates the dedicated service account, installs the Unix socket API and storage timer, and reloads Nginx. It does not run cleanup or restart Netdata/Docker. The installer is intentionally restricted to initial installation (or a stopped API); do not stop/reinstall the API while a job is running. On Nginx failure it restores the previous Nginx config. Other installed files/services may remain and should be reviewed before retrying. The backup path is printed on success or Nginx rollback.

## Verify

```sh
sudo systemctl status hnt-monitor-api.service hnt-docker-storage.timer --no-pager
sudo python3 -m json.tool /Data/deployment/infrastructure/netdata/dashboard/assets/monitor-data/docker-storage-v3.json
curl --noproxy '*' --resolve monitor.hainamtech.vn:443:127.0.0.1 \
  -sS -o /dev/null -w 'HTTP=%{http_code}\n' \
  https://monitor.hainamtech.vn/monitor-admin/status
```

The unauthenticated request must be 401. The same request with `curl -u cleanupadmin` prompts for the separate password and should return JSON (200). Open `https://monitor.hainamtech.vn/#/docker`, authenticate in the management panel, and run **Kiểm tra (dry run)** first. Confirm the job completes or is explicitly reported as skipped/unconfirmed. Only choose **Dọn dẹp ngay** when intending to execute the existing cleanup policy.

## Security boundaries

- Separate Nginx Basic Auth realm and password file; the original monitoring authentication is unchanged. Use HTTPS only. Prefer further restricting `/monitor-admin/` to the management VPN if suitable.
- Nginx overwrites the authenticated identity header. The backend trusts the local Nginx worker group on the private Unix socket; other processes with that group or root access are part of the trusted host boundary.
- The API is unprivileged and receives only the two fixed actions (`--check`, `--apply`). Sudoers is exact-path/argument allowlisted. No Docker group or socket access for the API itself, no command input, and no cross-origin POSTs. The existing cleanup script's locks/policy remain authoritative, including skip behavior during active builds.
- Admin credentials are held in frontend component memory only, not localStorage. The browser may still manage HTTP Basic credentials independently. Logout clears component state. Do not enable CORS on these endpoints.
- No cleanup task is executed during installation. The first real dry run and apply are explicit operator actions.
- Jobs run in the API process, survive browser navigation, and are not replayed after API restart. Avoid restarting the service during cleanup. Interrupted jobs are reported as interrupted. A zero exit code without the completion marker is not treated as success.

## Data and limitations

The Docker Storage collector runs every five minutes. It fixes Docker's `TotalCount` mapping and publishes only selected policy values if found in the current script. The refresh button reads the latest snapshot; it does not trigger collection. Storage data can lag after a cleanup. `Reclaimable` is Docker's estimate, not a promise under the configured retention policy.

The API retains the most recent 30 dashboard-triggered jobs, including user, result, timestamp and bounded final log. State lives at `/var/lib/hnt-monitor-api/history.json`; the service journal records requests and outcomes. This is not a tamper-proof audit system or complete history of Jenkins and scheduled tasks. The latter continue to use their existing logs. Job status is polled; logs appear after completion rather than streaming.

If you need to disable management, first ensure no dashboard job is running. Remove the `include /etc/nginx/snippets/hnt-monitor-admin.conf;` line from the monitor HTTPS vhost, validate `sudo nginx -t` and reload Nginx. Then disable the API service and remove its sudoers entry using an authorized admin. Do not remove the shared `docker-cleanup.sh` or its timer. The frontend can still read storage metadata with the API disabled. Keep existing rollback release directories outside the web root.
