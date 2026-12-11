# HaiNamTech Monitor

Infrastructure and Security Monitoring Platform.

Production: https://monitor.hainamtech.vn

## Components

- Netdata Infrastructure Monitoring
- Custom HTML/CSS/JavaScript Dashboard
- Docker Metadata Collector
- Security Monitor V2.1
- Security Status Exporter
- Nginx HTTPS and Basic Authentication
- Systemd Services and Timers

## Collection intervals

- Dashboard: 60 seconds
- Docker metadata: 60 seconds
- Security exporter: 60 seconds
- Security monitor: 15 minutes

## Security

- Netdata does not belong to the Docker group.
- Dashboard has no direct Docker socket access.
- Security monitoring is detect-only.
- Runtime data and credentials are excluded.
- SCAN_OK does not prove the host is uncompromised.

## Deployment

This repository is a source snapshot, not an automated installer.

Production files are located in:

    /Data/deployment/infrastructure/netdata

Security monitor:

    /opt/hainamtech-security

Security monitor example requires independently verified
integrity baselines before deployment.

Provision Netdata collector configurations, credentials,
TLS certificates and authentication files separately.

## Version

v2.1.0 - 2026-12-11
