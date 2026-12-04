# Kết quả kiểm thử Smart Cooling

> Bản công khai không kèm raw log, ảnh và backup. Các đường dẫn hồ sơ ghi bằng chữ là mã tra cứu bản lưu riêng của nhóm, không phải liên kết tải file. Kết quả và giới hạn của từng phiên được giữ nguyên.

> Báo cáo nhánh mô phỏng laptop ngày 16/10/2026. Dữ liệu SIMULATION không thay kết quả DS18B20 Wokwi hoặc MQTT Local; nghiệm thu Local ở [bảng nghiệm thu MQTT Local](../docs/CNC_MQTT_LOCAL_ACCEPTANCE.md).

Thực hiện ngày **16/10/2026 (Asia/Bangkok)**. Tất cả nhiệt độ trong kiểm thử mới là **SIMULATION**, không phải phép đo phần cứng.

| Bộ kiểm thử đã chạy | Kết quả |
|---|---|
| `npm.cmd test` — engine cũ | **8/8 PASS** |
| `npm.cmd run test:integration` — Node-RED + Chrome + MQTT của dashboard cũ | **12 nhóm kiểm tra PASS** |
| `npm.cmd run test:simulation` — controller, mô hình nhiệt, giao thức, cấu trúc flow | **7/7 PASS** |
| `npm.cmd run test:simulation:ui` — Node-RED + Chrome + MQTT + mô hình nhiệt đầy đủ | **11 nhóm kiểm tra PASS** |

Kiểm thử UI mô phỏng dùng các cổng ngẫu nhiên, runtime riêng và Node-RED 5.0.8 / FlowFuse Dashboard 1.33.0 / Chrome thật. Đã xác nhận:

- AUTO điều chỉnh PWM đúng các mốc 40/50/60°C → 30/70/100%; nhiệt tăng khi nguồn nhiệt lớn hơn lượng tản nhiệt.
- Bấm BOOST trên dashboard gửi MQTT QoS 1, retain=false, ID riêng; nhận ACK và telemetry, raw PWM=255, hoạt ảnh quạt nhanh hơn.
- Lệnh trùng ID không kéo dài BOOST; hết 10 giây trở về AUTO; nút AUTO hủy BOOST qua MQTT.
- Nhiệt giảm theo mô hình, không có phép trừ nhiệt khi nhận lệnh. Một lần chạy ghi nhận **47.50°C trước BOOST → 45.28°C trong BOOST → 44.97°C khi trở lại AUTO**; sau đó nhiệt tăng dần trở lại.
- Hai biểu đồ có dữ liệu trước/trong/sau BOOST; số hiển thị khớp telemetry nhận từ MQTT.
- SENSOR_FAULT khi cảm biến ảo mất kết nối: nhiệt ẩn, raw PWM 255; kết nối lại phục hồi.
- Nguồn nhiệt 500W, tốc độ mô hình 5× làm nhiệt tăng ngay cả ở PWM 255; OVERHEAT ưu tiên bảo vệ.
- Mất kết nối MQTT và reconnect: mô phỏng cục bộ vẫn tiếp tục, giám sát chờ telemetry mới.
- Ngừng telemetry quá hạn: nút bị khóa và số cũ được ẩn; mẫu mới phục hồi.
- Nguồn SIM không được nhận là REAL; không có dữ liệu thật thì REAL không tạo giá trị thay thế và từ chối BOOST.
- Trình duyệt mất mạng tự ẩn dữ liệu quá hạn; hiển thị vừa chiều rộng mobile 390px; không có lỗi JavaScript trình duyệt.
- SHA256 trước/sau giữ nguyên cho `src/engine.js`, `src/dashboard.vue`, `scripts/build.js`, `scripts/start.js`, `settings.cjs`, `exports/cnc-flow.json`, `runtime/flows.json`.

Bằng chứng máy đọc được: latest.json (hồ sơ lưu riêng: `smart-cooling/test-results/latest.json`). Thư mục `directory` trong báo cáo chứa `report.json`, `during-boost.png`, `mobile.png`, `mqtt-samples.json`, `node-red.log` và lịch sử JSONL. Báo cáo hồi quy cũ ở `../evidence/integration-report.json`.

Giới hạn: workspace chỉ có tab **N14 CNC · Tuần 5–6**. Không có source/bộ test tuần 3 riêng, nên chưa thể khẳng định đã kiểm thử độc lập chức năng tuần 3. Không sửa runtime/flow cũ; kiểm thử hồi quy có sẵn đã đạt. Kết nối HiveMQ Internet/Cloud có sẵn cấu hình, nhưng đợt kiểm thử này dùng broker localhost; không gọi đó là kiểm thử HiveMQ. Không kiểm thử cổng COM, firmware hoặc phần cứng theo lựa chọn demo laptop của người dùng.
