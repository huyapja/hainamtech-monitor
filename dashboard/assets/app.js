"use strict";

const $ = id => document.getElementById(id);
const API = "/monitor-api/";
const fmt = (n,d=1) => Number.isFinite(n)
    ? n.toLocaleString("vi-VN",{
        maximumFractionDigits:d
      }) : "—";

const apps = [
    ["HaiNamTech_Web","HNT-web",
     "hainamtech.vn"],
    ["NextGRP_Website","nextGRP-web",
     "nextgrp.vn"],
    ["NextGRP_WWW","nextGRP-web (WWW)",
     "www.nextgrp.vn"],
    ["NextGRP_UAT","nextGRP-uat",
     "develop.nextgrp.vn"],
    ["Nextourism_Website","HNT-nextourism",
     "preview.hainamtech.vn"],
    ["NextWireless_IoT","HNT-nextwireless-dashboard",
     "nextwireless-iot.hainamtech.vn"],
    ["App_Creator","HNT-app-creator",
     "app-creator.hainamtech.vn"],
    ["Sign_VGCA","HNT-sign-vcga",
     "sign-vcga.hainamtech.vn"],
    ["MinhQuang_QLVB","HNT-minhquang-qlvb",
     "minhquang-qlvb.hainamtech.vn"],
    ["Jenkins_CICD","Jenkins CI/CD",
     "jenkins.hainamtech.vn"],
    ["NextMeet","HNT-next-meet",
     "meet.hainamtech.vn"],
    ["NextMeet_SFU","HNT-next-meet-sfu",
     "meet.hainamtech.vn"],
    ["Monitor_HTTPS","HNT-monitor",
     "monitor.hainamtech.vn"]
];

const ports = [
    ["NextAI","NextAI",8000],
    ["OCR_Service","OCR Service",8001],
    ["Nextgrp_API","Nextgrp API",8002],
    ["OpenWebUI","OpenWebUI",3000],
    ["Qdrant","Qdrant",6333],
    ["Redis","Redis AI Stack",6379],
    ["Portainer","Portainer",9443]
];

const dbs = [
    ["nginx_Nginx_HaiNamTech","Nginx"],
    ["mysql_MariaDB_NextIoT","MariaDB Next-IoT"],
    ["redis_Redis_AI_Stack","Redis AI Stack"],
    ["redis_Redis_NextIoT_Cache","Redis IoT Cache"],
    ["redis_Redis_NextIoT_Queue","Redis IoT Queue"]
];

const containers = [
    "next-meet-backend-1",
    "next-meet-db-1",
    "next-meet-frontend-1",
    "next-meet-redis-cache-1",
    "next-meet-redis-queue-1",
    "next-meet-scheduler-1",
    "next-meet-sfu-1",
    "next-meet-websocket-1",
    "next-meet-worker-1",
    "next-iot-bench-1",
    "next-iot-db-1",
    "next-iot-redis-cache-1",
    "next-iot-redis-queue-1",
    "pipelines","openwebui","redis",
    "qdrant","nextgrp-api","ocr-service","portainer"
];

let charts = {};
let catalogTime = 0;
let busy = false;

async function api(path) {
    const r = await fetch(API+path,{
        cache:"no-store",
        signal:AbortSignal.timeout(12000)
    });
    if(!r.ok) throw Error("HTTP "+r.status);
    return r.json();
}

async function point(id) {
    if(!id || !charts[id]) return null;

    try {
        const interval = charts[id].update_every || 2;
        const after = Math.max(10, interval*3);

        const q = new URLSearchParams({
            chart:id,
            after:String(-after),
            points:"1",
            group:"last",
            format:"json"
        });

        const r = await api("data?"+q);
        const row = r.data && r.data[0];

        if(!row) return null;

        if(Math.abs(Date.now()/1000-row[0]) >
           after*2+20) return null;

        return Object.fromEntries(
            r.labels.slice(1).map((k,i)=>[
                k,typeof row[i+1]==="number"
                    ? row[i+1] : null
            ])
        );
    } catch {
        return null;
    }
}

