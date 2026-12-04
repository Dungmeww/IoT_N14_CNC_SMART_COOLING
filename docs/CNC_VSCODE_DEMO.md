# Demo CNC Smart Cooling trong VS Code

> Bản công khai không kèm raw log, ảnh và backup. Các đường dẫn hồ sơ ghi bằng chữ là mã tra cứu bản lưu riêng của nhóm, không phải liên kết tải file. Kết quả và giới hạn của từng phiên được giữ nguyên.

Nhóm14 · cập nhật01/12/2026. Hướng dẫn dùng các thành phần trong [bảng nghiệm thu](CNC_VSCODE_ACCEPTANCE.md). **Walkthrough đầy đủ A15 đã PASS** trên Boot `a794e110`: khởi động, BOOST10, MANUAL→MODEL/AUTO và shutdown đều có bằng chứng cùng phiên (hồ sơ lưu riêng: `wokwi-cooling/evidence/vscode-walkthrough/20261201T073715488Z/assessment.json`). Hoàn tất phạm vi bàn giao demo đã thống nhất.

## Chuẩn bị

- Dùng môi trường đã cài Node.js/dependencies, VS Code với Wokwi đã kích hoạt license và helper `C:\IoT-CNC\wokwi-cooling\.tools\vscode-sensor-helper.exe`.
- Chỉ mở một cửa sổ VS Code cho folder **`C:\IoT-CNC\wokwi-cooling\firmware`**. Dừng phiên mô phỏng và launcher cũ của đồ án trước khi chạy phiên mới.
- Giữ [wokwi.toml](../wokwi-cooling/firmware/wokwi.toml) trỏ cặp ELF/merged BIN của build **`20261130T174522363Z-553d32a8`**. Launcher sẽ xác minh hash; dùng nguyên bộ build này, không chạy lệnh sinh lại firmware để chuẩn bị demo.

## Khởi động và mở Monitor

1. Trong terminal PowerShell, chạy:

   ```powershell
   Set-Location C:\IoT-CNC
   npm.cmd run cooling:vscode
   ```

2. Chờ terminal báo **`NODE_RED_READY`** rồi **`VSCODE_WAITING`**. Launcher khởi động Node-RED/bridge, không tự mở hay Start Wokwi.
3. Trong đúng cửa sổ firmware VS Code, nhấn **F1 → Wokwi: Start Simulator**. Bấm cảm biến **DS18B20 (`ds1`)** trên mạch để mở popup nhiệt độ, giữ popup mở.
4. Chờ **`VSCODE_READY`** ở terminal. Mở **http://127.0.0.1:1882/dashboard/cnc** trên trình duyệt. Đặt cửa sổ Monitor cạnh VS Code để tab Wokwi vẫn hiển thị và chạy.
5. Chờ Monitor **ONLINE**, cảm biến **OK**, nguồn **MODEL / Tự động**, bộ điều khiển **AUTO**, tải **NORMAL_LOAD · 50 W**. Trạng thái cầu nối hợp lệ là `model sensor control` hoặc `waiting DS18B20 readback`. DS18B20 và nhiệt chip mô hình được hiển thị riêng.

Ghi Boot hiện tại từ dòng `[BOOT] id=...` trong Wokwi Serial; các dòng `[DATA]` có `boot`, `seq`, `sensor`, `chip_model`, PWM và state. Mỗi lần Start lại có Boot mới. File telemetry/heartbeat cũ trên đĩa không chứng minh phiên hiện tại đang chạy.

## Chứng minh BOOST và chuyển nguồn

1. **Trước BOOST:** giữ MODEL/AUTO, tải50 W; chờ DS khoảng45–46°C và PWM dưới255. Ghi DS18B20, nhiệt chip mô hình, PWM raw, state, Boot/seq.
2. Bấm **BOOST 10 giây** một lần trên Monitor. Chờ dòng lệnh báo **ĐƯỢC CHẤP NHẬN** và **Telemetry xác nhận**. Quan sát BOOST/PWM raw255; DS18B20 trong Wokwi và trên Monitor giảm dần. Nhiệt mô hình chỉ dùng đối chiếu.
3. Hết10 giây, xác nhận tự về **AUTO**, PWM giảm và DS tiếp tục có mẫu mới. Chụp trước–trong–sau, ghi cùng Boot/seq. Lượt đã nghiệm thu giảm45.5→41°C ở50 W; không yêu cầu demo lặp lại đúng số đó. Chờ thêm khoảng20 giây để thấy cảm biến tiếp tục cập nhật theo tải.
4. Để minh họa quyền thủ công: chọn **Thủ công / MANUAL** ở mục nguồn nhiệt độ, chờ telemetry xác nhận. Chỉnh popup ds1 về khoảng42°C, giữ khoảng8 giây và quan sát các mẫu DS mới; bridge phải nhả quyền, không kéo nhiệt trở lại. Chọn lại **Tự động / MODEL**, giữ bộ điều khiển AUTO và quan sát DS cập nhật trong khoảng15 giây. Khi đổi nguồn có thể có SENSOR_FAULT ngắn do xóa bộ lọc; chờ cảm biến OK/AUTO trước khi tiếp tục.

