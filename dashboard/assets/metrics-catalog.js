"use strict";
// Exact context matches only. Missing collectors remain explicitly unavailable.
window.HNT_METRICS = {
  cpu: {title:"CPU & Bộ nhớ", intro:"Tải xử lý, áp lực tài nguyên và bộ nhớ khả dụng.", cards:[
    ["CPU sử dụng",["system.cpu"],"Tỷ lệ thời gian CPU không idle; iowait cũng nằm trong phần không idle.","cpu"],
    ["Tải hệ thống",["system.load"],"Load average gồm tác vụ đang chạy và chờ không ngắt được; không phải phần trăm CPU."],
    ["Áp lực CPU",["system.cpu_some_pressure"],"Tỷ lệ thời gian tác vụ phải chờ CPU."],
    ["Xung nhịp CPU",["cpu.cpufreq"],"Xung nhịp từng luồng thay đổi theo tải; thấp khi nhàn rỗi là bình thường.","mean"],
    ["Giảm xung do nhiệt",["cpu.core_throttling"],"Sự kiện giảm xung do nhiệt theo giây; giá trị tăng cần kiểm tra làm mát."],
    ["RAM theo thành phần",["system.ram"],"Các thành phần RAM do Netdata báo cáo; cache có thể được thu hồi."],
    ["Swap",["system.swap"],"Dung lượng swap đang dùng và còn trống."],
    ["Áp lực bộ nhớ",["system.memory_some_pressure","mem.some_pressure"],"Thời gian tác vụ bị chậm vì thiếu bộ nhớ."]]},
  gpu:{title:"GPU & AI",intro:"Tải GPU, VRAM và nhiệt độ nếu collector NVIDIA cung cấp.",cards:[
    ["Mức sử dụng GPU",["nvidia_smi.gpu_utilization"],"Tỷ lệ thời gian GPU hoạt động."],
    ["Bộ nhớ GPU",["nvidia_smi.memory_usage","nvidia_smi.gpu_memory_usage","nvidia_smi.memory"],"VRAM đang dùng và còn trống theo collector."],
    ["Nhiệt độ GPU",["nvidia_smi.temperature","nvidia_smi.gpu_temperature"],"Nhiệt độ cảm biến; đối chiếu giới hạn của GPU."],
    ["Công suất GPU",["nvidia_smi.power_draw","nvidia_smi.gpu_power_draw"],"Công suất điện tức thời theo collector."]]},
  disk:{title:"Lưu trữ & I/O",intro:"Dung lượng filesystem, tốc độ và độ trễ thiết bị.",cards:[
    ["Dung lượng filesystem",["disk.space"],"Dung lượng dùng, trống và dành riêng; chọn filesystem cần xem."],
    ["Đọc / ghi",["disk.io"],"Tốc độ đọc ghi theo thiết bị; chiều ghi có thể được biểu diễn bằng số âm."],
    ["IOPS",["disk.ops"],"Số thao tác I/O mỗi giây."],
    ["Độ trễ I/O",["disk.await"],"Thời gian trung bình xử lý I/O."],
    ["Mức bận ổ đĩa",["disk.util"],"Thời gian thiết bị bận; không đồng nghĩa với dung lượng đã sử dụng."]]},
  network:{title:"Mạng",intro:"Thông lượng, lỗi và kết nối mạng.",cards:[
    ["Lưu lượng mạng",["net.net"],"Thông lượng nhận/gửi theo interface; chiều gửi có thể âm."],
    ["Lỗi giao diện",["net.errors"],"Lỗi gói tin theo giao diện mạng."],
    ["Gói tin bị bỏ",["net.drops"],"Gói tin bị bỏ tại interface; không phải phép đo packet loss đầu cuối."],
    ["Kết nối TCP",["ipv4.tcpsock","ipv4.tcpsockets"],"Số socket TCP do hệ điều hành báo cáo."]]},
  processes:{title:"Tiến trình & Services",intro:"Tài nguyên theo nhóm ứng dụng và dịch vụ.",cards:[
    ["CPU theo ứng dụng",["apps.cpu"],"CPU theo nhóm tiến trình; có thể vượt 100% trên nhiều luồng."],
    ["RAM theo ứng dụng",["apps.mem"],"Bộ nhớ theo nhóm tiến trình."],
    ["CPU container",["cgroup.cpu"],"CPU của từng cgroup; chọn đối tượng cần kiểm tra."],
    ["RAM container",["cgroup.mem_usage"],"Dung lượng RAM cgroup theo Netdata."],
    ["CPU dịch vụ",["systemd.service_cpu","systemd.service_cpu_utilization"],"CPU dịch vụ nếu collector hỗ trợ."]]},
  database:{title:"Cơ sở dữ liệu & Web",intro:"Chọn từng instance để xem dữ liệu collector tương ứng.",cards:[
    ["MariaDB kết nối",["mysql.connections","mysql.threads"],"Kết nối hoặc luồng MariaDB theo biểu đồ được chọn."],
    ["MariaDB truy vấn",["mysql.queries"],"Tốc độ truy vấn theo collector."],
    ["PostgreSQL kết nối",["postgres.connections","postgres.db_connections"],"Kết nối theo instance hoặc database."],
    ["PostgreSQL giao dịch",["postgres.db_transactions"],"Giao dịch commit và rollback."],
    ["Redis bộ nhớ",["redis.memory"],"Bộ nhớ Redis do collector báo cáo."],
    ["Redis clients",["redis.clients"],"Số client Redis."],
    ["Nginx requests",["nginx.requests"],"Tốc độ request do Nginx stub_status báo cáo."],
    ["Nginx kết nối",["nginx.connections"],"Trạng thái kết nối Nginx."]]}
};
