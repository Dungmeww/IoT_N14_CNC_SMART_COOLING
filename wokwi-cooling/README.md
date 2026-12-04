# CNC Smart Cooling — Wokwi VS Code và MQTT Local

Hướng dẫn hiện hành: [demo MQTT Local](../docs/CNC_MQTT_LOCAL_DEMO.md), [nghiệm thu Local](../docs/CNC_MQTT_LOCAL_ACCEPTANCE.md) và [phụ thuộc](../DEPENDENCIES.md).

Trên máy đã chuẩn bị private profile, helper và build Local, chạy `node C:\IoT-CNC\wokwi-cooling\scripts\local-main.cjs`. Trong VS Code, Start Simulator ở đúng workspace launcher in ra, mở popup ds1 và chờ `LOCAL_MAIN_READY`. Source clone không chứa credential, binary Local hoặc toolchain; riêng việc clone chưa đủ để chạy lệnh này trên máy mới.

Local dùng Mosquitto loopback và hai tài khoản riêng. Tổng nghiệm thu bắt buộc là **22 PASS**, gồm 21 tiêu chí chức năng/IPC và D01 PASS, theo phạm vi trong bảng. MANUAL/reconnect có phiên riêng; live rollback và các giới hạn khác giữ nguyên.

Nhánh [VS Code/HiveMQ](../docs/CNC_VSCODE_DEMO.md) được giữ để rollback. [Bảng nghiệm thu VS Code](../docs/CNC_VSCODE_ACCEPTANCE.md) có **15 PASS, 0 FAIL, 0 NOT TESTED**, A15 PASS trên Boot `a794e110`. Lượt A15 đầu từng FAIL tại BOOST10, chưa chuyển nguồn dù shutdown đạt; kết quả FAIL đó vẫn là lịch sử, không phải trạng thái mới nhất.

Firmware `ds-loop-v1` có một mô hình nhiệt trên ESP32. Bridge dùng Serial RFC2217 và helper native cập nhật ds1; bộ điều khiển lấy số ESP32 đọc lại từ DallasTemperature. MODEL/MANUAL là cách cấp nhiệt độ cho cảm biến, AUTO/BOOST là chế độ quạt.

Raw log, ảnh, private profile và backup không kèm repository. Đường dẫn hồ sơ ghi trong phần lịch sử chỉ giúp tra cứu bản lưu riêng. Giao diện Local hiện tại ở `http://127.0.0.1:1882/dashboard/cnc` khi hệ thống đã chạy.

## Tài liệu lịch sử của nhánh trình duyệt/Cloud

Các mô tả dưới đây thuộc những lần chạy trước, bao gồm nguồn SENSOR/THERMAL_SIM và cảm biến giữ 25°C. Dùng hướng dẫn Local ở đầu trang để demo DS18B20 cập nhật theo mô hình hiện hành. Không chạy đồng thời nhiều nguồn trên cùng topic.


## Wokwi + CNC Smart Cooling