Không kéo thanh nhiệt khi MODEL đang điều khiển. Nếu nguồn đang MANUAL, BOOST vẫn tăng PWM nhưng bridge không tự làm thay đổi cảm biến. Với tải50 W, cần nhiệt ban đầu cao hơn khoảng36.5°C mới thấy làm mát ở full fan; nếu đang thấp, chờ AUTO làm việc theo tải.

BOOST60 và reconnect đã có bằng chứng trong bảng nghiệm thu; không cần thực hiện chúng trong walkthrough ngắn này.

## Dừng đúng phiên

1. Để nguồn MODEL, tải NORMAL_LOAD, chờ BOOST hết hạn và AUTO/cảm biến OK.
2. Nhấn **Ctrl+C tại chính terminal đang chạy `cooling:vscode`**. Nếu npm hỏi **`Terminate batch job (Y/N)?`**, nhập **Y** rồi Enter. Chờ launcher/Node-RED/bridge ngừng và terminal trả lại dấu nhắc.
3. Trong tab **Wokwi Simulator** của cửa sổ firmware, bấm **Stop the simulation**, rồi đóng riêng tab mô phỏng để giải phóng cổng Serial4000. Giữ folder/tệp cấu hình; mô phỏng được Start bằng tay nên cần dừng riêng.

Lượt A15 đầy đủ ngày01/12 ghi SIGINT tại launcher sau Ctrl+C trong terminal PowerShell thật, trả lời Y cho npm và quan sát dấu nhắc trở lại. Sau Stop/đóng tab, hai cổng, khóa và tiến trình phiên đều giải phóng; bốn Node có sẵn được giữ. Bằng chứng mới (hồ sơ lưu riêng: `wokwi-cooling/evidence/vscode-walkthrough/20261201T073715488Z/assessment.json`) xác nhận cả chức năng và shutdown PASS. Lượt đầu FAIL ở BOOST (hồ sơ lưu riêng: `wokwi-cooling/evidence/vscode-walkthrough/20261201T052725748Z/assessment.json`) vẫn giữ làm lịch sử.

## Khi chưa sẵn sàng

| Dấu hiệu | Xử lý trong đúng phiên |
|---|---|
| Chưa có `VSCODE_READY` hoặc DS không đổi khi MODEL | Kiểm tra đúng folder firmware, mô phỏng đang chạy, popup ds1 mở và tab Wokwi còn hiển thị. |
| Monitor offline, dữ liệu bị ẩn hoặc nút bị khóa | Chờ telemetry mới, xem lỗi trong terminal và Wokwi Serial; chưa bấm thêm lệnh. |
| Bấm BOOST nhưng không có dòng lệnh/ACK hoặc Serial vẫn AUTO | Không bấm liên tục để ép kết quả. Lưu thời điểm, ảnh Monitor, MQTT/Serial rồi dừng đúng phiên; cần xác định sự kiện bấm có tới Node-RED trước khi sửa firmware. |
| Báo owner/port bận hoặc đã có ESP32 phát telemetry | Dừng đúng launcher/mô phỏng cũ của đồ án rồi mới thử lại; không mở thêm phiên và không xóa lock khi chủ sở hữu còn chạy. |
| Báo hash/build/flow khác | Dừng ở thông báo đó và đối chiếu checkpoint (hồ sơ lưu riêng: `docs/cooling-progress.md`); không thay bộ build hoặc ghi đè runtime để vượt kiểm tra. |

Nhánh này giữ nguyên broker/topic/payload. Không Save Wokwi Cloud, không đóng hàng loạt Node.js/trình duyệt và không thay số DS bằng số mô hình để có kết quả đẹp.