function findChart(context,match=()=>true) {
    return Object.keys(charts).find(k=>
        charts[k].context===context &&
        match(k,charts[k]));
}

function fresh(c) {
    if(!c || !c.last_entry) return false;
    return Date.now()/1000-c.last_entry <
        Math.max(60,(c.update_every||2)*4);
}

function latestValue(obj) {
    return obj ? Object.values(obj)
        .find(Number.isFinite) : undefined;
}

function sum(obj) {
    const nums = Object.values(obj||{})
        .filter(Number.isFinite);
    return nums.length ?
        nums.reduce((a,b)=>a+b,0) : NaN;
}

function clear(id) {
    $(id).replaceChildren();
}

function node(tag,text,cls) {
    const el=document.createElement(tag);
    el.textContent=text;
    if(cls)el.className=cls;
    return el;
}

function status(text,cls) {
    return node("span",text,"status "+cls);
}

function row(target,columns) {
    const tr=document.createElement("tr");

    for(const content of columns){
        const td=document.createElement("td");
        td.append(content instanceof Node
            ? content : document.createTextNode(content));
        tr.append(td);
    }
    $(target).append(tr);
}

function item(target,name,detail,state,cls) {
    const el=node("div","","item");
    const left=node("div",name);
    left.append(node("small",detail));
    el.append(left,status(state,cls));
    $(target).append(el);
}

function metric(id,value,detail,percent) {
    $(id).textContent=value;
    $(id+"-detail").textContent=detail;
    $(id+"-bar").style.width=
        Math.min(100,Math.max(0,percent||0))+"%";
}

function stateFrom(data,good) {
    if(!data)return ["Chưa có dữ liệu","unknown"];
    const entries=Object.entries(data)
        .filter(([,v])=>Number.isFinite(v));

    if(entries.some(([k,v])=>
        good.includes(k.toLowerCase()) && v>0))
        return ["Hoạt động","ok"];

    if(entries.some(([,v])=>v>0))
        return ["Lỗi kiểm tra","bad"];

    return ["Chưa xác định","unknown"];
}

async function systemMetrics() {
    const diskId=findChart("disk.space",
        (k,c)=>c.family==="/Data" ||
        k==="disk_space._Data" ||
        k==="disk_space.Data");

    const gpuId=Object.keys(charts).find(k=>
        /nvidia_smi.*gpu_utilization/.test(k));

    const [cpu,ram,disk,gpu]=await Promise.all([
        point("system.cpu"),
        point("system.ram"),
        point(diskId),
        point(gpuId)
    ]);

    const cpuUsed=sum(cpu ? Object.fromEntries(
        Object.entries(cpu).filter(
            ([k])=>k!=="idle")) : null);

    metric("cpu",
        Number.isFinite(cpuUsed)
            ? fmt(cpuUsed)+"%" : "—",
        "Mức sử dụng CPU toàn hệ thống",
        cpuUsed);

    const ramTotal=sum(ram);
    const ramUsed=ram?.used;
    const ramPercent=ramUsed/ramTotal*100;

    metric("ram",
        Number.isFinite(ramPercent)
            ? fmt(ramPercent)+"%" : "—",
        Number.isFinite(ramUsed)
            ? fmt(ramUsed/1024)+" / "+
              fmt(ramTotal/1024)+" GiB"
            : "Chưa có dữ liệu",
        ramPercent);

    const diskTotal=sum(disk);
    const diskUsed=disk?.used;
    const diskPercent=diskUsed/diskTotal*100;

    metric("disk",
        Number.isFinite(diskPercent)
            ? fmt(diskPercent)+"%" : "—",
        Number.isFinite(diskUsed)
            ? fmt(diskUsed)+" / "+
              fmt(diskTotal)+" "+
              (charts[diskId]?.units||"")
            : "Chưa có dữ liệu",
        diskPercent);

    const gpuUsed=latestValue(gpu);

    metric("gpu",
        Number.isFinite(gpuUsed)
            ? fmt(gpuUsed)+"%" : "—",
        Number.isFinite(gpuUsed)
            ? "GPU utilization"
            : "Chưa thu thập được GPU",
        gpuUsed);
}