<!-- WOKWI_FINAL -->
**Wokwi FINAL:** [N14 – CNC Smart Cooling – FINAL](https://wokwi.com/projects/479060655043772417), thuộc tài khoản của nhóm, có trong My Projects, đã Save và được mở lại từ Cloud. Source Cloud trùng local SHA256. Buzzer GPIO18; DS18B20 GPIO4 và fan PWM GPIO16 không đổi. Cloud live PASS cho cảnh báo nhiệt, latch OVERHEAT, SENSOR_FAULT và telemetry sau phục hồi, BOOST/AUTO ACK, MQTT, Dashboard và Thermal Digital Twin. 12/12 regression local PASS. Người dùng đã xác nhận nghe rõ các nhịp Buzzer khác nhau trong Chrome. [Hướng dẫn thành viên](../HUONG_DAN_CHAY_DO_AN_CHO_THANH_VIEN.md) · Báo cáo Cloud (hồ sơ lưu riêng: `wokwi-cooling/evidence/final-cloud-acceptance-new.json`) · So sánh SHA256 (hồ sơ lưu riêng: `wokwi-cooling/evidence/cloud-source-reopen-new.json`) · Ảnh My Projects (hồ sơ lưu riêng: `evidence/screen-my-projects-new.png`) · ZIP backup (hồ sơ lưu riêng: `wokwi-cooling/backups/N14-FINAL-20261028-083732/N14-CNC-Smart-Cooling-FINAL-20261028-083732.zip`) · Thư mục lưu trữ riêng (không kèm repository).
<!-- /WOKWI_FINAL -->

Đã tích hợp firmware Wokwi và Node-RED bằng **broker.hivemq.com:1883**, giữ nguyên topic/schema lệnh của đồ án. Bản này cần Wokwi và Internet, **không cần ESP32 vật lý hoặc cổng COM**.

**Có hai nguồn điều khiển:** `SENSOR` lấy nhiệt từ DS18B20 Wokwi; `THERMAL_SIM` lấy mẫu nhiệt từ mô hình trên ESP32 Wokwi. Telemetry gắn `temperature_source` và giữ `ds18b20_temperature` riêng, nên số mô hình không bị công bố là phép đo DS18B20. `chip_temperature` tiếp tục là nhiệt mô hình liên tục; không phải số đo phần cứng thật.

## Chạy nhanh bằng hai terminal PowerShell trong VS Code

Terminal 1:

```powershell
Set-Location C:\IoT-CNC
npm.cmd run wokwi
```

Dashboard: **http://127.0.0.1:1882/dashboard/cnc**. Editor: http://127.0.0.1:1882/. Đợi `Connected to broker: mqtt://broker.hivemq.com:1883`.

`npm.cmd run wokwi` chỉ khởi động Node-RED, chưa khởi động ESP32. Để thử source local, dùng `npm.cmd run test:wokwi:buzzer` hoặc launcher ở terminal 2; cả hai chỉ sửa editor chưa lưu. Mở [Wokwi FINAL](https://wokwi.com/projects/479060655043772417) và bấm **Start the simulation**. Chỉ chạy một simulation trên topic này.

Nếu Wokwi có nút **Resume**, simulation đang tạm dừng dù vẫn hiện nút Stop: bấm Resume để ESP32 tiếp tục chạy. Khi demo, để Wokwi và CNC Monitor trong hai cửa sổ cùng nhìn thấy; đã quan sát telemetry ngừng khi Wokwi bị khuất và khôi phục khi đưa ra trước. Dashboard sẽ ẩn dữ liệu và khóa nút nếu quá hạn nhận telemetry. Nếu Editor cũ còn `Loading Nodes 37/66` sau khi server đã khởi động lại, tải lại chính tab đó; kiểm tra mới đã xác nhận flow tải đầy đủ và không còn yêu cầu `tslib.es6.js`. Mở riêng URL `/tslib.es6.js` vẫn trả 404 vì Editor hiện không cần tài nguyên này.

Nếu Editor từng kẹt `Loading Nodes 37/66`, khởi động lại Node-RED với settings hiện tại rồi nhấn **Ctrl+F5** ở Editor. `nodesDir` chỉ trỏ đến package `@flowfuse/node-red-dashboard`, không trỏ đến toàn bộ `node_modules`. Quét toàn bộ dependencies nhận nhầm `tslib.es6.html` thành định nghĩa node và yêu cầu `/tslib.es6.js` ở sai URL. Không cần cài lại `tslib` hoặc phục vụ file đó tại web root.

Kiểm tra Editor: `npm.cmd run test:wokwi:editor`. Kiểm tra Dashboard cục bộ: `npm.cmd run test:wokwi:ui`. Kiểm tra buzzer ở Cloud simulator với source local chưa lưu: `npm.cmd run test:wokwi:buzzer`. Khi Cloud được lưu bằng tài khoản đã đăng nhập, kiểm tra bản đã lưu qua HiveMQ và Node-RED cổng 1882: `npm.cmd run test:wokwi:primary`. Dừng simulation đang chạy trước mỗi bài kiểm tra.

Terminal 2:

```powershell
Set-Location C:\IoT-CNC
npm.cmd run wokwi:open
```

Lệnh thứ hai mở chính URL [Wokwi FINAL](https://wokwi.com/projects/479060655043772417), nạp **sketch.ino, diagram.json, libraries.txt** từ `firmware/` vào editor chưa lưu, đối chiếu SHA256 rồi Start. Launcher không bấm Save. Nó chỉ tiếp tục khi Cloud khớp baseline đã ghi hoặc source đã khớp local. Bằng chứng Serial ở `evidence/last-open-files.json`, `last-open-serial.json`, `last-open-serial.png`. FINAL đã thuộc tài khoản của đồ án; khi đổi source sau này, kiểm thử rồi Save trên cùng project này, không tạo thêm FINAL.

Nếu cổng 1882 đang chạy sẵn, mở dashboard hiện có; không chạy một instance thứ hai trên cùng cổng. Đổi cổng nếu cần:

```powershell
$env:WOKWI_RED_PORT = '1886'
npm.cmd run wokwi
```

Lệnh mở Wokwi kiểm tra telemetry đang hoạt động trước khi Start. Nếu đã có nguồn trên topic, nó thoát để tránh chạy thêm ESP32. Dừng phiên cũ rồi thử lại, hoặc sử dụng phiên đang chạy. Có thể để dashboard Node.js cổng 1881 chạy song song vì topic khác; không đặt topic mô phỏng Node.js thành topic Wokwi.

Chrome mặc định: `C:\Program Files\Google\Chrome\Application\chrome.exe`. Nếu dùng đường dẫn khác, đặt `$env:CHROME_PATH`. Dùng Node.js 22+ và phụ thuộc root đã cài. Nếu cài lại: `npm.cmd ci --cache .npm-cache` tại `C:\IoT-CNC`. Không cần cài npm/Node-RED toàn cục.

## Nạp bằng tay vào Wokwi

Nếu muốn dùng trình duyệt đang đăng nhập của bạn:

1. Dừng simulation cũ, mở đúng URL Wokwi FINAL hiện tại; không tạo project hoặc Save a Copy.
2. Chép toàn bộ [firmware/sketch.ino](firmware/sketch.ino) vào tab `sketch.ino`.
3. Chép **diagram.json** từ `firmware/` vào đúng tab của cùng phiên Wokwi. Wiring: DS18B20 GPIO4 với pull-up 4.7kΩ; LED FAN PWM GPIO16; Piezo Buzzer chân âm GND, chân dương GPIO18; UART TX0/RX0. `libraries.txt` giữ nguyên nội dung.
4. Start simulation; mở dashboard 1882.

Các tệp đã kiểm tra trực tiếp từ URL nằm trong `reference/`, kèm URL/thời điểm tải `provenance.json`. Sketch gốc trùng SHA256 với bản được lưu từ công việc trước. Không cần thay cảm biến Wokwi bằng dữ liệu Node.js.

## Serial Monitor

Khi Start đúng phiên được `wokwi:open` nạp, Serial Monitor tự mở **bên dưới vùng mạch mô phỏng, phía bên phải cửa sổ Wokwi**. Nếu đã thu gọn thủ công, bấm nút mở rộng ở mép dưới vùng mô phỏng; khi đang mở, nút tương ứng có tooltip `Collapse`. Kéo đường phân cách ngang phía trên Serial lên để tăng chiều cao. Không nhầm phần này với terminal PowerShell chạy Node-RED.

Log khởi động có `=== CNC SMART COOLING ===`, `[BOOT]` với boot ID/reset reason, `[WIFI] Connected/Disconnected`, `[MQTT] Connected/Disconnected`. Mỗi giây `[DATA]` ghi `sensor`, `chip_model`, `pwm_raw`, `pwm`, `state`, `boost_ms`, `seq`, `uptime_ms`, `boot`, `heat_w`, tất cả từ trạng thái chạy. `chip_model` luôn là giá trị tính toán. `[COMMAND]` và `[ACK]` có ID lệnh để đối chiếu bảng Node-RED; `[TELEMETRY] Sent` báo kết quả publish. BOOST bình thường có `[STATE] BOOST`, `[PWM] 255/255 (100.0%)`, rồi `[BOOST] Finished`, `[STATE] AUTO` khi hết thời gian. AUTO hủy sớm ghi `Cancelled by AUTO`.

Không có delay chờ Serial hoặc thay UART theo suy đoán. [Tài liệu chính thức](https://docs.wokwi.com/guides/serial-monitor) xác nhận `display:always` mở bảng ngay khi simulation chạy. Xem [báo cáo chẩn đoán Serial](SERIAL-REPORT.md) để phân biệt cấu hình không được nạp với lỗi firmware hoặc phiên trình duyệt cũ. Dừng simulation ở các cửa sổ cũ trước khi mở lại launcher; launcher không tự đóng tab người dùng hoặc khởi động thêm nguồn trên topic đang hoạt động.

## Demo BOOST

1. Start Wokwi nâng cấp bằng `wokwi:open`, đợi dashboard online. Mặc định `SENSOR`, DS18B20 **25°C**, raw PWM **77** (~30.2%). Nhiệt chip mô hình khởi đầu 45°C và thay đổi theo Q/PWM.
2. Chọn `THERMAL_SIM`; kiểm tra ACK, nhãn nguồn điều khiển và nhiệt mô phỏng. DS18B20 vẫn hiện riêng ở 25°C.
3. Chọn `NORMAL_LOAD`; đợi nhiệt mô hình tăng. Bấm **BOOST 10 giây**; kiểm tra ACK, PWM **255 / 100%**, quạt nhanh hơn và nhiệt giảm dần.
4. BOOST hết sau 10 giây theo đồng hồ ESP32 `millis()`; AUTO tiếp tục dựa trên nguồn đang chọn. Wokwi có thể chạy chậm hơn thời gian thực.
5. Chọn `HEAVY_LOAD`; nhiệt tăng và có thể vào OVERHEAT nếu sinh nhiệt lớn hơn khả năng quạt. Chọn `IDLE`; nhiệt giảm dần, OVERHEAT chỉ nhả ở ≤57°C.
6. Chọn `SENSOR`; điều khiển trở lại DS18B20. Đổi cảm biến lên 60°C → OVERHEAT/PWM 255; hạ 58°C vẫn chốt, ≤57°C phục hồi.
7. Nút **Tăng nguồn nhiệt +25 W** gửi `/cmd/heat`, ACK rồi cập nhật Q và đặt tải `CUSTOM` (tối đa 500 W). Nhiệt không nhảy ngay khi bấm.
8. Thử BOOST rồi **Về AUTO / tắt BOOST** để hủy sớm. Dừng Wokwi để xác minh watchdog ẩn dữ liệu và khóa nút.

Không khẳng định BOOST luôn làm mát: Q lớn hoặc nhiệt chip thấp hơn nhiệt độ cân bằng ở PWM 255 thì nhiệt vẫn có thể tăng. Ví dụ Q=200W, môi trường 25°C có cân bằng ở quạt 100% khoảng 71°C. Cảnh báo `chip_overheat` trên UI là cảnh báo **mô hình**; state điều khiển cũ vẫn dựa vào DS18B20.

## Phương trình và firmware

`C · dTchip/dt = Q − (k₀ + kfan · PWM_raw/255) · (Tchip − Ta)`.

Với `k=k₀+kfan·PWM_raw/255`, nghiệm mỗi bước:

`T_next = Ta + Q/k + (T_current − Ta − Q/k) · exp(−k · dt/C)`.

Thông số minh họa trong `firmware/thermal-model.h`: C=45 J/°C, k₀=0.35 W/°C, kfan=4 W/°C, Ta=25°C, T ban đầu=45°C. IDLE=5W, NORMAL_LOAD=50W, HEAVY_LOAD=225W; đây không phải giá trị đo/hiệu chuẩn máy thật. `chipTemperature` được tích phân theo thời gian thực đã trôi qua trong loop và PWM đã áp dụng. Nghiệm mũ chính xác giữ bước ổn định và T không xuống dưới Ta. BOOST chỉ thay PWM; đổi tải chỉ đổi Q.

`CncController` được giữ **nguyên văn** từ sketch gốc: lọc trung bình 3 mẫu, AUTO ≤40°C →30%; 40–50°C →30+4·(T−40); 50–60°C →70+3·(T−50); OVERHEAT 60/57°C; SENSOR_FAULT khi ngoài −55…125°C (bao gồm −127°C) hoặc mẫu cũ ≥2500ms; PWM bảo vệ 255; BOOST 10 giây theo lệnh, nhận duration 1…120 giây như cũ. Mẫu DS18B20 khoảng 1 giây; conversion không chặn. Task mạng vẫn tách khỏi điều khiển. Lưu 16 ID mới nhất mỗi boot để bỏ lệnh trùng mà không kéo dài BOOST.

## MQTT và một nguồn telemetry

| Topic (root `n14/cnc/476196575269685249`) | Nội dung / nguồn |
|---|---|
| `/telemetry` | Chỉ **ESP32 Wokwi** phát; schema 1 và các trường cũ giữ nguyên, thêm trường chip/source/Q |
| `/status` | Online/LWT theo firmware cũ |
| `/ack` | ACK ID + boot_id, thêm heat_watts |
| `/cmd/boost` | Node-RED gửi `{id,device_id:"n14-cnc-01",command:"BOOST",duration:10}` |
| `/cmd/mode` | Node-RED gửi `{id,device_id:"n14-cnc-01",mode:"AUTO"}` |
| `/cmd/simulation` | `{id,device_id,control_source:"SENSOR"}` / `"THERMAL_SIM"`; hoặc `{id,device_id,cnc_load:"IDLE"}` / `"NORMAL_LOAD"` / `"HEAVY_LOAD"` |
| `/cmd/heat` | Bổ sung `{id,device_id:"n14-cnc-01",heat_watts:75}`; giá trị tuyệt đối 0…500W |

`temperature`/`filtered` luôn là đầu vào đang điều khiển; `temperature_source` xác định là `DS18B20_WOKWI` hay `THERMAL_MODEL`. `ds18b20_temperature` và `ds18b20_ok` luôn mô tả cảm biến riêng. Khi chuyển nguồn, firmware xóa bộ lọc ba mẫu nhưng giữ nguyên chốt OVERHEAT và trạng thái BOOST; PWM ở mức bảo vệ cho đến mẫu hợp lệ đầu tiên.

Lệnh publish QoS 1, retain=false, ID mới mỗi thao tác; ACK chỉ được chấp nhận khi khớp ID/boot. Nhận telemetry không phát lại lệnh. Dashboard mới không tạo thêm rule BOOST tự động ở 60°C để tránh trùng rule của dashboard cũ cổng 1880; bảo vệ cục bộ Wokwi giữ nguyên và không cần broker.

Node.js laptop hiện phát `cnc/local-smart-cooling-sim/telemetry` qua broker localhost 1884, không đụng root Wokwi. Runtime mới không khởi tạo hoặc nhập bộ mô phỏng Node.js. Script mở Wokwi kiểm tra nguồn đang chạy và dashboard kiểm tra nhãn/source/boot; khi thấy nhiều boot chồng nhau, dashboard khóa điều khiển và báo CONFLICT tới khi còn nguồn ổn định. Không chạy nhiều tab Wokwi cùng topic. Sau restart/đổi boot có thể phải chờ watchdog để xác nhận phiên mới.

## Broker từ Wokwi

Đã kiểm chứng **Wokwi → HiveMQ public → Node-RED** thực sự, không chỉ ping từ laptop. Firmware dùng WiFi `Wokwi-GUEST`, kênh 6, không mật khẩu. Public Gateway của Wokwi truy cập Internet nhưng không truy cập LAN/localhost của laptop; vì vậy không dùng `127.0.0.1:1884` cho bản Wokwi. Nếu muốn broker local phải dùng Private Gateway và `host.wokwi.internal` theo [tài liệu Wokwi](https://docs.wokwi.com/guides/esp32-wifi); phương án này cần gói hỗ trợ Private Gateway.

HiveMQ public không có xác thực, topic có thể được người khác biết/gửi dữ liệu. Giữ root cũ để tương thích theo yêu cầu; nếu đổi root riêng, phải đổi đồng thời firmware, Node-RED và scripts, build lại. Không dùng broker public cho thông tin nhạy cảm.

## Giữ các chức năng cũ

| Cổng | Chức năng | Lệnh |
|---|---|---|
| 1880 | Node-RED tuần 5–6 cũ, nhiệt DS18B20 | `npm.cmd start` |
| 1881 | Demo laptop Node.js độc lập | `npm.cmd run demo` |
| 1882 | Smart Cooling + Wokwi + nhiệt chip mô hình | `npm.cmd run wokwi` |

`runtime/` gốc, `exports/cnc-flow.json`, `src/engine.js`, `src/dashboard.vue`, mô phỏng Node.js và UI laptop giữ nguyên. Runtime mới ở `wokwi-cooling/runtime`, ID node có tiền tố `wokwi_`; cổng/flow cũ không bị ghi đè. Runtime mới được tạo lại khi khởi động; chỉnh nguồn tại `wokwi-cooling/node-red/` hoặc generator để giữ thay đổi. Log riêng: `wokwi-cooling/logs/history.jsonl`, chưa xoay log.

## Build, kiểm thử và bằng chứng

```powershell
npm.cmd run wokwi:build
npm.cmd run test:wokwi
npm.cmd run test:wokwi:ui
npm.cmd run test:wokwi:live
```

`test:wokwi` đạt 12/12; các bài live Cloud xác nhận BOOST/AUTO/ACK, Node-RED, Thermal Digital Twin sưởi và làm mát, SENSOR_FAULT telemetry sau reboot và healthy telemetry sau khi nối lại cảm biến. Log Serial xác nhận tần số riêng cho TEMP_WARN, OVERHEAT và SENSOR_FAULT; âm thanh thực tế qua loa cần người dùng xác nhận. FINAL hiện tại là project [N14 – CNC Smart Cooling – FINAL](https://wokwi.com/projects/479060655043772417) trên tài khoản của nhóm; source Cloud được đối chiếu SHA256 sau khi mở lại từ Cloud. Báo cáo tổng hợp ở `evidence/final-cloud-acceptance-new.json`.

`npm.cmd run wokwi:pack` tái tạo ZIP Wokwi và flow; `exports/manifest.json` chứa SHA256 của ba file firmware. Launcher tự build firmware, nạp và kiểm tra cả ba file trong phiên Wokwi chưa lưu. Bản project đã lưu trên tài khoản Wokwi không được tự ghi đè. Slider DS18B20 chỉ đổi khi người demo thao tác; BOOST chỉ đổi PWM trong firmware.

Kiểm thử hồi quy:

```powershell
npm.cmd test
npm.cmd run test:integration
npm.cmd run test:simulation
npm.cmd run test:simulation:ui
```

Đọc [TEST-REPORT.md](TEST-REPORT.md) để xem kết quả thực tế. Không tuyên bố tuần 3 đã kiểm thử độc lập vì workspace không có source/test tuần 3 riêng.
