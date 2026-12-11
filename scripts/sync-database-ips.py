#!/usr/bin/python3

import json
import subprocess
import os
import grp
import re
import tempfile
import ipaddress
from pathlib import Path

BASE = Path("/etc/netdata/go.d")

targets = {
    "mysql": {
        "MariaDB_NextIoT": (
            "next-iot-db-1",
            "next-iot-net"
        )
    },
    "postgres": {
        "PostgreSQL_Inspector": (
            "inspector-postgres-prod",
            "hnt-inspector-net"
        )
    },
    "redis": {
        "Redis_NextIoT_Cache": (
            "next-iot-redis-cache-1",
            "next-iot-net"
        ),
        "Redis_NextIoT_Queue": (
            "next-iot-redis-queue-1",
            "next-iot-net"
        )
    }
}


def get_ip(container, network):
    result = subprocess.check_output(
        ["/usr/bin/docker", "inspect", container],
        stderr=subprocess.DEVNULL,
        timeout=10
    )

    obj = json.loads(result)[0]

    if not obj["State"]["Running"]:
        raise RuntimeError("Container not running")

    ip = obj["NetworkSettings"]["Networks"][
        network
    ]["IPAddress"]

    return str(ipaddress.IPv4Address(ip))


def save(path, config):
    fd, tmp = tempfile.mkstemp(dir=path.parent)

    try:
        with os.fdopen(fd, "w") as f:
            json.dump(config, f, indent=2)
            f.write("\n")

        os.chown(
            tmp, 0,
            grp.getgrnam("netdata").gr_gid
        )

        os.chmod(tmp, 0o640)
        os.replace(tmp, path)

    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


for module, mapping in targets.items():
    path = BASE / (module + ".conf")

    if not path.exists():
        print("[SKIP]", module)
        continue

    try:
        config = json.loads(path.read_text())
        changed = False

        for job in config.get("jobs", []):
            name = job.get("name")

            if name not in mapping:
                continue

            container, network = mapping[name]

            try:
                ip = get_ip(container, network)
            except Exception:
                print("[PENDING]", name)
                continue

            field = (
                "address" if module == "redis"
                else "dsn"
            )

            old = job[field]

            if module == "mysql":
                pattern = r"(@tcp\()[0-9.]+(:3306\))"
            elif module == "postgres":
                pattern = r"(@)[0-9.]+(:5432)"
            else:
                pattern = r"(redis://)[0-9.]+(:6379)"

            new, count = re.subn(
                pattern,
                lambda m:
                    m.group(1) + ip + m.group(2),
                old
            )

            if count != 1:
                print("[WARNING] Unsupported address:", name)
                continue

            if new != old:
                job[field] = new
                changed = True
                print("[UPDATED]", name, ip)
            else:
                print("[OK]", name, ip)

        if changed:
            save(path, config)

    except Exception:
        print("[WARNING] Cannot sync", module)

