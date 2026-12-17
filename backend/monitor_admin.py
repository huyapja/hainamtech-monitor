#!/usr/bin/env python3
"""Restricted Unix-socket API. Nginx authenticates dedicated admin credentials."""
import datetime as dt
import http.server
import json
import os
import pathlib
import re
import socketserver
import subprocess
import tempfile
import threading
import uuid

SOCKET = pathlib.Path('/run/hnt-monitor-api/api.sock')
STATE = pathlib.Path('/var/lib/hnt-monitor-api/history.json')
CLEANUP = '/Data/deployment/infrastructure/docker/scripts/docker-cleanup.sh'
ORIGIN = 'https://monitor.hainamtech.vn'
LOCK = threading.Lock()
HISTORY = []


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def save():
    fd, name = tempfile.mkstemp(dir=STATE.parent, prefix='.history-')
    try:
        with os.fdopen(fd, 'w') as f:
            json.dump(HISTORY, f, ensure_ascii=False)
            f.flush()
            os.fsync(f.fileno())
        os.replace(name, STATE)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def execute(job):
    result = 'unconfirmed'
    output = ''
    rc = None
    try:
        # Fixed argv only. No shell, user input, Docker socket, or arbitrary sudo.
        with tempfile.TemporaryFile() as log:
            rc = subprocess.run(['/usr/bin/sudo', '-n', CLEANUP, job['mode']],
                                stdin=subprocess.DEVNULL, stdout=log,
                                stderr=subprocess.STDOUT, check=False).returncode
            size = log.tell()
            log.seek(max(0, size - 48000))
            output = log.read().decode('utf-8', errors='replace')
            if size > 48000:
                output = '[Earlier output truncated]\n' + output
        if rc != 0:
            result = 'failed'
        elif 'HNT DOCKER CLEANUP COMPLETE' in output:
            result = 'completed'
        elif re.search(r'\b(?:SKIP|SKIPPED|BUSY)\b', output, re.I):
            result = 'skipped'
    except Exception as exc:
        result = 'failed'
        output += '\n' + type(exc).__name__
    with LOCK:
        job.update(status=result, finished_at=now(), exit_code=rc, log=output,
                   reclaimed=[line.strip() for line in output.splitlines()
                              if re.search(r'total reclaimed space:', line, re.I)][-5:])
        save()
    print(f"cleanup job={job['id']} user={job['user']} mode={job['mode']} status={result} rc={rc}", flush=True)


class Handler(http.server.BaseHTTPRequestHandler):
    server_version = 'HNTMonitorAdmin/1'
    def setup(self):
        self.request.settimeout(15)
        super().setup()

    def address_string(self):
        return 'nginx-unix'

    def reply(self, code, obj):
        payload = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Content-Length', str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def user(self):
        # Socket is private to nginx and the service; nginx overwrites this header.
        user = self.headers.get('X-HNT-Admin', '')
        return user if re.fullmatch(r'[A-Za-z0-9_.@-]{1,80}', user) else None

    def do_GET(self):
        if not self.user():
            return self.reply(403, {'error': 'Admin authentication required'})
        if self.path != '/monitor-admin/status':
            return self.reply(404, {'error': 'Unknown endpoint'})
        with LOCK:
            return self.reply(200, {'jobs': HISTORY[:30], 'scope': 'dashboard-only'})

    def do_POST(self):
        user = self.user()
        if not user or self.headers.get('Origin') != ORIGIN or self.headers.get('X-HNT-Action') != '1':
            return self.reply(403, {'error': 'Admin authentication and same-origin request required'})
        if self.headers.get('Content-Length', '0') != '0' or self.headers.get('Transfer-Encoding'):
            return self.reply(400, {'error': 'Request body not accepted'})
        modes = {'/monitor-admin/check': '--check', '/monitor-admin/apply': '--apply'}
        mode = modes.get(self.path)
        if not mode:
            return self.reply(404, {'error': 'Unknown endpoint'})
        with LOCK:
            if any(j['status'] == 'running' for j in HISTORY):
                return self.reply(409, {'error': 'A dashboard cleanup job is already running'})
            job = {'id': uuid.uuid4().hex, 'user': user, 'mode': mode,
                   'status': 'running', 'started_at': now(), 'log': ''}
            HISTORY.insert(0, job)
            del HISTORY[30:]
            save()
            threading.Thread(target=execute, args=(job,), daemon=True).start()
            return self.reply(202, {'id': job['id']})

    def log_message(self, fmt, *args):
        print('http ' + fmt % args, flush=True)


class Server(socketserver.ThreadingMixIn, socketserver.UnixStreamServer):
    daemon_threads = True


def main():
    global HISTORY
    if STATE.exists():
        HISTORY = json.loads(STATE.read_text())[:30]
        for job in HISTORY:
            if job['status'] == 'running':
                job.update(status='interrupted', finished_at=now())
        save()
    SOCKET.unlink(missing_ok=True)
    with Server(str(SOCKET), Handler) as server:
        SOCKET.chmod(0o660)
        server.serve_forever()


if __name__ == '__main__':
    main()
