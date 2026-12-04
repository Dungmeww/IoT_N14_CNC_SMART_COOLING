# CNC Smart Cooling — bàn giao vòng DS18B20

Cập nhật 27/11/2026. Đã triển khai source cục bộ; **chưa nghiệm thu tích hợp và chưa xác nhận runtime đang chạy bản mới**. Không dùng các báo cáo PASS cũ để kết luận bản này đã được nghiệm thu.

## Khởi chạy và dừng

Trong PowerShell:

```powershell
Set-Location C:\IoT-CNC
npm.cmd run cooling
```

Launcher kiểm tra khóa sở hữu, cổng 1882 và simulator cũ trên 3001; không dừng ứng dụng khác. Nó sinh firmware và flow từ source hiện hành, ghi `wokwi-cooling/runtime/build-manifest.json`, khởi chạy Node-RED và chỉ mở Wokwi khi flow đang chạy khớp source. Launcher Wokwi nghe telemetry trong 3 giây trước khi mở để phát hiện nguồn đang hoạt động; sau đó kiểm tra SHA256 của ba file vừa nạp trong editor chưa lưu. Chỉ một tiến trình mở Wokwi/cầu nối được giữ khóa `wokwi-session.lock`.

Nếu cổng bận hoặc phát hiện thiết bị đang phát telemetry: dừng terminal/phiên Wokwi cũ của đồ án rồi chạy lại. Không xóa khóa khi chủ sở hữu còn chạy. Khóa của PID đã kết thúc được launcher thu hồi; nếu không kiểm tra được PID, launcher từ chối chạy trùng. Một phiên Wokwi khác đang tạm dừng không thể được phát hiện chỉ qua MQTT; không tự mở hoặc Resume thêm phiên cùng thiết bị.

URL:

- Dashboard: http://127.0.0.1:1882/dashboard/cnc
- Editor Node-RED: http://127.0.0.1:1882/
- Wokwi: https://wokwi.com/projects/479060655043772417 — dùng cửa sổ launcher mở để có firmware cục bộ và cầu nối.

Giữ terminal và cửa sổ Wokwi mở. Chờ `NODE_RED_READY`, rồi `WOKWI_READY`. **Ctrl+C trong terminal `cooling`** để dừng Node-RED, phiên Chrome/Wokwi và cầu nối do launcher đó tạo. Đóng cửa sổ Wokwi của launcher cũng khiến launcher tổng dừng các thành phần của nó. Không tác động đến Chrome/Node.js khác.

Có thể giữ cách chạy hai terminal:

```powershell
npm.cmd run wokwi
# Terminal khác, sau khi Node-RED sẵn sàng:
npm.cmd run wokwi:open
```

Với cách hai terminal, Ctrl+C tại cả hai terminal. Không chạy đồng thời với `cooling`.

`CHROME_PATH` có thể trỏ đến Chrome cài ở vị trí khác. Không cần đổi broker, topic, device, firewall hay cấu hình Windows. Môi trường chạy cần cho phép kết nối localhost và Internet; nếu không xác minh được simulator cũ hoặc cổng, launcher dừng có thông báo.

## Tự động và chỉnh tay

- **MODEL / Tự động:** một mô hình nhiệt duy nhất trên ESP32 sinh `chip_temperature`. Cầu nối chỉ đặt giá trị này vào thanh nhiệt DS18B20 trong chính cửa sổ Wokwi của launcher. ESP32 đọc lại qua `sensors.getTempCByIndex(0)` rồi mới phát `temperature`, `filtered`, `ds18b20_temperature`. Dashboard lấy những trường đọc cảm biến đó làm nhiệt điều khiển.
- **MANUAL / Thủ công:** chọn mục Thủ công trên dashboard, chờ cột Thực thi báo telemetry xác nhận và `sensor_drive=MANUAL`, rồi bấm DS18B20 để kéo thanh nhiệt. Cầu nối nhả điều khiển; mô hình ngừng tích phân. BOOST vẫn tăng PWM nhưng không tự kéo thanh nhiệt trong chế độ này.
- Chuyển lại MODEL sẽ khởi tạo mô hình từ số DS18B20 vừa đọc, giữ latch OVERHEAT và trạng thái BOOST, đặt lại bộ lọc và chờ hai khung telemetry mới. Chờ telemetry phản ánh nhiệt đã chỉnh tay trước khi bật MODEL.
- Khởi động thẳng chế độ thủ công: `npm.cmd run cooling:manual`, hoặc `npm.cmd run wokwi:open -- --manual` khi đã chạy Node-RED riêng.
- Chế độ quạt `AUTO/BOOST` độc lập với chế độ cấp cảm biến `MODEL/MANUAL`. Hết BOOST trở về AUTO; nếu còn OVERHEAT hoặc SENSOR_FAULT thì quạt vẫn 100% theo bảo vệ.

