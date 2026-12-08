# Thông báo Telegram cho CNC Smart Cooling Local

Node-RED gửi cảnh báo từ dữ liệu đã xác minh và nhận lệnh điều khiển từ chat riêng đã cấu hình. Các lệnh dùng chung bộ xử lý MQTT, ACK và telemetry với Monitor.

## Điều khiển từ Telegram

- `/status` trả về nhiệt độ DS18B20, PWM, chế độ, tải nhiệt, trạng thái cầu nối và Boot hiện tại.
- `/boost 10` hoặc `/boost` đặt quạt 100% trong 10 giây. `/boost 60` chọn 60 giây.
- `/auto` hủy BOOST và đưa quạt về điều khiển tự động. Khi bảo vệ quá nhiệt/cảm biến còn hiệu lực, ESP32 tiếp tục áp dụng PWM bảo vệ.

Chỉ chat riêng và người gửi trùng tài khoản đã cấu hình được điều khiển. Lệnh cũ quá 30 giây hoặc gửi trước phiên nhận hiện tại bị từ chối. Con trỏ cập nhật Telegram được lưu trong runtime private trước khi phát lệnh để tránh chạy lại sau khởi động. Khi ESP32 offline hoặc telemetry quá hạn, bot trả lời trạng thái và từ chối phát lệnh điều khiển.

Tuổi lệnh được đối chiếu với thời gian trong phản hồi HTTPS của Telegram. Bản sửa ngày 09/12/2026 xử lý đồng hồ Windows lệch khiến lệnh mới bị báo cũ. Kiểm thử gồm đồng hồ máy tính nhanh/chậm một giờ và chậm 7 giây, đồng thời tiếp tục từ chối lệnh thực sự quá hạn.

Bot phân biệt đã gửi, ACK và telemetry xác nhận thực thi cùng mã lệnh/Boot. Khi BOOST kết thúc, bot báo nhiệt độ đầu và cuối từ telemetry thực. Gửi `/auto` để chuyển về tự động trong lúc BOOST. Cần bật Wokwi và mở popup ds1 để mô hình nhiệt được cập nhật.

## Nhập Bot Token một lần trên máy

