# CNC Smart Cooling — Nhóm 14

Hệ thống giám sát nhiệt độ và điều khiển làm mát CNC trên ESP32 mô phỏng trong **Wokwi VS Code**, dùng **Mosquitto Local**, Node-RED và CNC Monitor. Số đo điều khiển là DS18B20 do ESP32 đọc lại; nhiệt độ tính toán của mô hình được phân biệt riêng.

Kết quả thuộc môi trường mô phỏng Wokwi, chưa phải phép đo trên máy CNC vật lý.

## Khởi động trên máy demo đã cấu hình

Mở shortcut **CNC Smart Cooling** trên Desktop và nhập mật khẩu **cnc_server**; không cần bật Mosquitto riêng. Shortcut hiện chạy Node trực tiếp và đã kiểm khởi động/shutdown trên máy demo. Launcher mở Node-RED và CNC Monitor ngay khi Node-RED sẵn sàng. Tại đúng cửa sổ firmware Local, chọn **Wokwi: Start Simulator** rồi bấm **DS18B20 ds1** để mở popup. Giữ mô phỏng và popup hiển thị; chờ **LOCAL_MAIN_READY** xác nhận readback cùng Boot trước khi điều khiển.

Cửa sổ **Mosquitto Local - BOOST / ACK / telemetry** tự mở sau khi đăng nhập thành công, hiển thị log broker và các bản tin thật. Đóng riêng cửa sổ log vẫn giữ máy chạy; dừng launcher sẽ đóng cả bộ quan sát. Xem [hướng dẫn bản Local](docs/CNC_MQTT_LOCAL_DEMO.md).

**Bản chính đã chốt ngày 05/12/2026** gồm Telegram tự chạy khi token private đã được cấu hình và máy có Internet: cảnh báo DS18B20 từ **60°C**, phục hồi khi xuống **57°C**, thông báo BOOST sau ACK và mất/phục hồi kết nối. Không cần nhập lại Bot Token mỗi lần mở shortcut.

