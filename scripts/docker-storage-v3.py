#!/usr/bin/env python3
"""Optional read-only Docker storage metadata; never prunes or changes services."""
import datetime as dt
import grp
import json
import os
import pathlib
import re
import subprocess
import tempfile

OUT = pathlib.Path('/Data/deployment/infrastructure/netdata/dashboard/assets/monitor-data/docker-storage-v3.json')

def run(*args, timeout=45):
    return subprocess.run(args, check=True, capture_output=True, text=True, timeout=timeout).stdout.strip()

def collect():
    data = {'schema_version': 1, 'generated_at': dt.datetime.now(dt.timezone.utc).isoformat(), 'collection_ok': False, 'rows': []}
    try:
        raw = run('/usr/bin/docker', 'system', 'df', '--format', '{{json .}}')
        for line in raw.splitlines():
            row = json.loads(line)
            total = row.get('TotalCount', row.get('Total'))
            if total is None or not str(total).isdigit():
                raise ValueError('Missing Docker TotalCount')
            data['rows'].append({**{k: str(row.get(k, '')) for k in ('Type','Active','Size','Reclaimable')}, 'Total': str(total)})
        if not data['rows']:
            raise ValueError('Empty storage data')
        data['collection_ok'] = True
    except (subprocess.SubprocessError, OSError, ValueError):
        data['error'] = 'Docker storage collector failed; inspect local service logs.'
    for key, prop in [('cleanup_timer','NextElapseUSecRealtime'),('cleanup_last','LastTriggerUSec')]:
        try:
            data[key] = run('/usr/bin/systemctl','show','hnt-docker-cleanup.timer','--property='+prop,'--value',timeout=5)
        except (subprocess.SubprocessError,OSError):
            data[key] = None
    try:
        cleanup = pathlib.Path('/Data/deployment/infrastructure/docker/scripts/docker-cleanup.sh').read_text()
        policy = {}
        for key in ('KEEP_RELEASES', 'CACHE_MAX', 'CACHE_RESERVED'):
            match = re.search(r'^' + key + r'=[\"\']?([0-9]+(?:[A-Za-z]+)?)[\"\']?\s*$', cleanup, re.M)
            if match:
                policy[key] = match.group(1)
        data['policy'] = policy
    except OSError:
        pass
    return data

def write(data):
    if not OUT.parent.is_dir() or OUT.parent.is_symlink():
        raise RuntimeError('Expected existing monitor-data directory')
    fd, tmp = tempfile.mkstemp(prefix='.docker-storage-v3-', dir=OUT.parent)
    try:
        with os.fdopen(fd,'w') as f:
            json.dump(data,f,ensure_ascii=False)
            f.write('\n')
            f.flush()
            os.fsync(f.fileno())
            os.fchown(f.fileno(),0,grp.getgrnam('www-data').gr_gid)
            os.fchmod(f.fileno(),0o640)
        os.replace(tmp,OUT)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)

if __name__=='__main__':
    if os.geteuid()!=0:
        raise SystemExit('Run via an approved root-owned deployment or service.')
    data=collect()
    write(data)
    if not data['collection_ok']:
        raise SystemExit('Docker storage collector failed')
