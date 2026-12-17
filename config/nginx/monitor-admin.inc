# Include inside the HTTPS monitor.hainamtech.vn server only.
location ^~ /monitor-admin/ {
    auth_basic "HaiNamTech Docker Administrators";
    auth_basic_user_file /etc/nginx/.htpasswd-monitor-admin;
    client_max_body_size 1k;
    proxy_pass http://unix:/run/hnt-monitor-api/api.sock;
    proxy_http_version 1.1;
    proxy_set_header X-HNT-Admin $remote_user;
    proxy_set_header Authorization "";
    proxy_set_header Connection "";
    proxy_connect_timeout 5s;
    proxy_read_timeout 15s;
    proxy_send_timeout 15s;
    add_header Cache-Control "no-store" always;
}
