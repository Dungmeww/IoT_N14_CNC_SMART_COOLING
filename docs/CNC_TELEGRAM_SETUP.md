# Thông báo Telegram cho CNC Smart Cooling Local

Nhánh Telegram của Node-RED chỉ đọc dữ liệu đã xác minh từ CNC Monitor. Nhánh này không gửi lệnh MQTT và không ảnh hưởng việc điều khiển khi Telegram lỗi.

## Nhập Bot Token một lần trên máy

Đóng phiên CNC Smart Cooling đang chạy. Mở PowerShell trên máy này và chạy:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\IoT-CNC\wokwi-cooling\scripts\telegram-token.ps1 -Mode Set
```

Nhập Bot Token trực tiếp ở lời nhắc; ký tự sẽ không hiện trên màn hình. Công cụ chỉ báo `TELEGRAM_TOKEN_CONFIGURED` khi lưu thành công. Token được mã hóa bằng DPAPI tại `%LOCALAPPDATA%\IoT-CNC\profiles\local\telegram-token.dpapi`, bên ngoài source và chỉ tài khoản Windows hiện tại cùng SYSTEM được đọc. Không dán token vào chat, flow, URL trình duyệt hoặc GitHub.

Sau đó mở shortcut **CNC Smart Cooling** như thường lệ. Node-RED Local tự nạp token ở lần khởi động mới. Chat nhận thông báo là chat đã cấu hình của Nhóm 14; bot phải được người nhận mở cuộc trò chuyện trước.

## Khi trình bày

- Nhiệt độ DS18B20 hợp lệ, còn mới đạt **70°C**: báo nóng một lần. Xuống **65°C**: báo bình thường.
- ESP32 mất kết nối hoặc telemetry quá hạn: báo một lần cho đợt đó. Hai mẫu mới liên tiếp cùng phiên thì báo phục hồi.
- BOOST: chỉ báo khi ESP32 trả **ACK accepted** đúng UUID và Boot; tin nhắn ghi thời lượng thực. Bấm nút nhưng chưa có ACK thì không báo.

Lỗi mạng/Telegram được giới hạn trong nhánh thông báo với timeout 5 giây. Cảnh báo nóng/mất kết nối có cooldown 60 giây. Không có Bot Token thì ba thông báo không được gửi; hệ thống MQTT Local vẫn chạy như trước. Việc gửi tin thật chỉ được đánh dấu đạt khi đã quan sát phản hồi từ Telegram và tin đến đúng chat.

## Kết quả gửi tin đã kiểm chứng — 05/12/2026

Đã cấp token private trên máy demo và kiểm bằng Node-RED cô lập, chạy module thông báo hiện hành với dữ liệu giả lập. Cả 5 tin (nóng, bình thường, offline, online, BOOST10 ACK) có HTTP 200, `ok=true`, Chat ID đúng `9261430046`; người nhận xác nhận đủ 5 tin, không trùng. Các tin thử có nhãn “KIỂM THỬ GIẢ LẬP”.

Kiểm lặp nhiệt, LWT/timeout và UUID không phát thêm tin; cảm biến lỗi và BOOST chưa ACK không phát tin. Đây là kiểm thử gửi Telegram thật bằng sự kiện giả lập, chưa phải thử tạo quá nhiệt/mất kết nối/BOOST trên firmware đang chạy. Node-RED thử nghiệm đã dừng; không mở MQTT, Wokwi hoặc CNC Monitor trong lượt này.

Kiểm tiếp với Wokwi thật, Boot `11385da2`: một lần BOOST10 có ACK accepted sau 271 ms, PWM 133→255, DS18B20 45,5→43°C và tự về AUTO. Nhánh Telegram báo gửi thành công; người nhận xác nhận đúng một tin BOOST10 khớp Boot. Cảnh báo nóng và mất/phục hồi kết nối trên firmware thật chưa thử trong phiên này; kết quả của hai nhóm đó vẫn thuộc phép thử sự kiện giả lập nêu trên.

Bản shutdown mới đã kiểm riêng trên Boot `af3a06b2`: Ctrl+C → runner dừng → chờ Stop/đóng Wokwi → Node-RED/broker tự dừng, tất cả exit0, cổng và khóa sạch. Xem [hướng dẫn dừng Local](CNC_MQTT_LOCAL_DEMO.md#dừng-sạch). Raw log, token và cấu hình private được lưu riêng trên máy demo, không đưa lên repository.

Nếu cửa sổ nhập từng báo lỗi nạp lệnh mã hóa, dùng bản `telegram-token.ps1` hiện hành: script nạp trực tiếp module Security đi kèm Windows PowerShell, không phụ thuộc PSModulePath kế thừa từ ứng dụng.
