#!/usr/bin/python3

import json
import os
import re
import subprocess
import tempfile
from datetime import datetime, timezone
from pathlib import Path

OUTPUT = Path(
    "/Data/deployment/infrastructure/netdata/"
    "dashboard/assets/monitor-data"
)

DOCKER = "/usr/bin/docker"

ENV = {
    "PATH": "/usr/bin:/bin",
    "LC_ALL": "C",
    "HOME": "/nonexistent",
}

def docker(*args):
    return subprocess.check_output(
        [DOCKER, "--host", "unix:///var/run/docker.sock", *args],
        text=True,
        timeout=20,
        env=ENV,
    )

def timestamp():
    return datetime.now(timezone.utc).isoformat()

def publish(data):
    fd, temporary = tempfile.mkstemp(
        prefix=".docker-", dir=OUTPUT
    )
    try:
        with os.fdopen(fd, "w") as f:
            json.dump(data, f, ensure_ascii=False)
            f.write("\n")
            f.flush()
            os.fsync(f.fileno())

        os.chmod(temporary, 0o640)
        os.chown(temporary, 0, OUTPUT.stat().st_gid)
        os.replace(temporary, OUTPUT / "docker.json")
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)

try:
    ids = docker("ps", "-aq", "--no-trunc").split()

    records = []

    if ids:
        template = (
            "{{json .Id}} "
            "{{json .Name}} "
            "{{json .State}} "
            "{{json .RestartCount}}"
        )

        result = docker(
            "inspect",
            "--type", "container",
            "--format", template,
            *ids
        )

        decoder = json.JSONDecoder()

        for line in result.splitlines():
            fields = []
            rest = line.strip()

            while rest:
                value, end = decoder.raw_decode(rest)
                fields.append(value)
                rest = rest[end:].lstrip()

            cid, name, state, restarts = fields

            if not re.fullmatch(r"[a-f0-9]{64}", cid):
                raise ValueError("Invalid container ID")

            name = name.lstrip("/")

            if not re.fullmatch(
                r"[a-zA-Z0-9][a-zA-Z0-9_.-]*", name
            ):
                raise ValueError("Invalid container name")

            records.append({
                "id": cid,
                "short_id": cid[:12],
                "name": name,
                "running": bool(state["Running"]),
                "status": state["Status"],
                "health": state.get(
                    "Health", {}
                ).get("Status", "none"),
                "restart_count": int(restarts),
                "oom_killed": bool(state["OOMKilled"]),
            })

        if {r["id"] for r in records} != set(ids):
            raise ValueError("Incomplete container inventory")

    records.sort(key=lambda r: r["name"])

    data = {
        "schema_version": 1,
        "generated_at": timestamp(),
        "collection_ok": True,
        "total": len(records),
        "running": sum(r["running"] for r in records),
        "containers": records,
    }

    publish(data)

    print(
        "COLLECT_OK",
        "total=" + str(data["total"]),
        "running=" + str(data["running"]),
    )

except Exception:
    publish({
        "schema_version": 1,
        "generated_at": timestamp(),
        "collection_ok": False,
        "containers": [],
    })
    print("COLLECT_ERROR")
    raise SystemExit(1)
