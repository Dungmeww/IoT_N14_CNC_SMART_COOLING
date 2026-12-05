# CNC Smart Cooling — Nhóm 14

Hệ thống giám sát nhiệt độ và điều khiển làm mát CNC trên ESP32 mô phỏng trong **Wokwi VS Code**, dùng **Mosquitto Local**, Node-RED và CNC Monitor. Số đo điều khiển là DS18B20 do ESP32 đọc lại; nhiệt độ tính toán của mô hình được phân biệt riêng.

Kết quả thuộc môi trường mô phỏng Wokwi, chưa phải phép đo trên máy CNC vật lý.

## Khởi động trên máy demo đã cấu hình

Mở shortcut **CNC Smart Cooling** trên Desktop và nhập mật khẩu **cnc_server**; không cần bật Mosquitto riêng. Shortcut hiện chạy Node trực tiếp và đã kiểm khởi động/shutdown trên máy demo. Launcher mở Node-RED và CNC Monitor ngay khi Node-RED sẵn sàng. Tại đúng cửa sổ firmware Local, chọn **Wokwi: Start Simulator** rồi bấm **DS18B20 ds1** để mở popup. Giữ mô phỏng và popup hiển thị; chờ **LOCAL_MAIN_READY** xác nhận readback cùng Boot trước khi điều khiển.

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

## Nhánh trình duyệt và tài liệu lịch sử

Phần dưới lưu hướng dẫn và số liệu của các nhánh trước. Các lệnh `npm.cmd start`, `npm.cmd run demo`, `npm.cmd run wokwi` và `npm.cmd run cooling` phục vụ những đường chạy khác nhau, không thay cho lệnh Local ở đầu trang. Các mô tả SENSOR/THERMAL_SIM, rule BOOST tự động hoặc broker không xác thực trong phần này thuộc phiên lịch sử tương ứng.

<details>
<summary>Xem hướng dẫn và kết quả lịch sử của nhánh HiveMQ/Cloud</summary>


## Giám sát và làm mát CNC · N14 · Tuần 5–6

