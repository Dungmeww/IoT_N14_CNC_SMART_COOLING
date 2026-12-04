# CNC Smart Cooling · laptop demo

**SIMULATION MODE – DỮ LIỆU GIẢ LẬP.** Không dùng cổng COM, ESP32, DS18B20 hoặc quạt vật lý. Node.js mô phỏng bộ điều khiển, cảm biến và hệ nhiệt; Node-RED CNC Monitor gửi lệnh qua MQTT, nhận telemetry/ACK và hiển thị quạt cùng biểu đồ. Dashboard này dùng FlowFuse Dashboard sẵn có của dự án.

## Khởi chạy trong VS Code / PowerShell

```powershell
Set-Location C:\IoT-CNC
# Chỉ cần khi node_modules chưa được cài:
npm.cmd ci --cache .npm-cache
npm.cmd run demo
```

Giữ terminal mở. Đợi dòng `Started flows` và `Connected to broker`.

- Dashboard mô phỏng: **http://127.0.0.1:1881/dashboard/cnc**
- Editor Node-RED mô phỏng: http://127.0.0.1:1881/
- API trạng thái / thông số: http://127.0.0.1:3001/api/state
- Broker MQTT cục bộ: `mqtt://127.0.0.1:1884`, tự khởi chạy cùng demo; không cần Internet.
- Node-RED cũ tiếp tục dùng cổng **1880** và lệnh **`npm.cmd start`** như trước.

Ctrl+C dừng demo. Không dừng tất cả tiến trình node.exe. Khi cổng bận, script thoát và báo lỗi, không kết thúc ứng dụng khác. Có thể đổi cổng trước khi chạy:

```powershell
$env:SIM_RED_PORT = '1882'
$env:PORT = '3002'
$env:MQTT_URL = 'mqtt://127.0.0.1:1885'
npm.cmd run demo
```

## Demo BOOST từng bước

1. Mở dashboard cổng 1881, kiểm tra nhãn **SIMULATION MODE**, MQTT đã kết nối và cảm biến ảo OK.
2. Bấm **Đặt lại demo**. Nhiệt ban đầu 45°C, môi trường 25°C, nguồn nhiệt 75W, tốc độ 1×. Đợi khoảng 8–15 giây để biểu đồ ghi nhận nhiệt tăng và AUTO điều chỉnh PWM.
3. Ghi nhận nhiệt độ và PWM raw. Bấm **BOOST 10 giây** trên Node-RED. Lệnh có UUID mới được publish MQTT với QoS 1, `retain=false`.
4. Bảng lệnh chuyển từ chờ ACK sang được chấp nhận. Telemetry xác nhận `BOOST`, raw PWM **255**, PWM **100%**; quạt ảo quay nhanh hơn. Màu nền nhạt trên biểu đồ đánh dấu giai đoạn BOOST.
5. Quan sát khoảng 5–10 giây: với thông số mặc định, nhiệt giảm dần theo mô hình. Lệnh BOOST không trực tiếp sửa nhiệt độ.
6. Sau 10 giây thực, bộ điều khiển tự trở lại AUTO. PWM giảm theo nhiệt độ; nguồn nhiệt tiếp tục hoạt động nên nhiệt dần tăng lại về điểm cân bằng. Hai biểu đồ giữ tối đa 360 mẫu để so sánh trước/trong/sau BOOST.
7. Thử BOOST rồi **Về AUTO / tắt BOOST** để hủy sớm. Thử nút lỗi cảm biến rồi kết nối lại: `SENSOR_FAULT`, nhiệt `—`, raw 255, sau đó phục hồi.
8. Để minh họa giới hạn làm mát, đặt nguồn nhiệt **500W**, tốc độ **5×**, bấm **Áp dụng**. Nhiệt vẫn có thể tăng dù PWM 100%; khi đạt 60°C xuất hiện OVERHEAT. Bấm **Đặt lại demo** để quay về kịch bản chuẩn.

Tốc độ mô hình chỉ nhân thời gian của hệ nhiệt. BOOST vẫn dài 10 giây thực, không nhân theo tốc độ mô hình. Giá trị PWM chỉ là lệnh điều khiển; tốc độ quạt hoạt ảnh là minh họa, không phải số đo RPM.

