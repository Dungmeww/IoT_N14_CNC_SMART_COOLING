# Bàn giao cuối

> Bản công khai không kèm raw log, ảnh và backup. Các đường dẫn hồ sơ ghi bằng chữ là mã tra cứu bản lưu riêng của nhóm, không phải liên kết tải file. Kết quả và giới hạn của từng phiên được giữ nguyên.

> Hướng dẫn bàn giao nhánh HiveMQ/Cloud theo mốc 27/10/2026. Phần chạy và mô tả bảo mật bên dưới thuộc nhánh đó; hướng dẫn Local hiện hành ở [bảng nghiệm thu MQTT Local](CNC_MQTT_LOCAL_ACCEPTANCE.md).

## Tệp cần dùng

- Tổng quan và giới hạn: [FINAL_PROJECT_STATUS.md](FINAL_PROJECT_STATUS.md)
- Hợp đồng MQTT: [MQTT_SPEC.md](MQTT_SPEC.md)
- Thermal twin: [THERMAL_SIMULATION.md](THERMAL_SIMULATION.md)
- Kịch bản demo: [DEMO_GUIDE.md](DEMO_GUIDE.md)
- Kết quả kiểm thử: [TEST_REPORT_FINAL.md](TEST_REPORT_FINAL.md)
- Chẩn đoán EACCES/Wokwi live: [LIVE_NETWORK_DIAGNOSIS.md](LIVE_NETWORK_DIAGNOSIS.md)
- Nội dung báo cáo/slide: [REPORT_AND_SLIDES.md](REPORT_AND_SLIDES.md)
- Hướng dẫn dự án Wokwi: [wokwi-cooling/README.md](../wokwi-cooling/README.md)

## Chạy nhanh trên Windows

```powershell
Set-Location C:\IoT-CNC
npm.cmd ci --cache .npm-cache
npm.cmd run wokwi:build
npm.cmd run wokwi
```

Ở PowerShell khác: `npm.cmd run wokwi:open`. Dashboard ở `http://127.0.0.1:1882/dashboard/cnc`. Các runtime cũ vẫn riêng: `npm.cmd start` ở cổng 1880 và demo laptop cũ (đã dọn) ở cổng 1881.

## Xác nhận bắt buộc trước khi tuyên bố demo live hoàn chỉnh

1. Trên máy có Internet, chạy `npm.cmd run test:wokwi:live`.
2. Xác nhận firmware hiện tại build và Start trong Wokwi, thiết bị phát telemetry tới HiveMQ.
3. Đổi `SENSOR` ↔ `THERMAL_SIM`; kiểm tra nhãn `temperature_source` và DS18B20 riêng.
4. Đổi IDLE/NORMAL_LOAD/HEAVY_LOAD; kiểm tra `heat_watts`, nhiệt chip và cảnh báo mô hình.
5. Thử BOOST/AUTO, đối chiếu ACK cùng command ID/boot ID và telemetry sau lệnh.
6. Thử cảm biến quá nhiệt, hồi phục ở ≤57°C, lỗi cảm biến và stale watchdog; ghi lại bằng chứng.

Lượt live cuối ngày 27/10/2026 **PASS**: 59 MQTT messages và 14 kiểm tra, bao gồm compile Wokwi, command/ACK, thermal twin, sensor disconnect safety, dashboard và stale watchdog. Sandbox ban đầu chặn egress bằng rule `codex_sandbox_offline_block_outbound`; không thay đổi firewall, chạy live ngoài sandbox. Bằng chứng mới ở latest-live.json (hồ sơ lưu riêng: `wokwi-cooling/evidence/latest-live.json`); bằng chứng lịch sử 16/10 vẫn được đánh dấu là phiên firmware cũ trong [báo cáo kiểm thử](TEST_REPORT_FINAL.md).

## Bảo mật và triển khai

Demo hiện dùng HiveMQ public trên TCP 1883, không TLS/xác thực. Không gửi dữ liệu nhạy cảm và không triển khai cấu hình này trực tiếp vào CNC thật. Giữ các runtime và topic tách biệt; không chạy nhiều Wokwi cùng lúc trên một topic. Tham khảo mục giới hạn trong [MQTT_SPEC.md](MQTT_SPEC.md).