Firmware mới vẫn nhận lệnh cũ `control_source=SENSOR` (bí danh MANUAL) và `control_source=THERMAL_SIM` (bí danh MODEL). THERMAL_SIM không còn đưa nhiệt mô hình thẳng vào bộ điều khiển. Telemetry luôn ghi `control_source=SENSOR`, `temperature_source=DS18B20_WOKWI`, cùng `sensor_drive=MODEL|MANUAL`, `firmware_revision=ds-loop-v1`.

Banner dashboard nêu chế độ cấp cảm biến và trạng thái cầu nối; nhãn góc dưới cửa sổ Wokwi cũng nêu trạng thái. MODEL là chế độ được firmware yêu cầu; nếu cầu nối unavailable/stale/paused thì không được coi cảm biến đang theo mô hình. Trường mô hình riêng chỉ dùng đối chiếu, không thay số DS18B20.

## Cân bằng nhiệt và cầu nối

Mô hình dùng nghiệm hàm mũ của phương trình:

`C × dT/dt = Q − (k0 + kfan × PWM/255) × (T − Tambient)`

Các giá trị mặc định trong `wokwi-cooling/config.json`: môi trường 25°C, ban đầu 45°C; C=45 J/°C, k0=0.35 W/°C, kfan=4 W/°C. IDLE=5 W, NORMAL_LOAD=50 W, HEAVY_LOAD=225 W; CUSTOM theo `heat_watts`. Tham số minh họa, không hiệu chuẩn máy vật lý. Không có mô hình thứ hai trong cầu nối hoặc dashboard.

Với NORMAL và quạt 100%, nhiệt cân bằng xấp xỉ 36.5°C, nên BOOST giảm nhiệt khi nhiệt ban đầu cao hơn mức này. Với HEAVY, nhiệt cân bằng ở 100% xấp xỉ 76.7°C; vì vậy BOOST có thể không giảm nhiệt. Không kỳ vọng giảm nếu đang dưới nhiệt cân bằng hoặc PWM đã 100% trước BOOST.

Đã đối chiếu tài liệu Wokwi: DS18B20 hỗ trợ thanh nhiệt khi chạy và `temperature` trong Automation Scenarios. Scenarios được nạp qua CLI; chưa xác lập API ghi cảm biến trực tiếp từ firmware/trình duyệt cho môi trường dự án này. Bản này dùng **cầu nối thao tác UI riêng**, không gọi API nội bộ cảm biến:

- https://docs.wokwi.com/parts/wokwi-ds18b20
- https://docs.wokwi.com/wokwi-ci/automation-scenarios

Cầu nối yêu cầu đúng `ds1`, thanh nhiệt duy nhất đúng dải -55…125°C và bước hợp lệ. Nó dùng phím trái/phải của thanh nhiệt để đặt đích tính toán, không trừ nhiệt theo BOOST. Mỗi lượt chỉ có một thao tác ghi; có token hủy khi dữ liệu/phiên/chế độ thay đổi. Nó chờ telemetry mới đọc lại nhiệt đã đặt (sai số tối đa 0.3°C do lượng tử hóa thanh nhiệt và DS18B20 10-bit) trước lượt tiếp theo; quá 4 giây không đọc lại thì dừng lỗi.

Cầu nối chỉ nghe MQTT; không publish telemetry, không nghe ACK để suy diễn quạt. Nó đối chiếu `boot_id`, `seq`, `uptime_ms` với Serial của chính trang Wokwi đang chạy trước từng sự kiện bàn phím. Bản tin retained, trùng/lùi hoặc sai thiết bị không làm mới thời hạn. Mất MQTT, dữ liệu quá 5 giây, lỗi cảm biến, dừng Wokwi hoặc đổi boot hủy cập nhật; cần hai khung dữ liệu mới hợp lệ cùng phiên trước khi tiếp tục. Lỗi UI/readback khóa cầu nối đến khi chọn MANUAL rồi MODEL.

