# Báo cáo kiểm thử cuối

> Bản công khai không kèm raw log, ảnh và backup. Các đường dẫn hồ sơ ghi bằng chữ là mã tra cứu bản lưu riêng của nhóm, không phải liên kết tải file. Kết quả và giới hạn của từng phiên được giữ nguyên.

> Báo cáo kiểm thử nhánh HiveMQ/Cloud ngày 27/10/2026. Giữ nguyên số liệu, phạm vi và kết quả của từng phiên; nghiệm thu Local hiện hành ở [bảng nghiệm thu MQTT Local](CNC_MQTT_LOCAL_ACCEPTANCE.md).

Ngày ghi nhận: 27/10/2026 (Asia/Bangkok)

## Kiểm thử ngoại tuyến/cục bộ

Các test tổng hợp dùng Node-RED/Chrome thật và broker Aedes trên localhost; telemetry và ACK của ESP32 được tạo giả lập trong test, không phát lên HiveMQ.

| Lệnh | Kết quả | Phạm vi |
|---|---:|---|
| `npm.cmd run wokwi:build` | PASS | Sinh sketch/flow và kiểm tra dashboard nguồn chuẩn |
| `npm.cmd test` | 8/8 PASS | Hồi quy controller Node-RED hiện hữu |
| `npm.cmd run test:simulation` | 7/7 PASS | Mô phỏng laptop độc lập |
| `npm.cmd run test:wokwi` | 10/10 PASS | Generator, kiểm tra flow/telemetry/command/dashboard |
| `npm.cmd run test:integration` | 12 nhóm PASS | Integration Node-RED/dashboard hiện hữu với broker cục bộ |
| `npm.cmd run test:simulation:ui` | 11 nhóm PASS | Browser dashboard laptop, dữ liệu tổng hợp |
| `npm.cmd run test:wokwi:ui` | 5 nhóm PASS | Browser dashboard Wokwi, telemetry/ACK synthetic; source/load/BOOST/AUTO/stale |

## Wokwi live

`npm.cmd run test:wokwi:live` chạy ngoài sandbox ngày 27/10/2026 **PASS** từ 09:34:53Z đến 09:36:57Z. ESP32 firmware mới biên dịch/chạy trên Wokwi; Node-RED/Chrome thật kết nối tới HiveMQ; thu 59 MQTT messages. Bản sketch/diagram chỉ được nạp vào phiên Wokwi chưa lưu.

Đạt 14 kiểm tra live: Wi-Fi/MQTT/Serial; telemetry và DS18B20 25°C; BOOST/PWM 255/ACK; BOOST hết hạn và nhiệt chip giảm; `/cmd/heat`; source switch; HEAVY_LOAD tăng nhiệt đến OVERHEAT; IDLE làm nguội qua ngưỡng ≤57°C; quay lại SENSOR; AUTO hủy BOOST; ngắt dây DS18B20 dẫn tới SENSOR_FAULT/PWM 255; kiểm tra boot/topic riêng và stale watchdog sau Stop. Nhiệt chip trước BOOST 47.41°C, trong BOOST 42.76°C (đỉnh giảm 40.75°C); ở THERMAL_SIM/HEAVY_LOAD nhiệt điều khiển tăng 44.31→61.66°C, rồi IDLE hạ xuống 54.48°C và AUTO.

Nguyên nhân EACCES trước đây đã được xác định là rule outbound của Codex sandbox `codex_sandbox_offline_block_outbound` (Enabled, Block, Any profile/program/protocol/port/address); không phải proxy. Lần lỗi có đầy đủ IP và syscall tại report.json (hồ sơ lưu riêng: `wokwi-cooling/evidence/live-1793093392380/report.json`). Không sửa/tắt Firewall; lần PASS chạy theo cơ chế ngoài sandbox. Phân tích và câu lệnh chẩn đoán: [LIVE_NETWORK_DIAGNOSIS.md](LIVE_NETWORK_DIAGNOSIS.md). Bằng chứng live PASS: evidence/latest-live.json (hồ sơ lưu riêng: `wokwi-cooling/evidence/latest-live.json`).

Đã có báo cáo lịch sử chạy ESP32 Wokwi → HiveMQ → Node-RED ngày 16/10/2026, nhưng báo cáo đó thuộc phiên firmware trước khi thêm chọn source/load. Nó chỉ là bằng chứng lịch sử cho tích hợp cũ, không xác nhận các thay đổi hiện tại. Báo cáo chi tiết: [wokwi-cooling/TEST-REPORT.md](../wokwi-cooling/TEST-REPORT.md).

## Đọc kết quả chính xác

- PASS của `test:wokwi:ui` xác nhận giao diện và luồng MQTT cục bộ với dữ liệu được đánh dấu synthetic; không xác nhận ESP32 thật/Wokwi.
- Không có `arduino-cli`, PlatformIO, `wokwi-cli` hoặc toolchain ESP32 cục bộ trong PATH; Wokwi Cloud đã biên dịch firmware trong lượt live PASS.
- Test live dùng Chrome/Playwright; không cần cài Wokwi CLI. Xem [kịch bản demo](DEMO_GUIDE.md) để trình diễn lại.
