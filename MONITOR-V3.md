# HaiNamTech Monitor v3.0.0-rc.1 — additive preview

Bộ source bổ sung vào repository `huyapja/hainamtech-monitor`. Không ghi đè dashboard v2.2, các Python exporters, Nginx, Netdata hoặc systemd đang chạy. Đây là RC, chưa phải bản thay thế toàn bộ v2.2.

## 1. Copy và push từ máy dev

Giải nén ZIP vào root của repository hiện có (không tạo repo mới). Các file mới: `frontend/`, `tools/`, `scripts/docker-storage-v3.py`, `MONITOR-V3.md`. Kiểm tra trước khi ghi đè nếu repo đã có các thư mục đó.

```sh
git switch -c feature/monitor-v3
cd frontend
node -v # Vite 7 yêu cầu Node 20.19+ hoặc 22.12+
npm install --package-lock-only
npm ci --no-fund
npm run build
cd ..
git status --short
git add frontend tools scripts/docker-storage-v3.py MONITOR-V3.md
git diff --cached --check
git commit -m 'feat(monitor): add v3 operations dashboard preview'
git push -u origin feature/monitor-v3
```

Review PR rồi merge main nếu muốn server pull main. Không commit node_modules, dist, credentials hoặc JSON runtime. Phiên bản dependencies được chọn cố định; cần npm audit và kiểm tra lockfile tại môi trường có mạng trước khi merge.

## 2. Build và preview trên server

```sh
cd /Data/projects/hainamtech/repositories/hainamtech-monitor
git status --short # phải sạch
git switch main
git pull --ff-only origin main
bash tools/build-monitor-v3.sh
bash tools/publish-monitor-v3-preview.sh
```

Mở `https://monitor.hainamtech.vn/assets/v3-preview/index.html#/overview` và đăng nhập Basic Auth như bình thường. Nginx hiện có location `/assets/` nên preview không cần đổi virtual host. `frontend/dist` chỉ chứa bundle v3; script preview không thay index production, không ghi đè legacy JS/CSS và monitor-data. API cùng origin vẫn sử dụng `/monitor-api/{charts,data,alarms}`. Không expose thêm Netdata endpoints. Nếu iframe bị chặn bởi header bảo mật, dùng liên kết mở v2.2 riêng.

## 3. Nội dung RC

- React + TypeScript + Vite, responsive, dark/light, sidebar module, hash routing.
- Overview: catalog, Docker running, cảnh báo, CPU/RAM charts; không hardcode trạng thái production.
- Applications: 13 endpoints theo nhóm, display names khớp Jenkins theo cấu hình đã cung cấp, link job. WWW là endpoint phụ. SFU HTTP không chứng minh media plane hoạt động. HNT-monitor chỉ là tên dự kiến, chưa có Jenkins job.
- Docker: metadata schema đã biết, nhóm hệ thống, trạng thái, OOM, guardian, restart count; bản ghi quá 3 phút không được đánh dấu realtime. CPU/RAM từng container vẫn có trong legacy và có thể tìm theo cgroups trong Metrics Explorer.
- Hardware/GPU/disk/network/database/internal/SSL: chọn chart theo context, thời gian, biểu đồ và dimensions. Collector không tìm thấy thì báo thiếu, không tạo dữ liệu giả.
- Metrics Explorer: tìm chart trong catalog, chỉ query data cho chart đang mở, polling 60 giây. Legacy analytics và security được bảo toàn qua `/assets/legacy/index.html`.
- CI/CD: link đến Jenkins job hiện có; chưa có API build history/release status. Maintenance: storage/timer metadata nếu bật exporter bên dưới; chưa có lịch sử GC hoặc tổng dung lượng thu hồi. Không có thao tác deploy/prune từ browser.

Do không tải được toàn bộ source Git tại môi trường tạo ZIP, tên context/dimension HTTP và schema thực tế cần đối chiếu trên server. V3 sẽ báo “Chưa xác nhận” nếu không nhận diện được. Không dùng RC để thay thế dashboard đang chạy trước khi đối chiếu đủ 13 health checks. Không tuyên bố đã chạy npm build hay kiểm thử live.

## 4. Optional Docker Storage collector (read-only)

Script mới không tự cài service/timer. Sau khi review source, admin1 có thể thử thu thập một lần bằng bản root-owned:

```sh
sudo install -o root -g root -m 0750 scripts/docker-storage-v3.py /Data/deployment/infrastructure/netdata/scripts/docker-storage-v3.py
sudo /usr/bin/python3 /Data/deployment/infrastructure/netdata/scripts/docker-storage-v3.py
```

Script chỉ gọi `docker system df` và `systemctl show hnt-docker-cleanup.timer`; không gọi prune, không tác động Jenkins. JSON output riêng được ghi atomically, mode 0640 root:www-data. `LastTriggerUSec` là thời điểm timer kích hoạt, không phải bằng chứng lần cleanup thành công. Không cộng các nhóm storage để suy ra dung lượng vật lý do shared layers. Sau khi thử thành công mới cân nhắc tạo timer riêng chạy mỗi 5–15 phút; chưa kèm activation tự động. Không chạy exporter từ repository bằng root.

## 5. Acceptance checklist

- npm ci, TypeScript check, Vite build thành công trên máy có dependency registry.
- V2.2 vẫn chạy tại `/`, preview chạy qua Basic Auth, không trả 404 JS/CSS.
- Đối chiếu 13 endpoints và response time với v2.2, nhất là NextMeet/SFU và WWW. Sửa mapping nếu chart ID/context khác giả định.
- Docker số lượng và guardian khớp docker.json; dữ liệu stale hoặc lỗi không báo green.
- Các chart lựa chọn đúng đơn vị, không biến null thành 0; GPU/SSL/database thiếu collector báo rõ.
- Kiểm tra security, analytics, explorer v2.2, mobile và theme. Kiểm tra console/network.
- Chỉ promote khi toàn bộ chức năng cần thiết đã pass và người quản trị chấp thuận. Không tự sửa root index. Nếu không phù hợp, vẫn dùng `/` (v2.2); preview không ảnh hưởng production.

## 6. Kiến trúc kỹ thuật

RC chọn React/TS/Vite và CSS thuần, SVG charts, hook polling với abort/timeout; chưa thêm Tailwind/shadcn/ECharts/TanStack Query để hạn chế dependency trong lần thử đầu. Có thể chuyển sang các thư viện đó sau khi có source đầy đủ và kiểm thử. Không cần Node runtime hoặc Docker trên production. Jenkins HNT-monitor chưa được tạo; build và publish hiện là các bước thủ công.

## RC2 native production update
The old preview publisher has been removed. After `bash tools/build-monitor-v3.sh`, run `bash tools/publish-monitor-v3.sh` as admin1 on the server. It moves legacy entrypoints and known static assets outside the web root, preserves monitor-data and existing exporters, and retains a rollback directory. The old tracked dashboard source remains for existing tests until those tests are migrated. Security reads security.json directly; unknown or stale values are not shown as healthy. Live schema compatibility must be verified against the actual exporter.