Giới hạn: UI Wokwi thay đổi, thanh nhiệt bị đóng, tab bị treo, độ trễ quá lớn hoặc mô hình vượt dải DS18B20 đều có thể làm cầu nối dừng. Không kẹp nhiệt hay thay bằng số dashboard. Nếu chênh lệch cần hơn 100 bước phím, cầu nối dừng; chọn MANUAL, chờ cảm biến ổn định rồi MODEL để khởi tạo lại. Giữ popup DS18B20 cho launcher sử dụng khi chạy tự động. Chưa xác nhận thao tác UI trên phiên Wokwi hiện tại; đây là một phần cần nghiệm thu.

## Tự kiểm thử

Tất cả các hàng dưới đây **chưa được nghiệm thu trong lượt triển khai này**.

| Bước | Thao tác | Kết quả mong đợi |
|---|---|---|
| Kết nối | Chạy `cooling`, mở dashboard, chờ telemetry | Đúng device `n14-cnc-01`, revision `ds-loop-v1`; Node-RED ONLINE; cầu nối đối chiếu đúng boot Serial/MQTT; nhiệt DS18B20 gần nhiệt mô hình, có trễ đọc cảm biến |
| BOOST 10s | MODEL, NORMAL_LOAD; chờ nhiệt khoảng 45°C hoặc cao hơn 36.5°C, bấm BOOST 10 | Telemetry xác nhận mode BOOST, raw PWM 255, bộ đếm giảm; DS18B20 Wokwi và nhiệt điều khiển dashboard cùng giảm dần, không nhảy xuống một mức cố định |
| BOOST 60s | Giữ cùng tải phù hợp; chờ nhiệt đủ cao rồi bấm BOOST 60 | Nhận duration 60, PWM 255; đếm ngược khoảng 60s; cột Thực thi chỉ xác nhận sau telemetry khớp ID |
| Hết BOOST | Chờ hết thời gian, hoặc bấm AUTO | Telemetry mode AUTO và remaining 0; PWM theo nhiệt thực đọc, vẫn 255 nếu bảo vệ còn hiệu lực |
| Giữ nguyên tải | NORMAL_LOAD, so sánh trước và trong BOOST | Q không đổi, PWM tăng; nhiệt giảm theo phương trình khi trên nhiệt cân bằng; DS18B20 và dashboard khớp trong sai số hiển thị/độ trễ |
| Đổi tải | Lần lượt IDLE, NORMAL_LOAD, HEAVY_LOAD | Telemetry báo Q=5/50/225 W; tốc độ/chiều biến thiên thay đổi; HEAVY có thể tăng nhiệt dù PWM 100% |
| Quá nhiệt | MANUAL, chờ xác nhận rồi chỉnh DS18B20 lên 60°C; xuống 58°C, rồi 57°C | OVERHEAT tại ≥60, PWM 255 và buzzer; tại 58 vẫn bảo vệ; ≤57 hết latch. Nếu BOOST còn hiệu lực, quạt vẫn 255 |
| Lỗi cảm biến | MANUAL; thử ngắt cảm biến trong bản editor chưa lưu rồi chạy lại; sau đó khôi phục | SENSOR_FAULT, nhiệt lỗi null, PWM 255, buzzer lỗi; sau khôi phục chờ phép đọc hợp lệ. Không lưu đè project Cloud |
| Thủ công / tự động | MANUAL rồi kéo thanh nhiệt; sau khi telemetry khớp, chọn MODEL | Trong MANUAL cầu nối không giành thanh nhiệt; sang MODEL bắt đầu từ phép đọc DS hiện tại, không xóa OVERHEAT/BOOST |
| Mất kết nối | Ngắt mạng hoặc Stop Wokwi | Cầu nối ngừng ghi; dashboard phân biệt MQTT OFFLINE / DEVICE OFFLINE / dữ liệu cũ, ẩn nhiệt và khóa điều khiển sau watchdog 5–6s |
| Phục hồi / đổi boot | Nối mạng hoặc Start Wokwi lại trong cửa sổ launcher | Không dùng retained/ACK để xác nhận online; chờ hai frame mới hợp lệ cùng boot với Serial trước khi cầu nối chạy lại |
| Lệnh trùng / timeout | Nếu tự dùng MQTT, gửi cùng ID hai lần; thử khi thiết bị không trả ACK | Không kéo dài BOOST khi ID còn trong cửa sổ nhớ 16 ID của firmware; ACK duplicate được phân biệt; dashboard timeout 8s, không tự gửi lại. Mất phản hồi thực thi không được ghi đã thực thi |