async function appMetrics() {
    let online=0,offline=0;

    const rows=await Promise.all(
        apps.map(async ([key,name,domain])=>{
            const prefix="httpcheck_"+key;

            const [s,t]=await Promise.all([
                point(prefix+".request_status"),
                point(prefix+".response_time")
            ]);

            const [label,cls]=stateFrom(s,[
                "success","successful"
            ]);

            if(cls==="ok")online++;
            if(cls==="bad")offline++;

            const link=node("a",name);
            link.href="https://"+domain;
            link.target="_blank";
            link.rel="noopener";

            const title=node("div","");
            title.append(link,node("small",domain));

            const latency=latestValue(t);
            const unit=charts[
                prefix+".response_time"
            ]?.units||"";

            return [
                title,status(label,cls),
                Number.isFinite(latency)
                    ? fmt(latency)+" "+unit : "—"
            ];
        })
    );

    clear("app-rows");
    rows.forEach(r=>row("app-rows",r));

    $("online").textContent=online+" / "+apps.length;
    $("offline").textContent=offline;
}

async function portMetrics() {
    const result=await Promise.all(
        ports.map(async ([key,name,port])=>{
            const data=await point(
                "portcheck_"+key+
                ".port_"+port+"_status");

            const [label,cls]=stateFrom(data,[
                "success","successful",
                "reachable","open"
            ]);

            return [
                "port-rows",name,
                "TCP "+port,label,cls
            ];
        })
    );

    clear("port-rows");
    result.forEach(x=>item(...x));
}

function databaseMetrics() {
    clear("db-rows");

    for(const [prefix,name] of dbs){
        const list=Object.keys(charts)
            .filter(k=>k.startsWith(prefix+"."));

        const active=list.filter(
            k=>fresh(charts[k]));

        item("db-rows",name,
            active.length+" biểu đồ cập nhật",
            active.length
                ? "Có metrics" : "Chưa có metrics",
            active.length ? "ok" : "warn");
    }
}


