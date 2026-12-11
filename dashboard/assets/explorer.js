"use strict";

(() => {

const API = "/monitor-api/";
const $ = id => document.getElementById(id);

const groups = [
    ["all", "Toàn bộ metrics", /.*/i],
    ["favorites", "Yêu thích", /$^/],
    ["cpu", "CPU chuyên sâu",
        /^(cpu\.|system\.cpu|system\.load|system\.interrupts)/i],
    ["memory", "Bộ nhớ và Swap",
        /^(mem\.|system\.ram|system\.swap|system\.pg|system\.memory)/i],
    ["gpu", "GPU và AI",
        /nvidia_smi|nvidia_gpu|amdgpu|gpu_utilization|gpu_memory/i],
    ["disk", "Lưu trữ và I/O",
        /^(disk\.|disk_space\.|disk_|system\.io|smartctl\.|nvme\.)/i],
    ["network", "Mạng",
        /^(net\.|net_|system\.net|ipv4\.|ipv6\.|tcp\.|udp\.|netfilter\.)/i],
    ["docker", "Docker / Cgroup",
        /^cgroup/i],
    ["mysql", "MariaDB / MySQL",
        /^mysql\./i],
    ["postgres", "PostgreSQL",
        /^postgres\./i],
    ["redis", "Redis",
        /^redis\./i],
    ["nginx", "Nginx",
        /^nginx\./i],
    ["apps", "Tiến trình ứng dụng",
        /^apps?\./i],
    ["systemd", "Systemd Services",
        /^systemd/i],
    ["http", "HTTP Health Check",
        /^httpcheck\./i],
    ["tcp", "TCP Health Check",
        /^portcheck\./i],
    ["ssl", "Chứng chỉ SSL",
        /^x509check\./i],
    ["security", "Bảo mật hệ thống",
        /fail2ban|audit|conntrack|netfilter|synproxy/i]
];

const colors = [
    "#38bdf8", "#34d399", "#fbbf24",
    "#fb7185", "#a78bfa", "#22d3ee",
    "#f97316", "#84cc16", "#e879f9"
];

let catalog = {};
let selected = "";
let group = "all";
let page = 0;
let active = false;
let request = null;
let latest = null;
let shown = new Set();
let dimensionChart = "";
let openingByLink=false;
let loadedAt = 0;
let generation = 0;

const pageSize = 30;

let favorites = [];

try {
    favorites = JSON.parse(
        localStorage.getItem("hnt-favorites") || "[]"
    );
} catch {}

function make(tag, text, cls) {
    const el = document.createElement(tag);
    el.textContent = text || "";
    if(cls) el.className = cls;
    return el;
}

function number(value) {
    return typeof value === "number" &&
        Number.isFinite(value)
        ? value.toLocaleString("vi-VN", {
            maximumFractionDigits: 2
        })
        : "—";
}

async function get(path, signal) {
    const response = await fetch(API + path, {
        cache: "no-store",
        signal: signal || AbortSignal.timeout(15000)
    });

    if(!response.ok)
        throw Error("HTTP " + response.status);

    return response.json();
}

const section = document.createElement("section");

section.id = "explorer";
section.hidden = true;

section.innerHTML = `
    <div class="section-title">
        <h2>Metrics Explorer · công cụ kỹ thuật</h2>
        <span id="v2-total">Đang tải danh mục</span>
    </div>

    <div class="v2-toolbar">
        <select id="v2-group"></select>
        <input id="v2-query"
            placeholder="Tìm chart, CPU, database, container...">
        <button id="v2-reload">Làm mới danh mục</button>
        <button id="v2-close">Đóng</button>
    </div>

    <div class="v2-layout">
        <div class="panel v2-catalog">
            <div id="v2-list"></div>
            <div class="v2-pagination">
                <button id="v2-prev">‹ Trước</button>
                <span id="v2-page"></span>
                <button id="v2-next">Sau ›</button>
            </div>
        </div>

        <div class="panel v2-detail">
            <h2 id="v2-title">Chọn một biểu đồ</h2>
            <p id="v2-description"></p>

            <div class="v2-toolbar">
                <select id="v2-period">
                    <option value="900">15 phút</option>
                    <option value="3600" selected>1 giờ</option>
                    <option value="21600">6 giờ</option>
                    <option value="86400">24 giờ</option>
                    <option value="604800">7 ngày</option>
                    <option value="2592000">30 ngày</option>
                </select>

                <button id="v2-favorite">☆ Yêu thích</button>
                <button id="v2-export">Xuất CSV</button>
            </div>

            <p id="v2-message"></p>

            <canvas id="v2-chart"
                aria-label="Biểu đồ lịch sử metrics"></canvas>

            <div id="v2-legend"></div>

            <div class="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Dimension</th>
                            <th>Mới nhất</th>
                            <th>Thấp nhất</th>
                            <th>Trung bình</th>
                            <th>Cao nhất</th>
                        </tr>
                    </thead>
                    <tbody id="v2-stats"></tbody>
                </table>
            </div>
        </div>
    </div>
`;

const main = document.querySelector("main");

main.insertBefore(section, main.querySelector("footer"));

const nav = document.querySelector(".sidebar nav");
const navTitle = make("div", "CÔNG CỤ KỸ THUẬT", "nav-label");
const navV2 = make("nav");

nav.after(navTitle, navV2);

for(const [key, label] of groups) {
    const option = make("option", label);
    option.value = key;
    $("v2-group").append(option);

    if(!["all","favorites"].includes(key)) continue;
    const link = make("a", key==="all"?"Metrics Explorer":"Biểu đồ yêu thích");
    link.href = "#explorer";

    link.addEventListener("click", event => {
        event.preventDefault();
        openingByLink=true;
        location.hash = "explorer";
        open(key);
        setTimeout(()=>openingByLink=false,100);
    });

    navV2.append(link);
}

async function open(key) {
    group = key;
    page = 0;
    active = true;

    $("v2-group").value = key;
    section.hidden = false;

    window.scrollTo(0,0);

    await loadCatalog(false);
}

async function loadCatalog(force) {
    try {
        if(force || Date.now()-loadedAt > 300000) {
            const data = await get("charts");

            if(!data.charts)
                throw Error("Không có danh mục metrics");

            catalog = data.charts;
            loadedAt = Date.now();
        }

        $("v2-total").textContent =
            Object.keys(catalog).length +
            " biểu đồ được phát hiện";

        renderList();

    } catch(e) {
        $("v2-total").textContent =
            "Không tải được danh mục: " + e.message;
    }
}

function filtered() {
    const query = $("v2-query").value
        .trim().toLowerCase();

    const pattern = groups.find(
        g => g[0] === group
    )?.[2] || /.*/;

    return Object.entries(catalog)
        .filter(([id,c]) => {
            const text = [
                id, c.title, c.context,
                c.family, c.name
            ].join(" ");

            const match = group === "favorites"
                ? favorites.includes(id)
                : pattern.test(
                    (c.context || "") + " " + id
                  ) || pattern.test(id);

            return match &&
                text.toLowerCase().includes(query);
        })
        .sort((a,b) => a[0].localeCompare(b[0]));
}

function renderList() {
    const list = filtered();
    const pages = Math.max(
        1, Math.ceil(list.length/pageSize)
    );

    page = Math.min(page,pages-1);

    $("v2-list").replaceChildren();

    if(!list.length) {
        $("v2-list").append(
            make("p","Không có metrics phù hợp","v2-empty")
        );
    }

    for(const [id,c] of list.slice(
        page*pageSize, (page+1)*pageSize
    )) {
        const button = make(
            "button", "", "v2-chart-item"
        );

        if(id===selected)
            button.classList.add("selected");

        button.append(
            make("strong",c.title || id),
            make("small",id),
            make("small",c.units || "")
        );

        button.addEventListener("click",() => {
            selected = id;
            renderList();
            loadChart();
        });

        $("v2-list").append(button);
    }

    $("v2-page").textContent =
        (page+1)+"/"+pages+" · "+list.length;

    $("v2-prev").disabled = page===0;
    $("v2-next").disabled = page>=pages-1;
}

function draw(data) {
    const canvas = $("v2-chart");

    const rect = canvas.getBoundingClientRect();
    const width = Math.max(rect.width, 280);
    const height = 300;
    const ratio = Math.min(window.devicePixelRatio||1,2);

    canvas.width = width*ratio;
    canvas.height = height*ratio;

    const ctx = canvas.getContext("2d");
    ctx.scale(ratio,ratio);

    const style = getComputedStyle(
        document.documentElement
    );

    const text = style.getPropertyValue(
        "--muted"
    ).trim() || "#94a3b8";

    const grid = style.getPropertyValue(
        "--line"
    ).trim() || "#334155";

    const rows = data.data
        .slice().sort((a,b)=>a[0]-b[0]);

    const labels = data.labels.slice(1);

    const values = rows.flatMap(
        r => r.slice(1).filter((v,i)=>shown.has(i)&&Number.isFinite(v))
    );

    ctx.clearRect(0,0,width,height);

    if(!values.length || rows.length<2) {
        ctx.fillStyle=text;
        ctx.font="13px system-ui";
        ctx.fillText("Không đủ dữ liệu",20,40);
        return;
    }

    const min = Math.min(...values,0);
    let max = Math.max(...values,0);

    if(max===min) max=min+1;

    const left=65,right=12,top=15,bottom=30;
    const w=width-left-right;
    const h=height-top-bottom;

    const first=rows[0][0];
    const last=rows[rows.length-1][0];

    const x = t => left +
        (t-first)/(last-first||1)*w;

    const y = v => top +
        (max-v)/(max-min)*h;

    ctx.font="11px system-ui";

    for(let i=0;i<=5;i++){
        const value=min+(max-min)*i/5;
        const py=y(value);

        ctx.strokeStyle=grid;
        ctx.beginPath();
        ctx.moveTo(left,py);
        ctx.lineTo(width-right,py);
        ctx.stroke();

        ctx.fillStyle=text;
        ctx.fillText(number(value),4,py+3);
    }

    labels.forEach((label,j)=>{
        if(!shown.has(j))return;
        ctx.strokeStyle=colors[j%colors.length];
        ctx.lineWidth=1.5;
        ctx.beginPath();

        let started=false;

        for(const r of rows) {
            const v=r[j+1];

            if(!Number.isFinite(v)){
                started=false;
                continue;
            }

            if(!started){
                ctx.moveTo(x(r[0]),y(v));
                started=true;
            }else{
                ctx.lineTo(x(r[0]),y(v));
            }
        }

        ctx.stroke();
    });

    ctx.fillStyle=text;

    for(let i=0;i<=4;i++){
        const ts=first+(last-first)*i/4;
        const label=new Date(ts*1000)
            .toLocaleTimeString("vi-VN",{
                hour:"2-digit",
                minute:"2-digit"
            });

        const px=Math.min(
            x(ts),width-45
        );

        ctx.fillText(label,px,height-5);
    }
}

function renderStats(data) {
    $("v2-stats").replaceChildren();
    $("v2-legend").replaceChildren();

    const rows=data.data.slice()
        .sort((a,b)=>b[0]-a[0]);

    data.labels.slice(1).forEach((label,i)=>{
        const values=rows.map(r=>r[i+1])
            .filter(Number.isFinite);

        const legend=make("label","");
        const toggle=document.createElement("input");
        toggle.type="checkbox"; toggle.checked=shown.has(i);
        toggle.onchange=()=>{toggle.checked?shown.add(i):shown.delete(i);draw(data);};
        legend.append(toggle,document.createTextNode(label));

        legend.style.color=colors[
            i%colors.length
        ];

        $("v2-legend").append(legend);

        const tr=document.createElement("tr");

        const result=[
            label,
            number(rows[0]?.[i+1]),
            values.length
                ? number(Math.min(...values)):"—",
            values.length
                ? number(values.reduce((a,b)=>a+b,0)
                    /values.length):"—",
            values.length
                ? number(Math.max(...values)):"—"
        ];

        result.forEach(v=>tr.append(make("td",v)));

        $("v2-stats").append(tr);
    });
}

async function loadChart() {
    if(!active || !selected ||
       document.hidden) return;

    if(request)request.abort();

    const current=++generation;
    const controller=new AbortController();

    request=controller;

    const timer=setTimeout(
        ()=>controller.abort(),15000
    );

    const chart=selected;
    const c=catalog[chart];

    $("v2-title").textContent=c.title || chart;

    $("v2-description").textContent=[
        chart,c.context,c.units
    ].filter(Boolean).join(" · ");

    $("v2-favorite").textContent=
        favorites.includes(chart)
            ?"★ Đã yêu thích":"☆ Yêu thích";

    const params=new URLSearchParams({
        chart,
        after:String(-Number($("v2-period").value)),
        points:"300",
        group:"average",
        format:"json"
    });

    try {
        const data=await get(
            "data?"+params,controller.signal
        );

        if(current!==generation)return;

        if(!data.data || !data.labels)
            throw Error("Dữ liệu không hợp lệ");

        if(dimensionChart!==chart){shown=new Set(data.labels.slice(1,5).map((_,i)=>i));dimensionChart=chart;}
        latest={chart,data};

        $("v2-message").textContent=
            "Cập nhật: "+
            new Date().toLocaleTimeString("vi-VN")+
            " · "+data.data.length+" điểm dữ liệu";

        draw(data);
        renderStats(data);

    } catch(e) {
        if(current===generation) {
            latest=null;
            $("v2-chart").width=$("v2-chart").width;
            $("v2-stats").replaceChildren();
            $("v2-legend").replaceChildren();
            $("v2-message").textContent=
                "Không cập nhật được biểu đồ.";
        }
    } finally {
        clearTimeout(timer);
        if(request===controller)request=null;
    }
}

$("v2-query").addEventListener("input",()=>{
    page=0;
    renderList();
});

$("v2-group").addEventListener("change",()=>{
    group=$("v2-group").value;
    page=0;
    renderList();
});

$("v2-prev").onclick=()=>{
    page--;
    renderList();
};

$("v2-next").onclick=()=>{
    page++;
    renderList();
};

$("v2-period").onchange=loadChart;

$("v2-reload").onclick=()=>loadCatalog(true);

$("v2-close").onclick=()=>{
    active=false;
    generation++;
    if(request)request.abort();
    section.hidden=true;
    location.hash="overview";
};

$("v2-favorite").onclick=()=>{
    if(!selected)return;

    favorites=favorites.includes(selected)
        ? favorites.filter(x=>x!==selected)
        : [...favorites,selected];

    localStorage.setItem(
        "hnt-favorites",
        JSON.stringify(favorites)
    );

    $("v2-favorite").textContent=
        favorites.includes(selected)
            ?"★ Đã yêu thích":"☆ Yêu thích";

    renderList();
};

$("v2-export").onclick=()=>{
    if(!latest || latest.chart!==selected)return;

    const escape=value=>{
        let s=String(value??"");

        if(typeof value==="string" &&
           /^[=+@-]/.test(s))s="'"+s;

        return '"'+s.replaceAll('"','""')+'"';
    };

    const csv=[
        ["Thời gian",...latest.data.labels.slice(1)],
        ...latest.data.data.map(r=>[
            new Date(r[0]*1000).toISOString(),
            ...r.slice(1)
        ])
    ].map(r=>r.map(escape).join(",")).join("\n");

    const url=URL.createObjectURL(
        new Blob(["\ufeff"+csv],{
            type:"text/csv;charset=utf-8"
        })
    );

    const a=document.createElement("a");
    a.href=url;
    a.download=selected.replace(
        /[^a-zA-Z0-9_.-]/g,"_"
    )+".csv";

    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
};

window.addEventListener("hashchange",()=>{
    if(location.hash==="#explorer"&&!active&&!openingByLink)open("all");
    if(location.hash!=="#explorer" && active){active=false;generation++;request?.abort();section.hidden=true;}
});
window.addEventListener("resize",()=>{
    if(active && latest)draw(latest.data);
});

if(location.hash==="#explorer")open("all");
$("theme").addEventListener("click",()=>{if(active&&latest)requestAnimationFrame(()=>draw(latest.data));});
setInterval(()=>{
    if(active && selected &&
       !document.hidden && !request)loadChart();
},60000);

})();