Đóng phiên CNC Smart Cooling đang chạy. Mở PowerShell trên máy này và chạy:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\IoT-CNC\wokwi-cooling\scripts\telegram-token.ps1 -Mode Set
```

Nhập Bot Token trực tiếp ở lời nhắc; ký tự sẽ không hiện trên màn hình. Công cụ chỉ báo `TELEGRAM_TOKEN_CONFIGURED` khi lưu thành công. Token được mã hóa bằng DPAPI tại `%LOCALAPPDATA%\IoT-CNC\profiles\local\telegram-token.dpapi`, bên ngoài source và chỉ tài khoản Windows hiện tại cùng SYSTEM được đọc. Không dán token vào chat, flow, URL trình duyệt hoặc GitHub.

Sau đó mở shortcut **CNC Smart Cooling** như thường lệ. Node-RED Local tự nạp token ở lần khởi động mới. Chat nhận thông báo là chat đã cấu hình của Nhóm 14; bot phải được người nhận mở cuộc trò chuyện trước.

## Khi trình bày

- Nhiệt độ DS18B20 hợp lệ, còn mới đạt **60°C**: báo nóng một lần, cùng mốc OVERHEAT của firmware. Xuống **57°C**: báo bình thường. Không thay đổi firmware hoặc cách điều khiển quạt.
- ESP32 mất kết nối hoặc telemetry quá hạn: báo một lần cho đợt đó. Hai mẫu mới liên tiếp cùng phiên thì báo phục hồi.
- BOOST: chỉ báo khi ESP32 trả **ACK accepted** đúng UUID và Boot; tin nhắn ghi thời lượng thực. Bấm nút nhưng chưa có ACK thì không báo.

Lỗi mạng/Telegram được giới hạn trong nhánh thông báo với timeout 5 giây. Cảnh báo nóng/mất kết nối có cooldown 60 giây. Không có Bot Token thì ba thông báo không được gửi; hệ thống MQTT Local vẫn chạy như trước. Việc gửi tin thật chỉ được đánh dấu đạt khi đã quan sát phản hồi từ Telegram và tin đến đúng chat.

## Kết quả gửi tin đã kiểm chứng — 05/12/2026

Đã cấp token private trên máy demo và kiểm bằng Node-RED cô lập, chạy module thông báo hiện hành với dữ liệu giả lập. Cả 5 tin (nóng, bình thường, offline, online, BOOST10 ACK) có HTTP 200, `ok=true`, Chat ID đúng `9261430046`; người nhận xác nhận đủ 5 tin, không trùng. Các tin thử có nhãn “KIỂM THỬ GIẢ LẬP”.

Kiểm lặp nhiệt, LWT/timeout và UUID không phát thêm tin; cảm biến lỗi và BOOST chưa ACK không phát tin. Đây là kiểm thử gửi Telegram thật bằng sự kiện giả lập, chưa phải thử tạo quá nhiệt/mất kết nối/BOOST trên firmware đang chạy. Node-RED thử nghiệm đã dừng; không mở MQTT, Wokwi hoặc CNC Monitor trong lượt này.

Kiểm tiếp với Wokwi thật, Boot `11385da2`: một lần BOOST10 có ACK accepted sau 271 ms, PWM 133→255, DS18B20 45,5→43°C và tự về AUTO. Nhánh Telegram báo gửi thành công; người nhận xác nhận đúng một tin BOOST10 khớp Boot. Cảnh báo nóng và mất/phục hồi kết nối trên firmware thật chưa thử trong phiên này; kết quả của hai nhóm đó vẫn thuộc phép thử sự kiện giả lập nêu trên.

Bản shutdown mới đã kiểm riêng trên Boot `af3a06b2`: Ctrl+C → runner dừng → chờ Stop/đóng Wokwi → Node-RED/broker tự dừng, tất cả exit0, cổng và khóa sạch. Xem [hướng dẫn dừng Local](CNC_MQTT_LOCAL_DEMO.md#dừng-sạch). Raw log, token và cấu hình private được lưu riêng trên máy demo, không đưa lên repository.

Nếu cửa sổ nhập từng báo lỗi nạp lệnh mã hóa, dùng bản `telegram-token.ps1` hiện hành: script nạp trực tiếp module Security đi kèm Windows PowerShell, không phụ thuộc PSModulePath kế thừa từ ứng dụng.

## Đồng bộ mốc OVERHEAT — 05/12/2026

Mốc Telegram hiện hành là **cảnh báo từ 60°C, phục hồi khi xuống 57°C**, cùng hai mốc của firmware. Đã kiểm biên 59,99/60°C và 57,01/57°C, dữ liệu lỗi/cũ và chống trùng: 6 kiểm thử offline PASS. Node-RED cô lập gửi thật hai tin giả lập ở 60°C và 57°C, HTTP 200/`ok=true`/đúng chat; người nhận xác nhận đủ hai tin, không trùng. Đây là bước thử sự kiện giả lập ban đầu; kết quả trên firmware Wokwi được ghi ở mục tiếp theo.

Chỉ node Telegram được cập nhật trong phiên Local đang chạy; dây nối/node khác, credential mã hóa, firmware ghim, sensor bridge và logic điều khiển giữ nguyên. Phiên đang có được bảo toàn; Node-RED thử nghiệm cô lập đã dừng.

## Kiểm Telegram 60°C/57°C trên firmware Wokwi — bản chính

Ngày 05/12/2026, sử dụng phiên Wokwi đã có trên Boot `1c985933`. Sau khi mô phỏng tiếp tục chạy và có telemetry mới, chọn **Tự chỉnh nhiệt độ (MANUAL)** trên CNC Monitor, chờ ACK/CONFIRMED và bridge nhả quyền ghi ds1. Chỉnh ds1 qua hai mốc; dữ liệu kiểm là số ESP32 đọc từ DS18B20 trong Wokwi, không phải telemetry giả lập hoặc nhiệt độ mô hình chip.

| Mục kiểm | Bằng chứng đã đối chiếu | Kết quả |
|---|---|---|
| Cảnh báo từ 60°C | Serial seq294 và MQTT cùng Boot: sensor_ok=true, DS18B20=60°C, OVERHEAT, PWM255; node Telegram báo gửi thành công; người nhận xác nhận có tin cảnh báo 60°C | PASS |
| Phục hồi ở 57°C | Serial seq441 và MQTT cùng Boot: DS18B20=57°C, AUTO; node Telegram báo gửi thành công; người nhận xác nhận có tin bình thường | PASS |
| Không gửi lặp trong đợt thử | Hai sự kiện gửi Telegram trong khoảng 60→57°C; giữ 60°C không phát thêm cảnh báo nóng | PASS |
| Dừng hệ thống | Ctrl+C một lần → runner0 → Stop/đóng riêng Wokwi → Node-RED0/broker0 → STOPPED; console host/owner đều0, không force-kill, cổng1882/1883/4000 và khóa sạch | PASS |

Kết quả này đã được người dùng chốt làm bản chính. Hồ sơ raw lưu riêng trên máy nhóm: `logs/telegram-wokwi-thresholds/20261205T021022270Z/assessment.json`, `threshold-proof.json`, `native-exit.json`, `after.json`. Đây là mã tra cứu, không phải các file được đưa lên GitHub. Các FAIL trước vẫn được giữ trong hồ sơ lịch sử.

Lần sau trên máy demo đã cấu hình: **mở CNC Smart Cooling → đăng nhập cnc_server → Start Wokwi → mở popup ds1 → chờ LOCAL_MAIN_READY**. Giữ popup mở; nguồn tự động dùng cho demo làm mát thông thường. Telegram tự hoạt động khi token private và Internet sẵn sàng. Muốn thử lại hai mốc bằng tay, chọn MANUAL và chờ xác nhận trước khi chỉnh ds1. Mất/phục hồi kết nối Telegram vẫn có bằng chứng từ phép thử sự kiện giả lập riêng; phiên này không thử reconnect hoặc toàn bộ hồi quy.