async function dockerMetrics() {
    const target = "docker-rows";

    function unavailable(message) {
        clear(target);
        $("docker-count").textContent = "—";

        row(target, [
            "Docker Monitoring",
            status(message, "unknown"),
            "—", "—", "—", "—"
        ]);
    }

    try {
        const response = await fetch(
            "/assets/monitor-data/docker.json",
            {
                cache: "no-store",
                credentials: "same-origin",
                signal: AbortSignal.timeout(10000)
            }
        );

        if (!response.ok)
            throw Error("Metadata HTTP " + response.status);

        const metadata = await response.json();

        if (metadata.schema_version !== 1 ||
            metadata.collection_ok !== true ||
            !Array.isArray(metadata.containers))
            throw Error("Invalid metadata");

        const age = Date.now() -
            Date.parse(metadata.generated_at);

        if (!Number.isFinite(age) ||
            age > 180000 ||
            age < -30000) {
            unavailable("Metadata quá hạn");
            return;
        }

        const records = metadata.containers;

        if (records.some(c =>
            typeof c.name !== "string" ||
            !/^[a-f0-9]{64}$/.test(c.id) ||
            c.short_id !== c.id.slice(0, 12) ||
            typeof c.running !== "boolean"
        )) {
            throw Error("Invalid container record");
        }

        const names = new Set(records.map(c => c.name));
        const ids = new Set(records.map(c => c.short_id));

        if (names.size !== records.length ||
            ids.size !== records.length)
            throw Error("Duplicate container metadata");

        // Refresh the catalog on the next cycle
        // when a deployment creates new container IDs.
        if (records.some(c =>
            c.running &&
            !charts["cgroup_" + c.short_id + ".cpu"]
        )) {
            catalogTime = 0;
        }

        function chartFor(c, context) {
            const prefix = "cgroup_" + c.short_id + ".";

            const matches = Object.keys(charts)
                .filter(k =>
                    k.startsWith(prefix) &&
                    charts[k].context === context
                );

            return matches.length === 1
                ? matches[0] : undefined;
        }

        function metricValue(data, chartId) {
            const value = sum(data);

            const units = charts[chartId]?.units || "";

            if (!Number.isFinite(value)) return "—";

            if (/^(percentage|percent|%)$/i.test(units))
                return fmt(value, 2) + "%";

            return fmt(value, 2) +
                (units ? " " + units : "");
        }

        const rows = await Promise.all(
            records.map(async c => {
                let label = "Chưa xác định";
                let cls = "unknown";

                const guardian = c.is_guardian === true;

                if (guardian) {
                    if (c.protection_ok === true &&
                        c.status === "created" &&
                        !c.running &&
                        !c.oom_killed) {
                        label = "Đang bảo vệ";
                        cls = "ok";
                    } else {
                        label = "Lỗi bảo vệ image";
                        cls = "bad";
                    }
                } else if (c.oom_killed === true) {
                    label = "OOM Killed";
                    cls = "bad";
                } else if (c.status === "restarting") {
                    label = "Đang khởi động lại";
                    cls = "warn";
                } else if (!c.running) {
                    label = "Đã dừng";
                    cls = "bad";
                } else if (c.status === "paused") {
                    label = "Tạm dừng";
                    cls = "warn";
                } else if (c.health === "unhealthy") {
                    label = "Unhealthy";
                    cls = "bad";
                } else if (c.health === "starting") {
                    label = "Starting";
                    cls = "warn";
                } else if (c.health === "healthy") {
                    label = "Healthy";
                    cls = "ok";
                } else {
                    label = "Running";
                    cls = "ok";
                }

                const title = node("div", c.name);
                title.append(node("small",
                    guardian
                        ? "Image Protection · " + c.short_id
                        : c.short_id
                ));

                const cpuId = c.running
                    ? chartFor(c, "cgroup.cpu")
                    : undefined;

                const memId = c.running
                    ? chartFor(c, "cgroup.mem_usage")
                    : undefined;

                const [cpu, mem] = await Promise.all([
                    point(cpuId),
                    point(memId)
                ]);

                const cpuText = metricValue(cpu, cpuId);
                const memText = metricValue(mem, memId);

                const hasMetrics =
                    cpuText !== "—" && memText !== "—";

                return [
                    title,
                    status(label, cls),
                    cpuText,
                    memText,
                    Number.isInteger(c.restart_count)
                        ? String(c.restart_count) : "—",
                    status(
                        guardian
                            ? "Không yêu cầu metrics"
                            : !c.running ? "Không chạy" :
                              hasMetrics ? "Có metrics" :
                              "Thiếu metrics",
                        guardian ? "unknown" :
                        !c.running ? "unknown" :
                        hasMetrics ? "ok" : "warn"
                    )
                ];
            })
        );

        clear(target);

        rows.forEach(r => row(target, r));

        // Expected containers that have disappeared
        // must not silently vanish from the dashboard.
        for (const name of containers) {
            if (!names.has(name)) {
                row(target, [
                    name,
                    status("Không tồn tại", "bad"),
                    "—", "—", "—", "—"
                ]);
            }
        }

        const applicationRecords = records.filter(
            c => c.is_guardian !== true
        );

        const running = applicationRecords.filter(
            c => c.running
        ).length;

        const total = applicationRecords.length +
            containers.filter(n => !names.has(n)).length;



        $("docker-count").textContent =
            running + " / " + total;

    } catch (error) {
        unavailable("Không đọc được metadata");
        console.warn("Docker monitoring:", error);
    }
}

