#!/usr/bin/python3

import json
import os
import re
import subprocess
import tempfile
import time

from datetime import datetime, timezone
from pathlib import Path

OUTPUT = Path(
    "/Data/deployment/infrastructure/netdata/"
    "dashboard/assets/monitor-data"
)

MONITOR = "hnt-security-monitor.service"
TIMER = "hnt-security-monitor.timer"

ENV = {
    "PATH": "/usr/bin:/bin",
    "LC_ALL": "C",
    "HOME": "/nonexistent",
}

def command(*args):
    return subprocess.check_output(
        args, text=True, timeout=20, env=ENV
    )

def timestamp():
    return datetime.now(timezone.utc).isoformat()

def publish(data):
    fd, tmp = tempfile.mkstemp(
        prefix=".security-", dir=OUTPUT
    )

    try:
        with os.fdopen(fd, "w") as f:
            json.dump(data, f, ensure_ascii=False)
            f.write("\n")
            f.flush()
            os.fsync(f.fileno())

        os.chmod(tmp, 0o640)

        os.replace(tmp, OUTPUT / "security.json")

    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)

def collect():
    data = {
        "schema_version": 1,
        "generated_at": timestamp(),
        "collection_ok": True,
        "scan_status": "UNKNOWN",
        "scan_finished_at": None,
        "alerts": None,
        "errors": None,
        "ssl_days": None,
        "checks": {},
    }

    properties = dict(
        line.split("=", 1)
        for line in command(
            "/usr/bin/systemctl", "show", MONITOR,
            "-p", "ActiveState",
            "-p", "Result",
            "-p", "ExecMainStatus",
            "-p", "InvocationID",
        ).splitlines()
        if "=" in line
    )

    timer = command(
        "/usr/bin/systemctl", "show", TIMER,
        "-p", "ActiveState", "--value"
    ).strip()

    data["timer_active"] = timer == "active"

    if not data["timer_active"]:
        data["scan_status"] = "MONITOR_STOPPED"
        return data

    if properties.get("ActiveState") in (
        "active", "activating"
    ):
        data["scan_status"] = "SCANNING"
        return data

    if (
        properties.get("Result") != "success"
        or properties.get("ExecMainStatus") != "0"
    ):
        data["scan_status"] = "SCAN_ERROR"
        return data

    invocation = properties.get("InvocationID", "")

    if (
        not re.fullmatch(r"[a-f0-9]{32}", invocation)
        or invocation == "0" * 32
    ):
        return data

    output = command(
        "/usr/bin/journalctl",
        "-u", MONITOR,
        "_SYSTEMD_INVOCATION_ID=" + invocation,
        "--since=-1h",
        "--no-pager",
        "-o", "json",
    )

    entries = [
        json.loads(line)
        for line in output.splitlines()
        if line.strip()
    ]

    messages = [
        entry.get("MESSAGE", "")
        for entry in entries
        if isinstance(entry.get("MESSAGE"), str)
    ]

    finished = [
        entry for entry in entries
        if isinstance(entry.get("MESSAGE"), str)
        and entry["MESSAGE"].startswith(
            "[INFO] Security scan finished:"
        )
    ]

    if len(finished) != 1:
        return data

    scan_ts = int(
        finished[0]["__REALTIME_TIMESTAMP"]
    ) / 1_000_000

    data["scan_finished_at"] = (
        datetime.fromtimestamp(
            scan_ts, timezone.utc
        ).isoformat()
    )

    age = time.time() - scan_ts

    if age > 1200 or age < -30:
        data["scan_status"] = "STALE"
        return data

    alerts = sum(
        m.startswith("[ALERT] ") for m in messages
    )

    errors = sum(
        m.startswith("[ERROR] ") for m in messages
    )

    summary = [
        m for m in messages
        if m.startswith("[SUMMARY] ")
        or m.startswith("[INFO] SCAN_OK ")
    ]

    if len(summary) != 1:
        data["scan_status"] = "SCAN_ERROR"
        return data

    data["alerts"] = alerts
    data["errors"] = errors

    if errors:
        data["scan_status"] = "SCAN_ERROR"
    elif alerts:
        data["scan_status"] = "SCAN_ALERT"
    elif summary[0].startswith("[INFO] SCAN_OK "):
        data["scan_status"] = "SCAN_OK"
    else:
        data["scan_status"] = "SCAN_ERROR"

    def count_checks(pattern, expected):
        matched = set()

        for message in messages:
            match = re.fullmatch(pattern, message)
            if match:
                matched.add(match.group(1))

        return {
            "passed": len(matched & expected),
            "expected": len(expected),
        }

    data["checks"] = {
        "cron": count_checks(
            r"\[INFO\] Cron (?:READ_OK|NO_CRONTAB): user=(.+)",
            {"root", "admin1", "dev", "iot", "jenkins", "netdata"},
        ),
        "firewall": count_checks(
            r"\[INFO\] Firewall integrity OK: (.+)",
            {
                "hainamtech_forwarding",
                "hainamtech_isolation",
                "hainamtech_projects",
                "hainamtech_guard_v2",
            },
        ),
        "ssh_keys": count_checks(
            r"\[INFO\] SSH key (?:integrity|absence) OK: (.+)",
            {
                "/root/.ssh/authorized_keys",
                "/home/admin1/.ssh/authorized_keys",
                "/home/iot/.ssh/authorized_keys",
                "/home/dev/.ssh/authorized_keys",
            },
        ),
        "groups": count_checks(
            r"\[INFO\] Privileged group OK: (.+)",
            {"sudo", "docker"},
        ),
        "services": count_checks(
            r"\[INFO\] Service active: (.+)",
            {
                "docker", "nginx", "ssh", "jenkins",
                "nextai", "netdata", "auditd", "fail2ban",
                "hainamtech-docker-forwarding",
                "hainamtech-network-isolation",
                "hainamtech-project-isolation",
                "hainamtech-network-guard-v2",
            },
        ),
    }

    # Read only the public certificate, never its private key.
    cert = command(
        "/usr/bin/openssl", "x509",
        "-in", "/etc/ssl/hainamtech.vn/matbao/fullchain.pem",
        "-noout", "-enddate",
    ).strip()

    expires = datetime.strptime(
        cert.removeprefix("notAfter="),
        "%b %d %H:%M:%S %Y GMT",
    ).replace(tzinfo=timezone.utc)

    data["ssl_days"] = int(
        (expires.timestamp() - time.time()) // 86400
    )

    return data

try:
    data = collect()
    publish(data)
    print("EXPORT_OK status=" + data["scan_status"])

except Exception as exc:
    print("EXPORT_ERROR type=" + type(exc).__name__, flush=True)
    publish({
        "schema_version": 1,
        "generated_at": timestamp(),
        "collection_ok": False,
        "scan_status": "EXPORT_ERROR",
    })

    print("EXPORT_ERROR")
    raise SystemExit(1)
