# Nội dung báo cáo và thuyết trình

Tài liệu này là bản Markdown có thể dùng làm nội dung gốc cho báo cáo Word và slide. Không có báo cáo/slide chỉnh sửa được độc lập ngoài các tài liệu trong ZIP nguồn ở workspace; nội dung dưới đây tổng hợp hiện trạng triển khai và giữ rõ giới hạn kiểm chứng.

## Bố cục báo cáo

1. **Bìa và thông tin nhóm:** Đồ án giám sát/làm mát CNC IoT, Nhóm 14; thành viên Đồng Việt Dũng, Đặng Nguyên Hoài, Phạm Văn Tú.
2. **Tóm tắt:** Nêu nhu cầu giám sát nhiệt, kiến trúc bốn lớp, ESP32/Wokwi, MQTT, Node-RED, dashboard và thermal twin.
3. **Bài toán và yêu cầu:** Cảm biến nhiệt, PWM/quạt, AUTO/BOOST, cảnh báo, giám sát từ xa, mô phỏng bắt buộc; phần cứng thật là điểm cộng.
4. **Kiến trúc:** DS18B20 và thermal twin → ESP32/firmware → MQTT/HiveMQ → Node-RED → dashboard/lịch sử. Giải thích topic và phân tách các runtime/cổng 1880/1881/1882.
5. **Điều khiển và an toàn:** Bộ lọc ba mẫu, AUTO, BOOST, OVERHEAT 60/57°C, SENSOR_FAULT và PWM an toàn. Tham chiếu mã firmware, không suy diễn hiệu năng máy thật.
6. **Thermal twin:** Công thức, tham số, tải IDLE/NORMAL/HEAVY/CUSTOM và phân biệt `chip_temperature` với DS18B20.
7. **Giao thức và dashboard:** Schema telemetry, provenance nguồn, QoS1/retain false, UUID, ACK theo command/boot ID, timeout, stale watchdog 5 giây.
8. **Triển khai:** Hướng dẫn chạy từng runtime; cách mở Wokwi; kiểm tra dashboard và an toàn khi demo.
9. **Kiểm thử/kết quả:** Bảng lệnh và kết quả trong [TEST_REPORT_FINAL.md](TEST_REPORT_FINAL.md); tách local synthetic, kết quả live hiện tại và bằng chứng lịch sử.
10. **Hạn chế và hướng phát triển:** Wokwi live hiện đã PASS; thermal twin chưa hiệu chuẩn; broker public không TLS/không xác thực; cần gateway/broker riêng, hiệu chuẩn và thử nghiệm phần cứng trước triển khai thật.
11. **Phân công và kết luận:** Xem mục phân công phía dưới; nêu phần đã hoàn thiện, việc cần xác nhận live, không tuyên bố quá bằng chứng.

## Phân công theo tài liệu kế hoạch

| Thành viên | Phần việc chính |
|---|---|
| Đồng Việt Dũng (SV1) | ESP32, cảm biến, PWM, thuật toán điều khiển và mô phỏng Wokwi |
| Đặng Nguyên Hoài (SV2) | MQTT, HiveMQ, Node-RED, cảnh báo và xử lý lệnh |
| Phạm Văn Tú (SV3) | Dashboard, tích hợp, kiểm thử, báo cáo và trình bày |

Đây là phân công theo bảng kế hoạch trong `IoT.zip`; điều chỉnh nếu nhóm có phân công thực tế mới hơn.

## Dàn ý slide 10 phút

| Slide | Nội dung | Thời lượng |
|---|---|---:|
| 1 | Tên đề tài, nhóm, thành viên | 0:30 |
| 2 | Vấn đề nhiệt CNC và mục tiêu | 0:45 |
| 3 | Sơ đồ kiến trúc 4 lớp | 1:00 |
| 4 | Phần cứng mô phỏng và firmware ESP32 | 1:00 |
| 5 | AUTO/BOOST/OVERHEAT/SENSOR_FAULT | 1:00 |
| 6 | Thermal twin và phân biệt số đo DS18B20 | 1:00 |
| 7 | MQTT command/telemetry/ACK và Node-RED | 1:00 |
| 8 | Demo dashboard: SENSOR → SIM → tải → BOOST | 1:30 |
| 9 | Kết quả kiểm thử, bằng chứng và giới hạn live | 1:00 |
| 10 | Kết luận, hướng phát triển, hỏi đáp | 1:15 |

## Câu hỏi có thể gặp

- **Nhiệt chip có phải số đo cảm biến không?** Không. `chip_temperature` là biến trạng thái tính toán; DS18B20 luôn ở trường riêng.
- **Vì sao dùng MQTT QoS 1?** Cần giao nhận lệnh đáng tin hơn mức best-effort; vì QoS 1 có thể giao lặp nên lệnh có UUID và firmware khử trùng.
- **Vì sao ACK chưa đủ để xác nhận thay đổi?** ACK xác nhận chấp nhận lệnh; telemetry tiếp theo xác nhận trạng thái đang chạy.
- **BOOST có luôn làm mát không?** Không. Kết quả phụ thuộc tải Q và cân bằng tản nhiệt.
- **Đã chạy firmware mới trên Wokwi chưa?** Đã. Báo cáo live 27/10 ghi firmware build thành công, 59 MQTT messages, BOOST/AUTO/ACK, source/load, OVERHEAT/IDLE hồi phục và SENSOR_FAULT khi ngắt dây DS18B20. EACCES trong sandbox được truy nguyên về firewall rule của Codex; test PASS chạy ngoài sandbox, không sửa firewall.
- **Có dùng ngay trên CNC thật được không?** Không. Thermal twin chưa hiệu chuẩn, broker demo công khai không bảo mật; cần hiệu chuẩn, phần cứng và hạ tầng bảo mật trước.

## Ảnh/video nên ghi

Chụp dashboard SENSOR với hai nguồn nhiệt tách biệt; source switch có ACK; tải NORMAL/HEAVY và diễn biến nhiệt; BOOST/AUTO; ngưỡng OVERHEAT/hồi phục trong Wokwi; trạng thái stale sau Stop. Ghi lại thời gian, boot ID và command ID. Đánh dấu ảnh kiểm thử synthetic là dữ liệu tổng hợp, không đưa vào video như thể là Wokwi live.