## Kiến trúc và sự tương thích

```mermaid
flowchart LR
  UI[Node-RED CNC Monitor] -->|BOOST / AUTO, UUID, QoS 1| MQ[MQTT broker]
  MQ --> C[Node.js controller mô phỏng ESP32]
  C -->|PWM 0..255| P[Mô hình cân bằng nhiệt / quạt ảo]
  P -->|Nhiệt độ cảm biến ảo| C
  C -->|Telemetry + ACK| MQ
  MQ --> UI
```

`scripts/build-flow.js` tái sử dụng bộ engine Node-RED tuần 6 hiện có, tạo bản riêng với ID `sim_*`, topic mô phỏng và UI mới. Flow được tạo tự động trong `smart-cooling/runtime/flows.json`; thay đổi tùy chỉnh trong runtime demo có thể bị tạo lại khi khởi động. Sửa nguồn trong `smart-cooling/node-red/` để giữ thay đổi. Runtime gốc `C:\IoT-CNC\runtime`, flow export gốc, dashboard cũ và firmware Wokwi giữ nguyên.

| Thành phần | Đường dẫn |
|---|---|
| Bộ điều khiển giữ thuật toán cũ | `backend/controller.js` |
| Cân bằng nhiệt | `backend/thermal.js` |
| Thiết bị mô phỏng + MQTT client riêng | `backend/simulator.js` |
| MQTT monitor, watchdog, HTTP/WebSocket | `backend/server.js` |
| UI Node-RED: quạt, biểu đồ, lệnh, thử lỗi | `node-red/dashboard.vue` |
| Tạo flow từ engine cũ | `scripts/build-flow.js` |
| Hằng điều khiển đã đối chiếu | `config/control.json` |
| Thông số nhiệt minh họa | `config/simulation.json` |
| Bản trích sketch đã lưu, dùng đối chiếu | `docs/original-wokwi.ino` |

Mặc định dùng topic `cnc/local-smart-cooling-sim`; device `smart-cooling-sim`. Telemetry luôn có `source:"SIMULATION"`, `schema:1`, `boot_id`, `seq`, nhiệt, PWM và trạng thái theo schema cũ. Giữ nguyên hậu tố `/telemetry`, `/status`, `/ack`, `/cmd/boost`, `/cmd/mode`; bổ sung `/cmd/simulation` để chỉnh mô hình. Topic cũ `n14/cnc/476196575269685249` vẫn dành cho luồng cũ. Việc tách topic ngăn Wokwi/flow cũ nhận nhầm dữ liệu hoặc lệnh demo.

| Điều kiện / quy tắc firmware cũ | Bản mô phỏng |
|---|---|
| AUTO T ≤40°C | 30% → raw 77 |
| 40<T≤50°C | P = 30 + 4·(T−40) |
| 50<T<60°C | P = 70 + 3·(T−50) |
| Đầu vào nội suy | Trung bình 3 mẫu hợp lệ, lấy mẫu khoảng 1 giây |
| Raw PWM | round(P·255/100); hiển thị % = raw/255·100 |
| BOOST | 100% trong 10 giây; AUTO hủy sớm |
| OVERHEAT | Nhiệt thô ≥60°C, chốt tới ≤57°C, PWM 255 |
| SENSOR_FAULT | -127°C, ngoài −55…125°C, không hữu hạn hoặc mẫu cũ ≥2500ms; PWM 255 |
| Thứ tự ưu tiên | SENSOR_FAULT → OVERHEAT → BOOST → AUTO |
| Rule giám sát Node-RED | ≥60°C gửi BOOST một lần; mở chốt khi ≤57°C |
| Mất telemetry | Sau khoảng 5–6 giây ẩn giá trị / khóa nút |
| ACK | Đối chiếu UUID + boot; timeout 8 giây; không phát lại tự động |

ID trùng không kéo dài BOOST. Bộ mô phỏng lưu 256 ID mới nhất trong RAM, mất khi reset; giới hạn cũ của firmware là 16. Reconnect MQTT tự động, không có vòng lặp từ telemetry sang nút BOOST; rule quá nhiệt vẫn hoạt động theo chốt cũ. Khi mất broker, mô hình và điều khiển cục bộ tiếp tục chạy.

