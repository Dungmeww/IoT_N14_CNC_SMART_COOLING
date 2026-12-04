# Phụ thuộc và điều kiện chạy

Môi trường npm đã được ghi nhận: Windows x64, Node.js **22.22.0**, npm **10.9.4**. Các phiên bản dưới đây theo manifest/lockfile và hồ sơ kiểm thử của đồ án, không phải đề xuất tự nâng cấp.

## Gói npm

| Gói | Phiên bản khóa | Mục đích |
|---|---|---|
| node-red | 5.0.8 | Runtime/editor, các node MQTT, Function, file và status |
| @flowfuse/node-red-dashboard | 1.33.0 | Dashboard 2.0, ui-template/Vue/Vuetify |
| mqtt | 5.15.1 | Trao đổi MQTT, probe và kiểm thử |
| aedes | 0.51.3 | Dev dependency: broker riêng cho kiểm thử dữ liệu giả |
| playwright | 1.56.1 | Dev dependency: kiểm thử giao diện/trình duyệt |

`package-lock.json` khóa cả phụ thuộc gián tiếp. `crypto` có sẵn trong Node.js. Không cài dashboard Angular cũ hoặc gói crypto riêng.

Tại thư mục source, cài lại đúng lockfile bằng:

```powershell
npm.cmd ci --cache .npm-cache
```

Lệnh này cài dependencies npm, không cài Mosquitto, Wokwi, helper, credential hoặc firmware Local. Không chạy lại cài đặt khi chỉ cần mở demo trên máy đã chuẩn bị.

## MQTT Local trên máy demo

| Thành phần | Điều kiện |
|---|---|
| Mosquitto | Bản đã kiểm chứng 2.1.4, config loopback `127.0.0.1:1883`, `allow_anonymous false`, password file và ACL riêng |
| Tài khoản MQTT | `cnc_esp32` cho ESP32 và `cnc_server` cho phía máy chủ; mật khẩu không nằm trong repository |
| VS Code và Wokwi | Workspace Trusted, extension/license đã kích hoạt và đường mạng tới broker Windows đã được xác minh |
| Địa chỉ broker | Windows dùng `127.0.0.1:1883`; ESP32 Wokwi dùng `host.wokwi.internal:1883` qua cơ chế mạng đã chuẩn bị |
| Helper native | Source C# và script build có trong `wokwi-cooling/scripts`; executable `.tools/vscode-sensor-helper.exe` giữ ngoài Git |
| Private profile/build | DPAPI của đúng Windows user, thư mục được bảo vệ user+SYSTEM và cặp ELF/BIN/manifest Local hợp lệ theo build đã chọn |

Private profile, password file, ACL đang dùng, log và build Local nằm dưới `%LOCALAPPDATA%\IoT-CNC`, ngoài source. Header/ELF/BIN Local có thể chứa credential nên không công khai. Không copy tài nguyên private vào repository, không tắt xác thực hoặc nới ACL để bù phần chuẩn bị còn thiếu.

Clone mới chỉ có source và descriptor không secret. Repository chưa có quy trình tự động cấp trọn bộ môi trường Local cho một máy mới. Hướng dẫn [demo Local](docs/CNC_MQTT_LOCAL_DEMO.md) áp dụng khi các điều kiện trên đã có; một lệnh khởi động không tự tạo chúng. TCP 1883 hiện chưa mã hóa TLS, phạm vi sử dụng là loopback/gateway tin cậy.

## Công cụ build firmware và nhánh kiểm thử

Nếu cần build firmware mới, bộ công cụ đã ghim của dự án gồm Arduino CLI 1.3.1, ESP32 core 3.0.7, OneWire 2.3.8, DallasTemperature 4.0.4, PubSubClient 2.8 và ArduinoJson 7.3.1. Toolchain đã cài được giữ trên máy; không thuộc dependencies npm và không được đưa vào Git. Demo trên máy có build hợp lệ dùng nguyên artifact đã xác minh, không yêu cầu rebuild.

Nhánh laptop `npm.cmd run demo` dùng mô phỏng Node.js và broker riêng, khác với Wokwi/Mosquitto Local. Các hướng dẫn lịch sử nói không cần Mosquitto chỉ áp dụng cho nhánh tương ứng, không áp dụng cho MQTT Local.

Các bài kiểm thử trình duyệt dùng Chrome ở vị trí được script hỗ trợ, mặc định `C:\Program Files\Google\Chrome\Application\chrome.exe`. Không dùng profile đang đăng nhập của người dùng làm thư mục kiểm thử. Python không phải thành phần runtime MQTT Local.

Các lệnh cài đặt hoặc build trong tài liệu chỉ là hướng dẫn, không có nghĩa chúng đã được chạy lại trên một máy mới. Bảng kết quả theo phiên ở [nghiệm thu Local](docs/CNC_MQTT_LOCAL_ACCEPTANCE.md) và [nghiệm thu VS Code/HiveMQ](docs/CNC_VSCODE_ACCEPTANCE.md) được giữ riêng.