Giao thức và cấu hình giữ nguyên: `broker.hivemq.com:1883`, root `n14/cnc/476196575269685249`, device `n14-cnc-01`; lệnh ở `/cmd/boost`, `/cmd/mode`, `/cmd/simulation`, `/cmd/heat`, phản hồi `/ack`, `/telemetry`, `/status`. Dashboard tạo ID mới, QoS1, retain=false và thêm boot_id. Payload cũ không có boot_id vẫn được firmware chấp nhận; cửa sổ chống trùng giữ nguyên 16 ID mỗi boot.

## File và kiểm tra đã thực hiện

| Nhóm | File chính |
|---|---|
| Firmware nguồn sinh | `wokwi-cooling/reference/sketch.ino` giữ nguyên; `scripts/build-firmware.cjs` + `firmware/thermal-model.h` + `config.json` sinh `firmware/sketch.ino`, `diagram.json`, `libraries.txt` |
| Cầu nối | `wokwi-cooling/scripts/ds18b20-boost.cjs`: đã thay toàn bộ driver hạ 1°C/s bằng cầu nối mô hình/cảm biến |
| Dashboard/flow | `wokwi-cooling/node-red/engine.js`, `extension.js`, `dashboard.vue`, `scripts/build-flow.cjs`; flow sinh ở `exports/wokwi-flow.json` |
| Khởi chạy | `scripts/run.cjs`, `start.cjs`, `open.cjs`, `ownership.cjs`; lệnh trong package.json |
| Kiểm tra | `scripts/check-local.cjs`; `tests/bridge.test.cjs`, `thermal.test.cjs`, `flow.test.cjs`; driver test live trừ 1°C/s cũ đã nghỉ dùng, có bản sao lưu |

Bản sao trước sửa: `C:\IoT-CNC\backups\smart-cooling-20261127-112548`. Không sửa các runtime 1880, 1881, không lưu/publish Wokwi và không gửi lệnh nghiệm thu lên MQTT công cộng.

Đã chạy kiểm tra cú pháp các JS/CJS thay đổi; biên dịch script/template Vue; sinh firmware; biên dịch Function Node-RED và kiểm tra dây nối, cấu hình, điều kiện nhiệt ban đầu. Đã chạy các bài unit liên quan đến nhiệt/PWM/thời gian, gate, trùng dữ liệu, đổi chế độ/boot, mất dữ liệu, đọc lại DS18B20, lỗi UI, BOOST60 và xác nhận thực thi bằng telemetry.

**Giới hạn kiểm chứng:** không có Arduino/ESP32 C++ toolchain cục bộ. `wokwi:build` sinh source, không biên dịch nhị phân ESP32; phép kiểm tra phương trình nhiệt chạy biểu thức trích từ source C++ bằng JavaScript, không thay thế compiler ESP32. Kết nối localhost bị EACCES và truy vấn đầy đủ tiến trình bị từ chối trong môi trường thực thi, nên không xác định được trạng thái tiến trình/cổng hiện hành và không nạp lại runtime đang dùng. Launcher sẽ kiểm tra và đối chiếu flow khi chạy trên máy có quyền truy cập. Không mở phiên trình duyệt nghiệm thu, không chạy E2E dài hoặc gửi lệnh công cộng.

Không tìm thấy giao diện 3D được nối vào runtime Wokwi 1882 trong source hiện hành; hoạt ảnh quạt và biểu đồ trên dashboard dùng cùng mẫu telemetry đã kiểm tra phiên. Các ZIP/HTML lịch sử không được tự giải nén thành một runtime thứ hai.

Kết quả kiểm tra máy đọc được: `wokwi-cooling/evidence/local-cooling-checks.json`. Phần build Wokwi thật, khả năng điều khiển slider hiện tại, âm thanh, luồng MQTT và bảng nghiệm thu phía trên cần bạn kiểm thử trực tiếp.
