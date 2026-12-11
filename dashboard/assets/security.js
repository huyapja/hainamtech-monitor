"use strict";

(() => {
    const $ = id => document.getElementById(id);

    const states = {
        SCAN_OK: ["Không phát hiện dấu hiệu", "ok"],
        SCAN_ALERT: ["Có cảnh báo", "bad"],
        SCAN_ERROR: ["Lỗi kiểm tra", "bad"],
        EXPORT_ERROR: ["Lỗi thu thập", "bad"],
        STALE: ["Dữ liệu quá hạn", "warn"],
        SCANNING: ["Đang kiểm tra", "unknown"],
        MONITOR_STOPPED: ["Monitor đã dừng", "bad"],
        UNKNOWN: ["Chưa xác định", "unknown"]
    };

    const checks = [
        ["cron", "Cron persistence", 6],
        ["firewall", "Firewall integrity", 4],
        ["ssh_keys", "SSH authorized keys", 4],
        ["groups", "Nhóm tài khoản đặc quyền", 2],
        ["services", "Dịch vụ quan trọng", 12]
    ];

    let busy = false;

    function element(tag, text, cls) {
        const el = document.createElement(tag);
        el.textContent = text;
        if (cls) el.className = cls;
        return el;
    }

    function metric(id, value, cls = "") {
        $(id).textContent = value;
        $(id).className = cls;
    }

    function item(name, detail, label, cls) {
        const row = element("div", "", "item");
        const left = element("div", name);

        left.append(element("small", detail));

        row.append(
            left,
            element("span", label, "status " + cls)
        );

        $("security-rows").append(row);
    }

    function reset(state, detail) {
        metric("security-state", state, "warn");
        metric("security-alerts", "—");
        metric("security-errors", "—");
        metric("security-ssl", "—");

        $("security-updated").textContent = detail;
        $("security-rows").replaceChildren();
    }

    async function refreshSecurity() {
        if (busy || document.hidden) return;

        busy = true;

        try {
            const response = await fetch(
                "/assets/monitor-data/security.json",
                {
                    credentials: "same-origin",
                    cache: "no-store",
                    signal: AbortSignal.timeout(10000)
                }
            );

            if (!response.ok)
                throw Error("HTTP " + response.status);

            const data = await response.json();

            if (data.schema_version !== 1)
                throw Error("Invalid schema");

            const age = Date.now() -
                Date.parse(data.generated_at);

            if (!Number.isFinite(age) ||
                age > 180000 ||
                age < -30000) {

                reset("STALE", "Exporter chưa cập nhật");
                return;
            }

            if (data.collection_ok !== true) {
                reset("EXPORT_ERROR", "Lỗi exporter");
                return;
            }

            let state = data.scan_status;

            if (!Object.hasOwn(states, state))
                state = "UNKNOWN";

            if (data.timer_active !== true)
                state = "MONITOR_STOPPED";

            const scanAge = Date.now() -
                Date.parse(data.scan_finished_at);

            const fresh = Number.isFinite(scanAge) &&
                scanAge <= 1200000 &&
                scanAge >= -30000;

            if (["SCAN_OK", "SCAN_ALERT"].includes(state)
                && !fresh) {
                state = "STALE";
            }

            // Do not display SCAN_OK if the expected
            // check results are missing or incomplete.
            if (state === "SCAN_OK") {
                const complete = checks.every(
                    ([key, label, expected]) => {
                        const c = data.checks?.[key];
                        return c &&
                            c.expected === expected &&
                            c.passed === expected;
                    }
                );

                if (!complete ||
                    data.alerts !== 0 ||
                    data.errors !== 0) {
                    state = "SCAN_ERROR";
                }
            }

            const [description, cls] = states[state];

            const valid = fresh && [
                "SCAN_OK", "SCAN_ALERT", "SCAN_ERROR"
            ].includes(state);

            metric("security-state", state, cls);

            metric(
                "security-alerts",
                valid && Number.isInteger(data.alerts)
                    ? data.alerts : "—",
                valid && data.alerts > 0 ? "bad" : ""
            );

            metric(
                "security-errors",
                valid && Number.isInteger(data.errors)
                    ? data.errors : "—",
                valid && data.errors > 0 ? "bad" : ""
            );

            metric(
                "security-ssl",
                Number.isInteger(data.ssl_days)
                    ? data.ssl_days + " ngày" : "—",
                Number.isInteger(data.ssl_days)
                    ? data.ssl_days <= 7 ? "bad"
                        : data.ssl_days <= 30 ? "warn" : "ok"
                    : "unknown"
            );

            const finished = Date.parse(
                data.scan_finished_at
            );

            $("security-updated").textContent =
                Number.isFinite(finished)
                    ? "Lần quét cuối: " +
                      new Date(finished)
                        .toLocaleString("vi-VN")
                    : "Chưa có lần quét hợp lệ";

            $("security-rows").replaceChildren();

            item(
                "Security Monitor V2.1",
                "Chu kỳ kiểm tra 15 phút",
                description, cls
            );

            item(
                "Security Monitor Timer",
                "Lịch kiểm tra tự động",
                data.timer_active === true
                    ? "Hoạt động" : "Đã dừng",
                data.timer_active === true
                    ? "ok" : "bad"
            );

            for (const [key, label, expected] of checks) {
                const c = data.checks?.[key];

                if (!valid || !c ||
                    c.expected !== expected ||
                    !Number.isInteger(c.passed) ||
                    c.passed < 0 ||
                    c.passed > expected) {

                    item(
                        label,
                        "Chưa có kết quả hợp lệ",
                        "Chưa xác định",
                        "unknown"
                    );

                    continue;
                }

                const pass = c.passed === expected;

                item(
                    label,
                    c.passed + "/" + expected +
                        " kiểm tra đạt",
                    pass ? "Đạt" : "Cần kiểm tra",
                    pass ? "ok" : "warn"
                );
            }

        } catch {
            reset(
                "UNKNOWN",
                "Không đọc được dữ liệu bảo mật"
            );
        } finally {
            busy = false;
        }
    }

    $("refresh").addEventListener(
        "click", refreshSecurity
    );

    document.addEventListener(
        "visibilitychange", refreshSecurity
    );

    refreshSecurity();

    setInterval(refreshSecurity, 60000);
})();
