# Báo cáo tích hợp Wokwi

> Bản công khai không kèm raw log, ảnh và backup. Các đường dẫn hồ sơ ghi bằng chữ là mã tra cứu bản lưu riêng của nhóm, không phải liên kết tải file. Kết quả và giới hạn của từng phiên được giữ nguyên.

> Báo cáo nhánh HiveMQ/Cloud, mốc cập nhật 27/10/2026 và lịch sử 16/10/2026. Các kết quả dưới đây không thay nghiệm thu Local; trạng thái hiện hành ở [bảng nghiệm thu MQTT Local](../docs/CNC_MQTT_LOCAL_ACCEPTANCE.md).

**Cập nhật 27/10/2026 — kết quả mới nhất: PASS.** Firmware mới đã được Wokwi Cloud biên dịch và chạy; ESP32 Wokwi → HiveMQ public → Node-RED → dashboard đã được kiểm tra thật. Bài live thu 59 MQTT messages, đạt 14 kiểm tra; payload, Serial và ảnh nằm trong evidence/latest-live.json và thư mục evidence/live-1793093693648. Các lượt 16/10 phía dưới là bằng chứng lịch sử của firmware trước khi thêm source/load.

Kết quả live gồm DS18B20 đọc 25°C; BOOST/AUTO, PWM 255 và ACK khớp ID; THERMAL_SIM/HEAVY_LOAD làm nhiệt điều khiển tăng 44.31→61.66°C đến OVERHEAT; IDLE làm nhiệt giảm qua 57°C; ngắt DS18B20 tạo SENSOR_FAULT/PWM 255; dashboard stale sau Stop. Nhiệt chip trước BOOST 47.41°C, mẫu giữa BOOST 42.76°C, thấp nhất 40.75°C. Bản diagram bị ngắt cảm biến chỉ ở phiên Wokwi chưa lưu.

## Chẩn đoán EACCES

Lượt trong sandbox thất bại ở node.exe v22.22.0 tại syscall connect tới broker.hivemq.com:1883/TCP. AggregateError có EACCES cho 2a01:578:13::348:a03d, 18.185.66.205, 2a01:578:13::12b9:42cd và 3.72.160.61. Windows Firewall có rule codex_sandbox_offline_block_outbound (Outbound/Block/Any); không có proxy. Không sửa/tắt rule. Chạy bài live theo cơ chế ngoài sandbox đã đạt PASS. Xem ../docs/LIVE_NETWORK_DIAGNOSIS.md và evidence/live-1793093392380/report.json.

## Bằng chứng lịch sử của firmware trước

Ngày kiểm thử: **16/10/2026, Asia/Bangkok**. URL nguồn: https://wokwi.com/projects/477576818528089089. Đọc trực tiếp sketch.ino, diagram.json, libraries.txt qua browser; lưu bản đối chiếu trong `reference/`.

**Toàn tuyến thực tế PASS:** ESP32 Wokwi → HiveMQ public → Node-RED → nút BOOST → MQTT → ESP32 Wokwi → ACK/telemetry → dashboard/quạt/biểu đồ. Không dùng Node.js giả làm Wokwi, không phát telemetry giả lên topic cũ.

| Mốc ghi nhận từ MQTT Wokwi | DS18B20 (°C) | Chip mô hình (°C) | Raw PWM | State |
|---|---:|---:|---:|---|
| Trước BOOST | 25 | 47.41525 | 77 | AUTO |
| Trong BOOST | 25 | 42.96379 | 255 | BOOST |
| Hết BOOST | 25 | 41.03197 | 77 | AUTO |
| Phục hồi sau đó | 25 | 42.62269 | 77 | AUTO |

Nhiệt chip là giá trị tính toán từ `chipTemperature`, không phải phép đo DS18B20; số DS18B20 giữ nguyên 25°C qua toàn bộ thử BOOST. Nhãn telemetry: `source=WOKWI`, `temperature_source=DS18B20_WOKWI`, `chip_temperature_source=THERMAL_MODEL`, `control_source=DS18B20`.

Tám nhóm kiểm thử live PASS:

1. HiveMQ public truy cập được; trước Start không có nguồn telemetry hoạt động trên topic Wokwi.
2. Sketch nâng cấp biên dịch và chạy trên ESP32 Wokwi; phát đủ trường chip/DS18B20 độc lập.
3. Nút BOOST Node-RED phát đúng topic/payload cũ, retain=false; ACK khớp UUID + boot; raw PWM 255 và hoạt ảnh quạt nhanh hơn.
4. Chip mát dần, BOOST tự hết theo đồng hồ mô phỏng ESP32; hai biểu đồ giữ các đoạn trước/trong/sau.
5. Nút tăng nguồn nhiệt gửi `/cmd/heat`, ACK và telemetry xác nhận Q từ 50 lên 75W.
6. Lệnh AUTO cũ hủy BOOST qua MQTT.
7. Chỉ một boot telemetry trên topic chính; Node.js vẫn dùng topic riêng. Hash nguồn/runtime/dashboard cũ không đổi; không có lỗi JavaScript UI.
8. Stop Wokwi làm watchdog ẩn số cũ và khóa nút.

Thời gian ghi nhận: `2026-10-16T16:43:03.749Z` → `2026-10-16T16:44:32.528Z` (23:43–23:44 giờ Bangkok). **32 bản tin MQTT** được thu trong evidence/latest-live.json (hồ sơ lưu riêng: `wokwi-cooling/evidence/latest-live.json`). Báo cáo có `directory` trỏ tới ảnh `boost-dashboard.png`, `after-boost.png`, `wokwi-running.png`, toàn bộ payload, UUID/boot, log Node-RED, HTTP build và SHA256 trước/sau.

Tại thời điểm báo cáo cũ ngày 17/10, `test:wokwi` đạt 8/8, `npm test` 8/8, `test:simulation` 7/7, integration và simulation UI lần lượt 12 và 11 nhóm PASS. Các lượt chạy mới ngày 27/10 ghi trong `docs/TEST_REPORT_FINAL.md`; không dùng kết quả lịch sử đó để thay cho firmware mới.

Đã chạy lại hai bộ hồi quy browser sau khi tích hợp: `npm.cmd run test:integration` **12 nhóm PASS** (dashboard cũ), `npm.cmd run test:simulation:ui` **11 nhóm PASS** (dashboard laptop). Cả hai dùng broker/cổng/runtime thử riêng, không phát dữ liệu giả lên HiveMQ.

Phiên live chỉ sửa editor Wokwi tạm thời và **không bấm Save**. Project đã lưu trên tài khoản không bị đổi. Source nâng cấp hoàn chỉnh ở `firmware/`; `npm.cmd run wokwi:open` mở lại và Start đúng source đó. Không yêu cầu thiết bị vật lý/COM. Kiểm thử live này không chủ động đổi DS18B20 tới ngưỡng quá nhiệt hoặc rút dây cảm biến; các nhánh controller này được bảo toàn nguyên văn và kiểm thử hồi quy logic. Không có source/test tuần 3 riêng trong workspace để chạy độc lập.