<!-- WOKWI_FINAL -->
**Wokwi FINAL:** [N14 – CNC Smart Cooling – FINAL](https://wokwi.com/projects/479060655043772417), đã lưu trên tài khoản của nhóm và mở lại từ Cloud. Buzzer GPIO18, DS18B20 GPIO4, fan PWM GPIO16; Cloud source khớp local SHA256. Cloud kiểm thử trực tiếp gồm SENSOR_FAULT → reboot → telemetry phục hồi, BOOST/AUTO ACK, MQTT, Node-RED và Thermal Digital Twin; local regression 12/12. Bạn đã xác nhận nghe rõ các nhịp Buzzer khác nhau trong Chrome. [Hướng dẫn cho Dũng, Hoài, Tú](HUONG_DAN_CHAY_DO_AN_CHO_THANH_VIEN.md) · Báo cáo Cloud (hồ sơ lưu riêng: `wokwi-cooling/evidence/final-cloud-acceptance-new.json`) · SHA256 source Cloud (hồ sơ lưu riêng: `wokwi-cooling/evidence/cloud-source-reopen-new.json`) · ZIP backup (hồ sơ lưu riêng: `wokwi-cooling/backups/N14-FINAL-20261028-083732/N14-CNC-Smart-Cooling-FINAL-20261028-083732.zip`) · Thư mục lưu trữ riêng (không kèm repository).
<!-- /WOKWI_FINAL -->

**Mới: demo Smart Cooling hoàn toàn trên laptop.** Chạy `npm.cmd run demo`, mở **http://127.0.0.1:1881/dashboard/cnc**. Node.js mô phỏng hệ nhiệt/DS18B20/quạt; nút BOOST trên Node-RED đi qua MQTT, PWM tăng và nhiệt thay đổi theo cân bằng nhiệt. Không cần ESP32 hoặc cổng COM. Nhãn **SIMULATION MODE – DỮ LIỆU GIẢ LẬP** hiển thị trên dashboard. Xem [hướng dẫn khởi chạy, demo BOOST và kiểm thử](smart-cooling/README.md). Flow/runtime cũ bên dưới giữ riêng tại cổng 1880.

**Tích hợp Wokwi:** chạy `npm.cmd run wokwi` rồi `npm.cmd run wokwi:open`; dashboard ở **http://127.0.0.1:1882/dashboard/cnc**. Launcher hướng đến project FINAL mới cùng URL ở trên, kiểm tra source và không lưu thay đổi. Live Cloud xác nhận telemetry sau reboot SENSOR_FAULT và sau phục hồi cảm biến; các bài BOOST/AUTO ACK, MQTT, Dashboard, Twin và ngưỡng còi đều đạt. Kiểm thử logic local đạt 12/12. Buzzer dùng GPIO18; DS18B20 GPIO4 và fan PWM GPIO16 giữ nguyên. DS18B20 luôn độc lập.

`npm.cmd run wokwi:pack` tạo archive Wokwi tên riêng theo project ID và thời điểm chạy, cùng manifest SHA256 và flow từ source hiện tại; archive cũ không bị ghi đè. Xem [hướng dẫn demo](docs/DEMO_GUIDE.md). Voice/Command và Telegram Bot được bảng yêu cầu gốc ghi là khuyến nghị; dashboard có BOOST/AUTO và cảnh báo quá nhiệt/lỗi/mất kết nối.

Triển khai Node-RED riêng cho Windows trong `C:\IoT-CNC`. Flow: **N14 CNC · Tuần 5–6**. Không dùng hoặc thay đổi `%USERPROFILE%\.node-red`, cấu hình npm toàn cục, PATH, firewall hay flow của ứng dụng khác.

## Chạy

Hiện đã cài Node-RED và FlowFuse Dashboard cục bộ. Editor: **http://127.0.0.1:1880/**. Dashboard: **http://127.0.0.1:1880/dashboard/cnc**.

Sau khi khởi động lại Windows, mở PowerShell:

```powershell
Set-Location C:\IoT-CNC
npm.cmd start
```

Giữ cửa sổ này mở. Nếu chưa cài phụ thuộc, chạy `npm.cmd ci --cache .npm-cache` trước. Nếu chưa có Node.js, cài bản Node 22 LTS hoặc phiên bản tương thích Node-RED từ https://nodejs.org rồi kiểm tra `node --version` và `npm.cmd --version`. Dùng `npm.cmd` để tránh lỗi ExecutionPolicy của npm.ps1; không cần đổi chính sách PowerShell.

`npm start` kiểm tra cổng trước, không dừng ứng dụng khác; chỉ sao chép export vào `runtime/flows.json` khi file đó **chưa tồn tại**. Cấu hình riêng ở `settings.cjs`. Chỉ lắng nghe loopback máy này. Khi cổng bận, xem tiến trình bằng `netstat -ano | Select-String ':1880'`; nếu đây là bản CNC đang chạy, mở dashboard sẵn có. Nếu là ứng dụng khác, chạy bản CNC trên cổng trống:

```powershell
$env:CNC_PORT = '1882'
npm.cmd start
```

Dashboard khi đó là `http://127.0.0.1:1882/dashboard/cnc`. Không chạy hai bản flow cùng điều khiển một thiết bị: mỗi bản có chốt cảnh báo riêng.

Phiên triển khai này chạy nền ẩn, log ở `logs/node-red.stdout.log` và `logs/node-red.stderr.log`. Dừng riêng bản đồ án bằng `powershell.exe -NoProfile -File .\scripts\Stop-Cnc.ps1`: script đối chiếu dòng lệnh chứa cả đường dẫn Node-RED của dự án và userDir `runtime` trước khi dừng. Không dùng `taskkill /IM node.exe`. Chưa thiết lập tự khởi động Windows.

## Import vào Node-RED đã có

1. Export/backup flow hiện có của instance đích.
2. Manage Palette → Install **@flowfuse/node-red-dashboard**. Function dùng module built-in `crypto`; cần `functionExternalModules: true` trong cấu hình instance đích nếu chưa có. Không thay toàn bộ settings của instance đó bằng file của dự án.
3. Menu → Import → chọn `exports/cnc-flow.json`. JSON đã chứa tab riêng và các config node riêng. Import một lần, giữ các tab hiện có. Nếu đã có tab N14, backup rồi cập nhật riêng các node của tab này; tránh tạo bản chạy trùng.
4. Kiểm tra đường dẫn UI `/dashboard` chưa xung đột; nếu đã có dashboard, chọn một đường dẫn base riêng cho N14 hoặc nối page/group N14 vào base hiện tại có chủ đích. Kiểm tra file node `logs/cnc-history.jsonl` nằm tương đối theo thư mục làm việc của instance đích; nên chọn đường dẫn tuyệt đối riêng có quyền ghi.
5. Deploy phần thay đổi, không dùng API ghi đè toàn bộ flows. MQTT không cần credentials; giữ broker/topic như bảng bên dưới.

Bộ nguồn `src/engine.js`, `src/dashboard.vue` được nhúng vào Function/ui-template bởi `npm.cmd run build`. Build chỉ cập nhật `exports/cnc-flow.json`, **không** tự ghi đè `runtime/flows.json` đang dùng. Sau khi đổi nguồn, cập nhật riêng flow N14 qua editor. Export JSON tự chứa đầy đủ code để import, không cần `require` tới file nguồn bên ngoài.

## Giao thức đã đối chiếu với Wokwi

Wokwi FINAL: https://wokwi.com/projects/479060655043772417. Launcher chỉ nạp source local vào editor chưa lưu trên cùng URL, không bấm Save. Broker **broker.hivemq.com:1883**, MQTT 3.1.1, TCP không TLS, không username/password. Device **n14-cnc-01**. Base topic **n14/cnc/476196575269685249** được giữ nguyên.

| Hướng | Topic đầy đủ | Nội dung |
|---|---|---|
| Nhận | n14/cnc/476196575269685249/telemetry | JSON schema 1, khoảng 1 mẫu/giây; `temperature_source` xác định nhiệt điều khiển đang là DS18B20 hay mô hình; DS18B20 có trường riêng |
| Nhận | n14/cnc/476196575269685249/status | `{device_id, online:boolean}`, có thể retained/LWT |
| Nhận | n14/cnc/476196575269685249/ack | `{device_id, boot_id, id, accepted:boolean, duplicate:boolean, state, pwm_raw}` |
| Gửi | n14/cnc/476196575269685249/cmd/boost | `{id,device_id,command:"BOOST",duration:10}` |
| Gửi | n14/cnc/476196575269685249/cmd/mode | `{id,device_id,mode:"AUTO"}` |
| Gửi | n14/cnc/476196575269685249/cmd/simulation | `{id,device_id,control_source:"SENSOR"}` hoặc `{id,device_id,cnc_load:"HEAVY_LOAD"}` |
| Gửi | n14/cnc/476196575269685249/cmd/heat | `{id,device_id,heat_watts:75}` — chế độ tải CUSTOM |

Ví dụ cấu trúc telemetry theo schema firmware của nhánh lịch sử:

```json
{"schema":1,"device_id":"n14-cnc-01","boot_id":"example","seq":1,"uptime_ms":1000,"temperature":25,"filtered":25,"temperature_source":"DS18B20_WOKWI","control_source":"SENSOR","ds18b20_temperature":25,"ds18b20_ok":true,"chip_temperature":45,"chip_temperature_source":"THERMAL_MODEL","cnc_load":"NORMAL_LOAD","heat_watts":50,"pwm_raw":77,"pwm":30.2,"state":"AUTO","mode":"AUTO","sensor_ok":true,"overheat":false,"boost_remaining_ms":0}
```

Kiểm tra JSON object, device/schema, boot/seq, kiểu số và khoảng nhiệt DS18B20 -55…125°C, PWM 0…100% và raw 0…255, mode/state, sensor_ok boolean. `sensor_ok=false` yêu cầu temperature/filtered null; vẫn hiển thị kết nối nhưng ghi FAULT, không chạy rule nhiệt. JSON lỗi, sai thiết bị, nhiệt null khi sensor_ok=true, NaN/chuỗi số, seq trùng/lùi, boot cũ, retained telemetry đều không cập nhật thời điểm hợp lệ. Snapshot hiện tại bị ẩn khi dữ liệu không đáng tin cậy; mẫu hợp lệ kế tiếp khôi phục.

Dashboard hiển thị nhiệt, PWM %, raw, mode, state, cảm biến, broker/thiết bị, bản tin nhận cuối và telemetry hợp lệ cuối theo giờ máy xem dashboard. Quá **5 giây** không có telemetry hợp lệ thì ẩn giá trị, ghi mất dữ liệu, vô hiệu hóa nút; watchdog chạy mỗi giây nên chuyển trạng thái trong khoảng 5–6 giây. Status retained online không đủ để coi là online. Broker reconnect phải chờ mẫu mới. Browser mất kết nối Node-RED cũng tự ẩn dữ liệu sau khoảng 5 giây. Các mốc thời gian lịch sử JSONL là UTC ISO.

Mỗi thao tác tạo UUID v4 mới (36 ký tự, trong giới hạn 64 của firmware). Publish **QoS 1, Retain=false**. Không tự retry ứng dụng khi timeout; QoS 1 có thể giao trùng, firmware nhận biết theo id. Các trạng thái: WAITING → ACCEPTED / DUPLICATE / REJECTED; sau **8 giây** không có ACK khớp là TIMEOUT. Đối chiếu device_id, id và boot_id của lúc gửi. ACK lạ/retained/sai boot được ghi riêng; ACK muộn không xóa trạng thái TIMEOUT. ACK không tự đổi PWM trên dashboard: phải đợi telemetry thiết bị xác nhận.

Rule dùng **temperature thô hợp lệ**, >=60°C ghi cảnh báo và gửi BOOST 10 giây một lần. Chốt giữ qua dữ liệu lỗi, mất mạng, timeout, thay boot; chỉ mẫu hợp lệ <=57°C mới mở lại. Không nhấn lặp hoặc tự gửi lại sau 10 giây khi nhiệt vẫn cao. Firmware gốc tự duy trì PWM 100% khi OVERHEAT/SENSOR_FAULT; AUTO vẫn có thể PWM 100% nếu quá nhiệt.

Trong bản chạy riêng, chốt được lưu context filesystem, flush khoảng 5 giây. Dừng đột ngột/mất điện trước flush có thể mất thay đổi mới nhất. Context trạng thái live được xóa khi khởi động/deploy để chờ dữ liệu mới; lệnh chờ ACK trước restart không tiếp tục trong bảng, tra lịch sử JSONL. Import vào instance chỉ có context memory vẫn chạy nhưng chốt không bền qua restart.

## Lịch sử và bằng chứng

`logs/cnc-history.jsonl` ghi nối tiếp cảnh báo, rearm, lệnh đầy đủ payload/topic/retain/id, ACK, timeout, lỗi dữ liệu, kết nối và cảm biến. Dashboard giữ 150 sự kiện và 25 lệnh gần nhất; file giữ lâu dài qua restart. Chưa có xoay log tự động; có thể lưu trữ file cũ khi dừng bản CNC. Nếu ghi file lỗi, node `History storage failure` báo Debug và console; không tự coi là ghi thành công.

`evidence/integration-report.json` và `synthetic-history.jsonl`: **dữ liệu giả**, broker localhost ngẫu nhiên, Node-RED và Chrome thật. `evidence/wokwi-live-report.json`: **Wokwi thực**, nếu chạy được, kèm bản tin MQTT và kết quả từng bước. Đọc `TEST-REPORT.md` để biết phần nào đã chạy, phần nào chưa.

## Demo

1. Khởi chạy Node-RED Wokwi, rồi dùng `npm.cmd run wokwi:open` để nạp firmware workspace vào phiên Wokwi chưa lưu và Start. Trước khi có telemetry mới, dashboard phải ẩn số và khóa nút.
2. Chờ ONLINE. Mặc định `SENSOR` dùng DS18B20 khoảng 25°C, PWM 30.2% (raw 77); chip model hiện riêng.
3. Chọn `THERMAL_SIM`; chờ lệnh có ACK và telemetry báo `temperature_source=THERMAL_MODEL`. DS18B20 vẫn hiện thành trường riêng, không thay thế bằng nhiệt tính toán.
4. Chọn `NORMAL_LOAD`, quan sát nhiệt mô hình tăng. Bấm BOOST: chờ ACK và PWM 100%; nhiệt giảm dần theo cân bằng nhiệt, không nhảy xuống tức thì. Khi BOOST hết hạn, AUTO tiếp tục.
5. Chọn `HEAVY_LOAD`; mô hình có thể vượt khả năng tản nhiệt và vào OVERHEAT. Đổi `IDLE`; chỉ hết chốt khi nhiệt điều khiển ≤57°C. Dùng `SENSOR` để trở lại đọc DS18B20.
6. Trong SENSOR, đổi nhiệt DS18B20 lên 60°C; giữ ở 58°C vẫn OVERHEAT; hạ ≤57°C để hồi phục. Mất cảm biến phải vào SENSOR_FAULT, PWM bảo vệ 100%.
7. Stop Wokwi: dashboard phải ẩn số cũ sau watchdog 5 giây và khóa điều khiển. Dữ liệu lỗi/ACK timeout được thử bằng suite cục bộ; không publish dữ liệu giả lên topic thiết bị thật.

## Kiểm thử lại

```powershell
Set-Location C:\IoT-CNC
npm.cmd test
npm.cmd run test:integration
npm.cmd run test:wokwi:ui
npm.cmd run probe
node tests/wokwi-live.js
```

npm test: logic đồng hồ giả. Integration/UI local dùng broker localhost và dữ liệu tổng hợp. npm.cmd run test:wokwi:live: Wokwi thật + HiveMQ + Node-RED; lượt 27/10/2026 đạt PASS. Xem docs/TEST_REPORT_FINAL.md. Sandbox Codex có thể chặn egress; không tắt firewall, xem docs/LIVE_NETWORK_DIAGNOSIS.md.

## Khắc phục lỗi

| Hiện tượng | Cách xử lý |
|---|---|
| node-red không được nhận diện | Dùng `npm.cmd start` trong dự án; đây là bản local, không cần node-red global |
| npm bị chặn mạng | Chạy `npm.cmd ci` khi máy được phép kết nối registry.npmjs.org; không đổi registry toàn cục |
| Cổng 1880 bận | Xem netstat; dùng CNC_PORT khác, không dừng Node.js không xác định |
| Dashboard 404 | Xem log `Dashboard 2.0 ... /dashboard`, kiểm tra URL `/dashboard/cnc`, gói @flowfuse và ui-base/page |
| Unknown node ui-template/ui-base | Cài @flowfuse/node-red-dashboard vào đúng instance/userDir, restart riêng instance đó |
| Function báo crypto/module | Bật functionExternalModules cho instance đích; crypto là built-in, không phải npm package |
| Broker đã nối, thiết bị offline | Start Wokwi, chờ Wi-Fi/MQTT; status retained cũ không chứng minh đang online |
| Telemetry có nhưng INVALID_DATA | Debug bản tin đối chiếu schema/device/seq/boot_id; không nới kiểm tra bằng ép chuỗi thành số |
| ACK timeout | Xem Wokwi có subscribe đúng topic, JSON/id/device, queue mạng; kiểm tra accepted/duplicate, không coi gửi MQTT thành ACK |
| PWM không giảm khi AUTO | Xem nhiệt >=60°C hoặc SENSOR_FAULT; firmware ưu tiên an toàn, cần <=57°C để hết OVERHEAT |
| Ký tự Việt bị lỗi trong PowerShell | File UTF-8; đọc `Get-Content -Encoding UTF8 ...`; dashboard dùng UTF-8 |
| Lỗi ghi lịch sử | Chọn thư mục writable riêng, kiểm tra dung lượng và node Debug `History storage failure` |

Broker công cộng không xác thực và không TLS đúng yêu cầu đồ án; topic có thể bị người khác publish. Kiểm tra schema/id không chứng minh danh tính thiết bị. Bản này phục vụ demo, không dùng làm lớp bảo vệ duy nhất cho CNC vật lý.

## Complete handover

See [docs/FINAL_HANDOVER.md](docs/FINAL_HANDOVER.md) for the consolidated runbook, and [docs/TEST_REPORT_FINAL.md](docs/TEST_REPORT_FINAL.md) for verified results and the remaining live Wokwi check.

</details>