- [CNC Monitor](http://127.0.0.1:1882/dashboard/cnc): số đo, mô hình máy, biểu đồ và các nút điều khiển.
- [CNC Demo](http://127.0.0.1:1882/cnc-demo/): trang trình bày chỉ quan sát, dùng cùng dữ liệu của Monitor.
- [Hướng dẫn Local, dừng sạch và rollback](docs/CNC_MQTT_LOCAL_DEMO.md#khởi-động-gọn-một-lệnh).
- [Cấu hình cảnh báo Telegram](docs/CNC_TELEGRAM_SETUP.md): nhập Bot Token trên máy, ngoài source.

Các địa chỉ trên chỉ hoạt động khi Node-RED Local đã chạy trên máy đang mở trình duyệt. Cổng 1882 dùng cho giao diện, 1883 cho MQTT loopback, 4000 cho Serial RFC2217. `C:\IoT-CNC` là vị trí của máy demo đã kiểm chứng.

**Dừng:** Ctrl+C một lần tại launcher, chờ runner dừng, Stop simulation và đóng riêng tab Wokwi, rồi chờ **LOCAL_MAIN_STOPPED**. Launcher dừng tiếp Node-RED và broker do nó tạo. Quy trình ba terminal và kiểm log private được mô tả trong hướng dẫn Local.

## Phân biệt source công khai với môi trường đã cài

Clone repository chỉ cung cấp source và cấu hình không có mật khẩu. Để chạy Local, máy cần Mosquitto, VS Code/Wokwi đã kích hoạt, đường mạng `host.wokwi.internal`, helper native, private profile/credential của đúng Windows user và build Local hợp lệ theo pin hiện có. Những tài nguyên này không được đưa vào Git.

[DEPENDENCIES.md](DEPENDENCIES.md) phân biệt phụ thuộc npm, công cụ mô phỏng và phần cần chuẩn bị riêng. Hướng dẫn demo áp dụng cho **máy đã được cấp môi trường Local**; repository hiện chưa có quy trình tự động cấp credential/build cho một máy mới. Không chép password file, DPAPI, header chứa mật khẩu hoặc ELF/BIN Local vào source để thay bước chuẩn bị.

## Kết quả đã ghi nhận và giới hạn

- [Nghiệm thu MQTT Local](docs/CNC_MQTT_LOCAL_ACCEPTANCE.md): **21 PASS chức năng/IPC + D01 PASS**, tổng **22 PASS, 0 FAIL, 0 NOT TESTED** trong hai bảng bắt buộc.
- D01 ngày 03/12/2026, Boot `394a7ebf`: một lần bấm BOOST10, ACK trong **208 ms**, PWM **133→255**, DS18B20 **45,5→41°C**, tự về AUTO và shutdown đúng thứ tự. Nguồn sinh nhiệt **50 W**. Raw log/ảnh của phiên được lưu riêng, không kèm repository.
- [Nghiệm thu VS Code/HiveMQ](docs/CNC_VSCODE_ACCEPTANCE.md): **15 PASS, 0 FAIL, 0 NOT TESTED**, A15 PASS trên Boot `a794e110`. Đây là bộ kết quả riêng, không thay cho Local.
- [Telegram trên firmware Wokwi](docs/CNC_TELEGRAM_SETUP.md#kiểm-telegram-60c57c-trên-firmware-wokwi--bản-chính): Boot `1c985933`, ds1 chỉnh trong MANUAL, Serial/MQTT xác nhận **60°C → OVERHEAT**, **57°C → AUTO**; người nhận xác nhận tin nóng và phục hồi, không ghi nhận gửi lặp khi giữ 60°C. Shutdown cùng phiên đạt **STOPPED**, các tiến trình thoát0, cổng/khóa sạch. Đây là kết quả kiểm riêng Telegram và shutdown, không phải chạy lại toàn bộ 22 mục Local.

MANUAL và reconnect Local có bằng chứng từ các phiên riêng, chưa chạy lại trên helper mới trong D01. Chưa kiểm live rollback; TCP 1883 chưa có TLS. Các FAIL lịch sử và mục NOT TESTED mở rộng được giữ trong tài liệu nghiệm thu. Bố cục giao diện được cập nhật sau D01 không tự tạo thêm kết quả kiểm thử chức năng.

## Tài liệu và source chính

| Nội dung | Vị trí |
|---|---|
| Chạy, dừng và rollback MQTT Local | [Hướng dẫn demo Local](docs/CNC_MQTT_LOCAL_DEMO.md) |
| Kết quả và phạm vi Local | [Bảng nghiệm thu Local](docs/CNC_MQTT_LOCAL_ACCEPTANCE.md) |
| Nhánh VS Code/HiveMQ để rollback | [Hướng dẫn VS Code](docs/CNC_VSCODE_DEMO.md) |
| Firmware gốc và sinh ra | [Reference](wokwi-cooling/reference/sketch.ino), [firmware](wokwi-cooling/firmware/sketch.ino) |
| Giao diện và xử lý dữ liệu | [Dashboard](wokwi-cooling/node-red/dashboard.vue), [engine](wokwi-cooling/node-red/engine.js) |
| Launcher và bridge | [Local main](wokwi-cooling/scripts/local-main.cjs), [adapter](wokwi-cooling/scripts/vscode-session.cjs) |
| Profile không chứa mật khẩu | [Local](wokwi-cooling/profiles/local.json), [build được chọn](wokwi-cooling/profiles/local-main.json) |

**Hồ sơ lưu riêng:** đường dẫn evidence, log, ảnh và backup ghi bằng chữ trong tài liệu là mã tra cứu bản gốc trên máy nhóm, không phải tệp đính kèm GitHub. Metadata pin build HiveMQ được giữ để đối chiếu; nó không bao gồm binary/toolchain hoặc build private Local. Không coi các bản tổng hợp là raw log đi kèm.

## Mã nguồn hiện tại

Firmware ESP32 và phần xử lý Node-RED/Telegram dùng tên hàm tiếng Việt không dấu. Mã tự viết ngoài giao diện đã có chú thích tiếng Việt, gồm launcher, MQTT, công cụ biên dịch, helper và bộ kiểm thử. Các hàm bắt buộc như `setup()`/`loop()`, API thư viện, tên trường JSON và lệnh MQTT giữ nguyên để tương thích. [Bảng đối chiếu tên hàm và phạm vi chú thích](docs/TEN_HAM_TIENG_VIET.md).

Demo Node.js cũ trong `smart-cooling` và các bản sao đã ngừng dùng đã được dọn. Khởi động bản chính bằng shortcut **CNC Smart Cooling** hoặc `npm.cmd run cooling:local`. `src` và `scripts/build.js` vẫn cung cấp sơ đồ flow nền cho bộ dựng Monitor hiện tại. Các báo cáo nghiệm thu được giữ làm tài liệu tham khảo lịch sử.
