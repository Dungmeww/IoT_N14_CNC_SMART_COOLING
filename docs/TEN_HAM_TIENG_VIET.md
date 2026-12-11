# Tên hàm và chú thích của bản chính

Tên hàm tiếng Việt áp dụng cho firmware ESP32 và phần xử lý Node-RED/Telegram. Chú thích tiếng Việt đã được mở rộng cho mã tự viết ngoài phần giao diện: launcher, MQTT, công cụ biên dịch, helper Windows, bộ kiểm thử và script tổng hợp báo cáo. Hàm bắt buộc `setup()`/`loop()`, API thư viện, topic MQTT, tên lệnh và trường dữ liệu JSON vẫn theo giao thức hiện hành.

| Tên trước | Tên hiện tại | Công việc |
|---|---|---|
| `sample` | `nhanMau` | Nhận số đo DS18B20 và lọc nhiệt |
| `setBoost` | `batBoost` | Bật quạt tối đa theo thời lượng |
| `setAuto` | `chuyenTuDong` | Hủy BOOST, về tự động |
| `remaining` | `thoiGianBoostConLai` | Tính thời gian BOOST còn lại |
| `update` | `capNhatDieuKhien` | Chọn trạng thái và PWM |
| `mqttCallback` | `nhanLenhMqtt` | Kiểm tra lệnh MQTT |
| `networkTask` | `tacVuMang` | Chạy Wi-Fi và MQTT |
| `writeFan` | `ghiQuat` | Áp dụng PWM quạt |
| `writeBuzzerTone` | `ghiTanSoCoi` | Đặt tần số còi |
| `setupBuzzer` | `khoiTaoCoi` | Khởi tạo còi |
| `updateBuzzer` | `capNhatCoi` | Cập nhật nhịp cảnh báo |
| `step` | `capNhatNhiet` | Tích phân mô hình nhiệt |
| `setHeat` | `datCongSuatNhiet` | Đặt công suất nguồn nhiệt |
| `setLoad` | `chonTai` | Chọn tải CNC |
| `record` | `ghiSuKien` | Lưu lịch sử và log |
| `fresh` | `duLieuConMoi` | Kiểm tuổi và độ tin cậy của dữ liệu |
| `send` | `guiLenh` | Tạo lệnh MQTT có UUID và Boot |
| `decode` | `giaiMa` | Đọc JSON và kiểm mã thiết bị |
| `number` | `laSoTrongKhoang` | Kiểm số hữu hạn trong dải |
| `api` | `goiApiTelegram` | Gọi HTTPS Telegram |
| `reply` | `traLoi` | Gửi kết quả về tài khoản đã cấu hình |
| `status` | `taoNoiDungTrangThai` | Soạn câu trả lời `/status` |

`duLieuConMoi` được dùng độc lập ở engine và Telegram, tương ứng hai hàm `fresh` trước đây. Tổng cộng đổi tên 23 khai báo hàm.

Nguồn chỉnh sửa nằm tại `wokwi-cooling/reference/sketch.ino`, `wokwi-cooling/firmware/thermal-model.h` và `wokwi-cooling/node-red/{engine,extension,telegram-control,telegram-alerts}.js`. Bộ dựng firmware tái tạo `wokwi-cooling/firmware/sketch.ino`, giữ tên hàm và chú thích; bản Local được biên dịch riêng ngoài repository. Không sửa các thư viện trong `node_modules` hoặc toolchain Arduino.

Các bản sao cũ và demo Node.js `smart-cooling` đã được dọn. Giữ `src` và `scripts/build.js` vì bộ dựng flow Monitor vẫn đọc hai tệp nguồn nền tại đây. Một build Local cũ vẫn được giữ do Windows báo đang sử dụng; launcher đã chọn build Local mới.

Theo yêu cầu mở rộng ngày 11/12/2026, giữ nguyên các tệp giao diện `src/dashboard.vue`, `wokwi-cooling/node-red/dashboard.vue`, thư mục `wokwi-cooling/node-red/demo` và bộ dựng giao diện `build-dashboard.cjs`. Các tệp kiểm thử giao diện vẫn có chú thích vì chúng thuộc bộ kiểm thử.

Chú thích được đặt bên phải các dòng lệnh JavaScript, PowerShell, C# và Python. Tệp `.cmd` dùng dòng `rem` riêng. Các dòng PowerShell kết thúc bằng dấu nối lệnh phải giữ dấu đó ở cuối dòng. Nội dung chuỗi nhiều dòng, biểu thức chính quy và nguồn nhúng trong chuỗi được giữ nguyên; lời giải thích nằm tại câu lệnh chứa chúng. Không chèn chú thích vào JSON, thư viện cài sẵn hoặc các bản nguồn đối chiếu cố định trong `reference/cloud-baselines`.

Phần mở rộng chỉ thêm chú thích. Hai bài kiểm cũ được cập nhật riêng: kiểm đúng tên phần tử Monitor hiện tại và xác minh build Local mà launcher chính sử dụng. Lượt kiểm tự động: 153 PASS, 0 FAIL, 33 SKIP do chưa bật điều kiện thực nghiệm riêng; bài staging trong ảnh được kiểm bổ sung ở chế độ thật và đạt 4/4. Helper C# được biên dịch lại thành công; chưa chạy lại toàn bộ demo Wokwi trực tiếp trong lượt này.

Khởi động bằng shortcut **CNC Smart Cooling** như trước. Những thay đổi tên hàm/chú thích không đổi ngưỡng 60°C/57°C, thời hạn dữ liệu, chống lặp lệnh hay điều kiện xác nhận ACK/telemetry.
