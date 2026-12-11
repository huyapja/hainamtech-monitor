# Changelog

## v2.2.0-rc.1 (2026-12-11)

- Add curated Vietnamese analytics pages for CPU/RAM, GPU, storage, networking, processes and databases.
- Separate Raw Metrics Explorer from day-to-day analytics; keep all original groups in its selector.
- Show four chart dimensions by default, with checkbox selection.
- Add historical ranges, current sample timestamps, explicit missing collector states and CPU frequency tiles.
- Preserve app.js, security.js, Python collectors, systemd and Nginx without changes.
- Candidate only: JavaScript syntax and CPU aggregation checks passed; browser smoke test blocked in authoring environment by ERR_BLOCKED_BY_ADMINISTRATOR. Production catalog and browser acceptance remain required.
