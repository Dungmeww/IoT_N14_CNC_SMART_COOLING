# Live network diagnosis and Wokwi acceptance

> Bản công khai không kèm raw log, ảnh và backup. Các đường dẫn hồ sơ ghi bằng chữ là mã tra cứu bản lưu riêng của nhóm, không phải liên kết tải file. Kết quả và giới hạn của từng phiên được giữ nguyên.

> Chẩn đoán mạng và kết quả HiveMQ/Cloud ngày 27/10/2026, không phải phép thử lại MQTT Local. Tài liệu hiện hành ở [bảng nghiệm thu MQTT Local](CNC_MQTT_LOCAL_ACCEPTANCE.md).

Ngày kiểm tra: 27/10/2026 (Asia/Bangkok)

## Kết luận về `EACCES`

Lỗi phát sinh trước khi Wokwi hoặc Node-RED được mở: tiến trình `node.exe` (`C:\Laragon\laragon\bin\nodejs\node-v22\node.exe`, Node v22.22.0) của `npm.cmd run test:wokwi:live` gọi MQTT.js, rồi Node `net.connect()` thực hiện syscall `connect` tới `broker.hivemq.com:1883/TCP`. `AggregateError` chứa bốn lỗi `EACCES`:

| Bản ghi DNS | Địa chỉ lúc test lỗi | Cổng | Lỗi |
|---|---|---:|---|
| AAAA | `2a01:578:13::348:a03d` | 1883 | `EACCES`, `connect` |
| A | `18.185.66.205` | 1883 | `EACCES`, `connect` |
| AAAA | `2a01:578:13::12b9:42cd` | 1883 | `EACCES`, `connect` |
| A | `3.72.160.61` | 1883 | `EACCES`, `connect` |

Không có proxy HTTP(S)/ALL_PROXY trong môi trường và WinHTTP báo truy cập trực tiếp. Trang dự án Wokwi trả HTTP 200; Chrome ở `C:\Program Files\Google\Chrome\Application\chrome.exe` khởi chạy được; Node-RED 5.0.8 có trong `node_modules`. Không tìm thấy `wokwi-cli`, nhưng bài test không cần CLI: nó mở Wokwi bằng Chrome/Playwright.

Kiểm tra Windows Firewall cho thấy các rule `codex_sandbox_offline_block_outbound`, `codex_sandbox_offline_block_loopback_tcp` và `codex_sandbox_offline_block_loopback_udp` đang Enabled, Direction=Outbound, Action=Block, Profile=Any. Rule outbound có Program=Any, Protocol/ports=Any và vùng địa chỉ đích bao phủ địa chỉ không-loopback. Đây là rule của môi trường Codex sandbox, không phải proxy hay lỗi cú pháp MQTT trong ứng dụng. Không rule nào bị sửa hoặc tắt.

Chạy lại đúng bài test với quyền chạy ngoài sandbox (`require_escalated`) đã bỏ qua giới hạn egress của sandbox mà không đổi Firewall. Wokwi build thành công và live E2E **PASS**. Bằng chứng chi tiết ở latest-live.json (hồ sơ lưu riêng: `wokwi-cooling/evidence/latest-live.json`); lần EACCES có địa chỉ đầy đủ ở report.json của probe lỗi (hồ sơ lưu riêng: `wokwi-cooling/evidence/live-1793093392380/report.json`).

## Kết quả nghiệm thu live

- Firmware mới biên dịch/chạy trên ESP32 mô phỏng Wokwi; Serial xác nhận Wi-Fi và MQTT; Node-RED kết nối HiveMQ và dashboard nhận dữ liệu.
- DS18B20 Wokwi đọc 25°C độc lập với `chip_temperature` của thermal twin. AUTO phát PWM raw 77 ở mẫu ban đầu.
- BOOST gửi đúng topic, nhận ACK khớp ID/boot, PWM lên 255; nhiệt chip giảm từ 47.41°C xuống 40.75°C trong chu kỳ BOOST. Khi AUTO trở lại, nhiệt mô hình tăng dần.
- Chuyển `THERMAL_SIM`, đổi HEAVY_LOAD: nhiệt điều khiển tăng từ 44.31°C lên 61.66°C, OVERHEAT và PWM 255. Đổi IDLE: nhiệt giảm xuống dưới ngưỡng hồi phục 57°C, rồi về AUTO. Chuyển lại SENSOR vẫn đọc DS18B20 25°C.
- Ngắt năm dây DS18B20/pull-up trong bản diagram Wokwi **chưa lưu**: telemetry cho nhiệt null, `ds18b20_ok=false`, `SENSOR_FAULT`, PWM 255; Node-RED/dashboard hiển thị lỗi cảm biến.
- 59 MQTT messages được thu. AUTO hủy BOOST, ACK/telemetry, hai boot ID có chủ đích do khởi động lại sau khi ngắt cảm biến, watchdog sau Stop đều được xác nhận.

## Lệnh PowerShell để tái kiểm tra

Các lệnh sau chỉ đọc cấu hình và kiểm tra kết nối; chúng không đổi Windows Firewall:

```powershell
Get-NetFirewallRule -PolicyStore ActiveStore -Direction Outbound -Action Block -Enabled True |
  Where-Object DisplayName -like 'codex_sandbox_offline_block*' |
  Select-Object DisplayName, Enabled, Direction, Action, Profile

netsh winhttp show proxy
Get-ChildItem Env: | Where-Object Name -match '^(HTTP|HTTPS|ALL|NO)_PROXY$' | Select-Object -ExpandProperty Name
Resolve-DnsName broker.hivemq.com
Test-NetConnection broker.hivemq.com -Port 1883 -InformationLevel Detailed
Test-Path 'C:\Program Files\Google\Chrome\Application\chrome.exe'
Test-Path .\node_modules\node-red\red.js
Get-Command wokwi-cli, wokwi, arduino-cli, pio -ErrorAction SilentlyContinue
```

Sau đó, từ PowerShell tại workspace:

```powershell
Set-Location C:\IoT-CNC
npm.cmd run test:wokwi:live
```

Bài live tự tạo Node-RED và Chrome headless tạm thời, mở trang Wokwi, nạp firmware trong phiên **chưa lưu**, thu MQTT/ACK rồi Stop. Không cần chạy `npm.cmd run wokwi` đồng thời. Nếu muốn demo tương tác thủ công, chạy `npm.cmd run wokwi`, ở cửa sổ khác `npm.cmd run wokwi:open`; mở `http://127.0.0.1:1882/dashboard/cnc` và nhấn Start nếu được yêu cầu. Không nhấn Save project Wokwi.

Nếu chạy trong Codex sandbox và gặp lại EACCES, đừng tắt rule Firewall. Chạy bài test trong PowerShell host được quản trị cho phép kết nối hoặc dùng cơ chế chạy ngoài sandbox đã được phê duyệt. Bài test này không cần một Wokwi CLI cài thêm.
