# CNC Smart Cooling — BẢN CHÍNH 27/11/2026

Thư mục chạy chính hiện tại: C:\IoT-CNC. Bản chụp nguồn tại C:\IoT-CNC\BAN_CHINH.

- Wokwi: https://wokwi.com/projects/479060655043772417
- Dashboard trên máy chạy: http://127.0.0.1:1882/dashboard/cnc
- Chạy từ C:\IoT-CNC: npm.cmd run cooling hoặc mở CHAY_BAN_CHINH.cmd.
- Giữ terminal và cửa sổ Wokwi do launcher mở. Ctrl+C để dừng. Chỉ chạy một phiên.
- Khi chuyển bản chụp sang máy khác: cài Node.js phù hợp, chạy npm.cmd ci tại thư mục bản chụp, rồi npm.cmd run cooling. Cần Chrome và Internet. Không chạy bản chụp cùng lúc với bản chính vì chung thiết bị, MQTT và cổng.

## Nhiệt độ đã giảm qua MQTT chưa?

Đã kiểm chứng trong đợt nghiệm thu 27/11/2026: BOOST10 giảm DS18B20 44,5 → 40,25°C; BOOST60 giảm 40,25 → 36,5°C. Nguồn: acceptance-live-2026-11-27T10-48-27-536Z/assessment.json, boot 750a680b.

Luồng: MQTT BOOST → ESP32 tăng PWM → mô hình nhiệt ESP32 → cầu nối cập nhật thanh DS18B20 Wokwi → ESP32 đọc lại cảm biến → MQTT telemetry → dashboard.

Phải chọn MODEL và cầu nối hoạt động. MANUAL chỉ tăng PWM, không tự giảm nhiệt DS18B20. Tải HEAVY 225W có thể vẫn tăng nhiệt dù quạt 100%; ở NORMAL 50W, quạt 100% có cân bằng khoảng 36,49°C nên không phải lần BOOST nào cũng làm nhiệt giảm nếu đang dưới cân bằng.

## Trạng thái lưu Wokwi

Đã lưu đầy đủ nguồn hiện tại trong thư mục này. Chưa lưu đè bản mới lên Wokwi Cloud: kết nối điều khiển trình duyệt không hoạt động trong phiên này. Bản Cloud được ghi nhận trước đó có hash khác nguồn hiện tại. Mở link riêng chưa bảo đảm có firmware hiện tại và không tự có cầu nối; dùng launcher để chạy đúng bộ nguồn.

Nếu muốn cập nhật Cloud: trong đúng cửa sổ Wokwi có bản ds-loop-v1 do launcher mở, đăng nhập tài khoản chủ sở hữu rồi Save (hoặc Save a copy nếu phiên không có quyền ghi). Giữ đủ sketch.ino, diagram.json, libraries.txt trong firmware. Sau khi lưu, mở lại để đối chiếu nguồn. Đây là bước chưa hoàn thành tự động.

## Giới hạn nghiệm thu

Chức năng giảm nhiệt đã PASS theo bằng chứng đã lưu. Toàn bộ hệ thống vẫn NOT READY FOR DEMO theo FINAL_ACCEPTANCE_REPORT.md: ổn định 10 phút FAIL; một số mục Pause, Ctrl+C/start và chẩn đoán UNIMPLEMENTED còn BLOCKED. Việc chọn bản chính không thay đổi kết quả nghiệm thu.