## Mô hình nhiệt

Phương trình: **C·dT/dt = Q − (k₀ + kfan·u)·(T − Ta)**, với `u = PWM_raw/255`.

Mặc định: C=45 J/°C, Q=75 W, k₀=0.35 W/°C, kfan=4 W/°C, Ta=25°C. Đây là thông số minh họa, **không phải số đo thực nghiệm**. Với `k=k₀+kfan·u`, nghiệm trong một bước có PWM không đổi:

`T_next = Ta + Q/k + (T_current − Ta − Q/k)·exp(−k·dt/C)`.

Tích phân bước khoảng 250ms, lấy mẫu cảm biến và phát telemetry khoảng 1 giây. BOOST chỉ tăng u; nhiệt đi theo phương trình. Quạt làm nhiệt tiến về môi trường; khi vật lạnh hơn môi trường, trao đổi nhiệt có thể làm nó ấm lên. Khi Q lớn hơn công suất tản nhiệt tại nhiệt độ hiện tại, nhiệt vẫn tăng dù đang BOOST.

## Dùng HiveMQ thay broker laptop

```powershell
Set-Location C:\IoT-CNC
Copy-Item smart-cooling\.env.example smart-cooling\.env
```

Sửa `smart-cooling/.env`:

```dotenv
EMBEDDED_BROKER=false
MQTT_URL=mqtt://broker.hivemq.com:1883
SIM_TOPIC_ROOT=cnc/your-unique-project-id/simulation
```

Sau đó `npm.cmd run demo`. Simulator, backend và Node-RED cùng nhận cấu hình broker/topic; không phải sửa flow thủ công. Broker public không có thông tin đăng nhập và người khác có thể thấy/gửi dữ liệu trên topic; dùng ID riêng. HiveMQ Cloud: dùng `mqtts://your-cluster-host:8883`, `MQTT_USERNAME`, `MQTT_PASSWORD`; Node-RED bật TLS xác minh chứng chỉ. Không commit `.env`.

Nếu muốn import vào một Node-RED khác: `npm.cmd run demo:build`, import `smart-cooling/exports/simulation-flow.json`, kiểm tra broker config và đường dẫn dashboard tránh trùng. Cách chạy tự động cổng 1881 đã tích hợp sẵn; không cần import vào cổng 1880. Không chạy hai bộ mô phỏng cùng topic.

## Kiểm thử và bằng chứng

```powershell
Set-Location C:\IoT-CNC
npm.cmd test
npm.cmd run test:integration
npm.cmd run test:simulation
npm.cmd run test:simulation:ui
```

Hai lệnh đầu là kiểm thử hồi quy engine/UI cũ. Kiểm thử UI mới chạy Chrome thật, Node-RED thật, broker localhost và bộ mô phỏng đầy đủ trong runtime/cổng riêng. Chrome mặc định tại `C:\Program Files\Google\Chrome\Application\chrome.exe`; đổi bằng biến `CHROME_PATH` nếu cần.

`smart-cooling/test-results/latest.json` ghi báo cáo gần nhất; thư mục run chứa ảnh trong BOOST, ảnh mobile, telemetry MQTT, log Node-RED và SHA256 các file cũ trước/sau. Log chạy demo ở `smart-cooling/logs/events.jsonl` và `node-red-history.jsonl` (append-only, chưa xoay log). Đọc `TEST-REPORT.md` cùng thư mục để xem kết quả đã thực sự chạy.

Workspace hiện chỉ có tab tuần 5–6, không có mã/bộ kiểm thử tuần 3 độc lập. Vì vậy có thể kiểm chứng các file/runtime cũ không bị sửa và hồi quy tuần 6, nhưng không khẳng định đã chạy thử chức năng tuần 3 ngoài workspace. Demo không cần và không kiểm thử phần cứng.

Tài liệu nền: [Node-RED runtime configuration](https://nodered.org/docs/user-guide/runtime/configuration), [FlowFuse ui-template](https://dashboard.flowfuse.com/nodes/widgets/ui-template.html), [MQTT.js](https://github.com/mqttjs/MQTT.js).