async function sslMetrics() {
    const ids=Object.keys(charts).filter(k=>
        k.startsWith("x509check_") &&
        k.includes("time_until_expiration"));

    const result=await Promise.all(
        ids.map(async id=>{
            const val=latestValue(await point(id));
            const units=charts[id]?.units||"";
            let days=NaN;

            if(/seconds|^s$/i.test(units))
                days=val/86400;
            else if(/days/i.test(units))days=val;

            const name=id.split(".")[0]
                .replace(/^x509check_/,"")
                .replaceAll("_"," ");

            return [
                "ssl-rows",name,
                Number.isFinite(days)
                    ? fmt(days,0)+" ngày còn lại"
                    : Number.isFinite(val)
                        ? fmt(val)+" "+units
                        : "Chưa có dữ liệu",
                Number.isFinite(days)
                    ? days>30 ? "Hợp lệ"
                        : days>0 ? "Sắp hết hạn"
                        : "Hết hạn"
                    : "Chưa xác định",
                Number.isFinite(days)
                    ? days>30 ? "ok"
                        : days>0 ? "warn":"bad"
                    : "unknown"
            ];
        })
    );

    clear("ssl-rows");

    if(!result.length){
        item("ssl-rows","Chứng chỉ SSL",
            "Chưa tìm thấy collector",
            "Chưa có dữ liệu","unknown");
    }else result.forEach(x=>item(...x));
}

async function alerts() {
    clear("alert-rows");

    try {
        const data=await api("alarms?active");

        if(!data.alarms)throw Error("No alarm data");

        const active=Object.values(data.alarms)
            .filter(a=>[
                "WARNING","CRITICAL"
            ].includes(a.status));

        $("alert-count").textContent=active.length;

        if(!active.length){
            item("alert-rows",
                "Không có cảnh báo đang kích hoạt",
                "Theo Netdata Health",
                "Bình thường","ok");
        }

        active.forEach(a=>item(
            "alert-rows",
            String(a.name||a.chart||"Cảnh báo")
                .replaceAll("_"," "),
            a.info||a.chart||"",
            a.status==="CRITICAL"
                ? "Nghiêm trọng":"Cảnh báo",
            a.status==="CRITICAL"?"bad":"warn"
        ));
    }catch{
        $("alert-count").textContent="—";
        item("alert-rows","Cảnh báo",
            "API không trả về dữ liệu",
            "Chưa xác định","unknown");
    }
}

async function refresh() {
    if(busy || document.hidden)return;

    busy=true;

    try{
        if(Date.now()-catalogTime>300000 ||
           !Object.keys(charts).length){
            const catalog=await api("charts");
            if(!catalog.charts)
                throw Error("Không có danh sách metrics");

            charts=catalog.charts;
            catalogTime=Date.now();
        }

        await Promise.all([
            systemMetrics(),
            appMetrics(),
            portMetrics(),
            dockerMetrics(),
            sslMetrics(),
            alerts()
        ]);

        databaseMetrics();

        $("error").hidden=true;
        $("connection").textContent="Đã kết nối";
        $("connection-dot").className="dot ok";
        $("updated").textContent="Cập nhật: "+
            new Date().toLocaleTimeString("vi-VN");
    }catch(e){
        $("error").hidden=false;
        $("error").textContent=
            "Không cập nhật được dữ liệu. "+
            "Các số liệu trước đó có thể đã cũ.";
        $("docker-count").textContent="—";
        clear("docker-rows");
        row("docker-rows", [
            "Docker Monitoring",
            status("Dữ liệu chưa cập nhật", "unknown"),
            "—", "—", "—", "—"
        ]);
        $("connection").textContent="Lỗi kết nối";
        $("connection-dot").className="dot bad";
    }finally{
        busy=false;
    }
}

$("refresh").addEventListener("click",()=>{
    catalogTime=0;
    refresh();
});

$("theme").addEventListener("click",()=>{
    const next=document.documentElement
        .dataset.theme==="light"?"dark":"light";

    document.documentElement.dataset.theme=next;
    localStorage.setItem("hnt-monitor-theme",next);
});

document.documentElement.dataset.theme=
    localStorage.getItem("hnt-monitor-theme")||"dark";

document.addEventListener("visibilitychange",()=>{
    if(!document.hidden)refresh();
});

refresh();
setInterval(refresh,60000);
