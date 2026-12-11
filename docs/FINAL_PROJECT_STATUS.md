# Tổng kết hiện trạng đồ án Nhóm 14

> Tổng kết lịch sử ngày 27/10/2026. Các mô tả broker, Git và môi trường bên dưới thuộc thời điểm đó; trạng thái Local hiện hành ở [bảng nghiệm thu MQTT Local](CNC_MQTT_LOCAL_ACCEPTANCE.md).

Ngày cập nhật: 27/10/2026 (Asia/Bangkok)

## Phạm vi đã kiểm tra

Đã rà soát mã nguồn, cấu hình, các bài kiểm thử và tài liệu môn học trong `IoT.zip` cùng `cnc-week5-6.zip`. Kế hoạch tuần xác nhận Wokwi là yêu cầu mô phỏng bắt buộc; phần cứng thật là điểm cộng. Giọng nói/voice là khuyến nghị, không phải điều kiện bắt buộc. Tệp ZIP nguồn được giữ nguyên. Workspace không có thư mục `.git`, vì vậy không thể lập báo cáo trạng thái Git hoặc diff.

## Kết quả theo lớp

| Lớp | Thành phần | Trạng thái hiện tại | Phạm vi xác nhận |
|---|---|---|---|
| 1. Thiết bị/điều khiển | ESP32, DS18B20, PWM, `CncController`, mô hình nhiệt chip | Đã tích hợp và live PASS | Firmware mới biên dịch/chạy trên Wokwi; DS18B20 và thermal twin được kiểm tra riêng; ngắt cảm biến cho SENSOR_FAULT/PWM 255 |
| 2. Giao tiếp | MQTT 3.1.1, HiveMQ public, telemetry, command, ACK | Đã tích hợp và live PASS | 59 MQTT messages; command ID/boot ID, ACK và telemetry được kiểm tra trên HiveMQ thật |
| 3. Xử lý/giám sát | Node-RED riêng, xác thực telemetry, cảnh báo, lịch sử | Đã tích hợp và live PASS | Node-RED thật kết nối HiveMQ; nhận telemetry/ACK và cập nhật dashboard trong bài live |
| 4. Giao diện | FlowFuse Dashboard, source/load selectors, trạng thái, biểu đồ | Đã tích hợp và live PASS | Chrome/Wokwi và Node-RED dashboard kiểm tra; dashboard cập nhật source, tải, BOOST, OVERHEAT, SENSOR_FAULT và stale |

```mermaid
flowchart LR
  DS[DS18B20 Wokwi] --> CTRL[ESP32 controller]
  TWIN[Thermal twin] --> CTRL
  CTRL --> PWM[Fan PWM]
  CTRL -->|telemetry / status / ACK| MQTT[HiveMQ MQTT]
  MQTT -->|telemetry| NR[Node-RED]
  NR --> UI[Dashboard]
  UI -->|BOOST / AUTO / source / load| MQTT
```

## Tự động hóa và tính năng tùy chọn

- ESP32 chạy AUTO với đường cong PWM theo nhiệt độ; SENSOR_FAULT/OVERHEAT ưu tiên PWM bảo vệ 100%.
- Flow Node-RED hiện hữu chốt cảnh báo khi nhiệt độ hợp lệ ≥60°C, gửi một lệnh BOOST; chỉ cho phép kích hoạt lại sau mẫu hợp lệ ≤57°C. Không lặp BOOST khi mất mạng, timeout hoặc cảm biến lỗi.
- Dashboard Wokwi mới không gửi thêm BOOST tự động theo cùng ngưỡng vì firmware đã có chốt bảo vệ cục bộ; tránh hai rule cùng phát lệnh.
- UC-03/Voice trong tài liệu được phân loại khuyến nghị. Không thêm speech recognition vào phạm vi bắt buộc; dashboard có nút/lệnh điều khiển tương ứng.

## Các cấu hình chạy độc lập cần giữ

| Chức năng | Lệnh | Địa chỉ mặc định |
|---|---|---|
| Node-RED CNC tuần 5–6 ban đầu | `npm.cmd start` | `http://127.0.0.1:1880/dashboard/cnc` |
| Demo laptop mô phỏng Node.js | demo laptop cũ (đã dọn) | `http://127.0.0.1:1881/dashboard/cnc` |
| Tích hợp ESP32 Wokwi và thermal twin | `npm.cmd run wokwi` | `http://127.0.0.1:1882/dashboard/cnc` |

Ba runtime/topic được tách riêng. Firmware giữ các lệnh BOOST/AUTO cũ; dashboard Wokwi mới thêm chọn `SENSOR`/`THERMAL_SIM`, tải máy và tải nhiệt tùy chỉnh. Chi tiết hợp đồng MQTT tại [MQTT_SPEC.md](MQTT_SPEC.md), mô hình tại [THERMAL_SIMULATION.md](THERMAL_SIMULATION.md).

## An toàn và giới hạn

- Không thay `CncController` hiện hữu: ngưỡng OVERHEAT 60°C, hồi phục ≤57°C, SENSOR_FAULT và PWM an toàn 255 vẫn được giữ.
- Khi dùng `THERMAL_SIM`, nhiệt mô hình là đầu vào điều khiển; số DS18B20 vẫn được hiển thị riêng, không giả thành số đo cảm biến.
- Chip thermal twin là mô hình giáo dục minh họa, chưa hiệu chuẩn theo máy CNC thật. Không dùng để điều khiển máy thật.
- HiveMQ public dùng TCP không TLS và không xác thực. Topic công khai không phải ranh giới bảo mật.
- Không tìm thấy tệp `.env` hoặc credential file trong các đường dẫn cấu hình đã rà soát; các tên biến `MQTT_PASSWORD` trong mã chỉ là tham chiếu môi trường, không phải mật khẩu.
- Không có source/test tuần 3 độc lập trong workspace để xác nhận riêng tuần đó.

## Kết luận bàn giao

Hệ thống bốn tầng đã qua nghiệm thu live Wokwi → HiveMQ → Node-RED → dashboard; thermal twin nóng/lạnh theo tải và PWM, cảm biến thật trong mô phỏng vẫn tách riêng. Kết quả không hiệu chuẩn mô hình theo CNC thật. Chẩn đoán nguyên nhân EACCES và log kiểm thử có trong [LIVE_NETWORK_DIAGNOSIS.md](LIVE_NETWORK_DIAGNOSIS.md).
