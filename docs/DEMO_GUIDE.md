# Kịch bản demo và kiểm tra

## 1. Khởi động

Mở PowerShell tại `C:\IoT-CNC`:

```powershell
npm.cmd run wokwi:build
npm.cmd run wokwi
```

Ở cửa sổ thứ hai:

```powershell
npm.cmd run wokwi:open
```

Mở `http://127.0.0.1:1882/dashboard/cnc`. Launcher Wokwi mở bản sketch hiện tại trong phiên editor chưa lưu; nhấn Start trên Wokwi. Không nhấn Save project trong lúc demo. Chờ dashboard báo online và có telemetry mới.

VS Code chỉ cần mở thư mục `C:\IoT-CNC` và hai terminal PowerShell trên. Node-RED Editor ở `http://127.0.0.1:1882/`; CNC Monitor ở đường dẫn dashboard. Nếu chưa có dependency, chạy `npm.cmd ci --cache .npm-cache` một lần. Launcher tự nhấn Start và kiểm tra Serial. Không chạy nhiều tab Wokwi cùng topic.

Mở dự án [N14 – CNC Smart Cooling – FINAL](https://wokwi.com/projects/479060655043772417) lưu trên tài khoản Wokwi của đồ án, rồi nhấn Start; launcher nạp source là tùy chọn. Cloud đã được mở lại và ba file khớp SHA256 với local; báo cáo ở `wokwi-cooling/cloud-final.json` và `wokwi-cooling/evidence/cloud-source-reopen-new.json`. Project cũ vẫn được giữ nguyên. Nếu thay source sau này, kiểm thử rồi Save trên cùng project mới.

## 2. Trình diễn nguồn và tải

1. Mặc định chọn `SENSOR`. Xác nhận DS18B20 khoảng 25°C, PWM ban đầu khoảng 77/255 (30.2%), nhiệt mô hình hiển thị riêng.
2. Chọn `THERMAL_SIM`, chờ ACK và telemetry mới. Nhiệt điều khiển phải có provenance `THERMAL_MODEL`; DS18B20 vẫn có ô riêng.
3. Chọn `NORMAL_LOAD`; nhiệt twin tăng từ từ. Ghi lại tải, nhiệt, PWM và trạng thái.
4. Nhấn BOOST 10 giây. Chờ ACK, PWM lên 255; xác nhận mô hình tiếp tục biến đổi theo cân bằng nhiệt. Hết hạn thì AUTO tiếp tục.
5. Chọn `HEAVY_LOAD`. Quan sát nhiệt tăng; mô hình có thể báo `chip_overheat`. Đây là cảnh báo twin, không đồng nghĩa với OVERHEAT cảm biến.
6. Chọn `IDLE`; mô hình nguội theo tham số đã chọn. Sau đó quay về `SENSOR` và xác nhận nguồn điều khiển đổi lại DS18B20.
7. Thử nút tăng nhiệt tùy chỉnh nếu cần: mỗi lần tăng 25 W, lệnh `/cmd/heat`, nhãn tải chuyển `CUSTOM`.

## 3. Kiểm tra nhánh bảo vệ

Trong chế độ `SENSOR`, dùng điều khiển nhiệt độ của cảm biến trong Wokwi:

- Đặt 60°C trở lên: OVERHEAT, PWM 255.
- Giảm về 58°C: chốt vẫn giữ.
- Giảm về 57°C hoặc thấp hơn: trạng thái hồi phục theo controller.
- Mô phỏng lỗi/mất cảm biến: SENSOR_FAULT và PWM 255.

Kiểm tra âm thanh trên Chrome: bật âm lượng hệ thống và bỏ mute tab Wokwi. 45°C phải im; 55°C phát bíp cảnh báo ngắn theo chu kỳ; 60°C và 59°C đang chốt OVERHEAT phát nhịp ưu tiên riêng; 57°C đã nhả chốt nhưng vẫn còn TEMP_WARN nên nghe nhịp cảnh báo nhiệt thường; hạ xuống dưới 50°C thì còi tắt. Khi SENSOR_FAULT, âm báo có nhịp khác. Wokwi Serial cũng ghi trạng thái và tần số tone, nhưng log không thay cho việc nghe loa thực tế.

Để demo SENSOR_FAULT bằng tay: Stop Wokwi, trong tab `diagram.json` của phiên chưa lưu xóa kết nối `["ds1:DQ", "esp:D4", ...]`, rồi Start lại. Chờ telemetry mới: `ds18b20_ok=false`, nhiệt DS18B20 null, SENSOR_FAULT và PWM 255. Stop, chép lại toàn bộ `wokwi-cooling/firmware/diagram.json`, Start để phục hồi. Không sửa bản diagram chuẩn trên đĩa. Kiểm tra tự động `npm.cmd run test:wokwi:live` ngắt cả năm dây cảm biến/pull-up rồi khôi phục nguyên bản.

Slider DS18B20 không tự hạ theo BOOST. Trong SENSOR, bạn điều chỉnh số cảm biến bằng tay; trong THERMAL_SIM, nhiệt chip thay đổi tự nhiên theo tải và PWM. Dùng NORMAL_LOAD để thấy BOOST làm nguội; HEAVY_LOAD có thể vượt khả năng làm mát dù quạt 100%.

Đây là kiểm tra an toàn của mô phỏng. Không dùng thao tác này trên thiết bị CNC thật.

## 4. Dừng và kiểm tra mất kết nối

Dừng mô phỏng Wokwi. Sau khoảng 5 giây không có telemetry hợp lệ, dashboard phải ẩn số liệu cũ và khóa các điều khiển. Các test trình duyệt tổng hợp cũng kiểm tra watchdog và ACK; chúng không thay cho thao tác live này.

## Mong đợi và xử lý lỗi

| Triệu chứng | Kiểm tra |
|---|---|
| Dashboard offline | Xác nhận `npm.cmd run wokwi` đang chạy, cổng 1882 còn mở, Node-RED không báo lỗi flow |
| Không có telemetry | Start mô phỏng; kiểm tra Serial, Wi‑Fi Wokwi, broker HiveMQ và topic root trong `docs/MQTT_SPEC.md` |
| Lệnh chờ ACK rồi timeout | Xác nhận Wokwi đã chạy firmware mới, đúng device/topic, không có hai phiên Wokwi cùng topic |
| Số nhiệt không đổi sau đổi tải | Xác nhận `THERMAL_SIM`, chờ vài chu kỳ telemetry và xem ACK/load/heat_watts |
| Dashboard cho biết stale | Kiểm tra kết nối broker và phiên Wokwi; watchdog chủ ý ẩn số cũ |

Không kết luận firmware mới PASS chỉ từ dashboard tổng hợp. Ghi lại ảnh màn hình, ACK ID, boot ID, chuỗi telemetry và phiên bản sketch nếu lập báo cáo live.
