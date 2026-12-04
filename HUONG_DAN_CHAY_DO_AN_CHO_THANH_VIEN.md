# Hướng dẫn chạy đồ án IoT CNC – Nhóm 14

Dành cho **Dũng, Hoài và Tú** khi cài dự án trên máy Windows mới. Hướng dẫn này dùng source trong ZIP FINAL và project Wokwi hiện tại:

- Wokwi FINAL: <https://wokwi.com/projects/479060655043772417>
- Thư mục ZIP backup trên Google Drive: <https://drive.google.com/drive/folders/10coemAFau54BtEeE3oNoKfGuLWQUHz0T>
- CNC Monitor: <http://127.0.0.1:1882/dashboard/cnc>

> **Lưu ý:** Không cần ESP32 vật lý. Wokwi mô phỏng ESP32 và DS18B20; MQTT truyền qua Internet. Chỉ chạy **một** mô phỏng Wokwi tại một thời điểm vì các phiên dùng chung MQTT topic.

## 1. Phần mềm cần có trên Windows

Cài các phần mềm sau:

1. Windows 10 hoặc 11.
2. **Node.js 22 trở lên**. Bộ cài Node.js có kèm npm.
3. **Visual Studio Code** để mở source và các terminal PowerShell.
4. **Google Chrome** để mở Wokwi và nghe Buzzer.
5. Tài khoản Wokwi để mở mô phỏng. Thành viên chỉ demo thì không cần quyền sửa project.
6. Kết nối Internet để tải npm packages, truy cập Wokwi và kết nối MQTT HiveMQ.

Không cần cài Arduino IDE, Node-RED toàn cục, Git hoặc driver COM để chạy bản mô phỏng này. Node-RED và phụ thuộc của đồ án được cài riêng trong project bằng npm.

## 2. Tải và giải nén ZIP từ Google Drive

1. Mở [thư mục backup của Nhóm 14](https://drive.google.com/drive/folders/10coemAFau54BtEeE3oNoKfGuLWQUHz0T).
2. Tải ZIP mới nhất có tên dạng `N14-CNC-Smart-Cooling-FINAL-<ngày-giờ>.zip`. Nếu thấy nhiều bản, chọn bản có ngày giờ mới nhất.
3. Trong File Explorer, tìm ZIP đã tải, nhấn chuột phải → **Extract All…** → chọn một thư mục riêng, ví dụ `C:\IoT-CNC-N14`.
4. Giữ nguyên ZIP gốc. Không giải nén chồng lên một source cũ; như vậy có thể trộn file từ hai phiên bản.
5. Trong thư mục vừa giải nén, cần thấy `package.json`, `package-lock.json`, `README.md`, `wokwi-cooling` và `SHA256SUMS.json`.

Có thể xác minh source sau khi giải nén theo mục 10.

## 3. Mở source trong VS Code

1. Mở Visual Studio Code.
2. Chọn **File → Open Folder…**.
3. Chọn thư mục gốc vừa giải nén, ví dụ `C:\IoT-CNC-N14` — thư mục có `package.json`.
4. Mở **Terminal → New Terminal**. Chọn PowerShell nếu terminal chưa dùng PowerShell.
5. Kiểm tra Node.js và npm:

```powershell
node --version
npm.cmd --version
```

Node.js cần từ phiên bản 22 trở lên. Nếu lệnh `node` không được nhận diện, cài lại Node.js rồi mở terminal mới.

## 4. Cài packages và kiểm tra source

Trong terminal PowerShell ở thư mục gốc project, cài packages:

```powershell
npm.cmd ci --cache .npm-cache
```

Lệnh này dùng `package-lock.json` để cài đúng phiên bản của đồ án. Sau đó tạo các file Wokwi sinh ra từ source và chạy regression:

```powershell
npm.cmd run wokwi:build
npm.cmd run test:wokwi
```

Kết quả mong đợi của regression là **12 tests passed**. Đây là kiểm tra source trên máy; nó chưa khởi động mô phỏng Cloud.

## 5. Mở Node-RED, CNC Monitor và Wokwi

### Terminal 1: Node-RED cho Wokwi

Mở terminal PowerShell mới trong VS Code, tại cùng thư mục gốc:

```powershell
npm.cmd run wokwi
```

Đợi terminal báo Node-RED đã kết nối tới `mqtt://broker.hivemq.com:1883`.

- Node-RED Editor: <http://127.0.0.1:1882/>
- CNC Monitor dashboard: <http://127.0.0.1:1882/dashboard/cnc>

Mở CNC Monitor trong Chrome. Trước khi Wokwi chạy, dashboard có thể báo offline; trạng thái online sẽ xuất hiện sau khi có telemetry hợp lệ.

Ở bài demo Wokwi, dùng `npm.cmd run wokwi`. Không dùng `npm.cmd start`: đó là Node-RED riêng ở cổng 1880, không phải dashboard ghép với Wokwi ở cổng 1882.

### Mở project FINAL đã lưu trên Cloud

Mở đúng [Wokwi FINAL](https://wokwi.com/projects/479060655043772417) trong Chrome, rồi bấm **Start the simulation**. Đây là source đã lưu trên Cloud; không chọn **Save a Copy** và không cần Save khi demo.

### Chạy bằng source trong ZIP

Có thể dùng launcher để nạp ba file source từ ZIP vào editor của cùng project rồi chạy:

```powershell
npm.cmd run wokwi:open
```

Launcher kiểm tra source và tránh mở thêm mô phỏng nếu đã thấy một ESP32 khác phát telemetry trên topic. Launcher không lưu thay đổi lên Cloud. Chọn **một trong hai cách chạy Wokwi**: mở Cloud và bấm Start, hoặc dùng launcher; không chạy cả hai cùng lúc.

## 6. Demo SENSOR, THERMAL_SIM, AUTO, BOOST, OVERHEAT và Buzzer

Nên để tab Wokwi và CNC Monitor mở, không để Wokwi Pause hoặc chạy ở tab bị đóng. Tất cả bước dưới đây thực hiện trong mô phỏng, không phải trên máy CNC thật.

1. **SENSOR:** đây là nguồn điều khiển mặc định. DS18B20 Wokwi khởi đầu khoảng 25°C; chỉnh nhiệt bằng cách bấm vào cảm biến và dùng slider. Giá trị DS18B20 không tự thay đổi khi nhấn BOOST.
2. **AUTO:** quạt tự thay đổi PWM theo nhiệt. Ở 25°C thường thấy raw PWM khoảng 77/255 (30.2%). Dashboard hiển thị riêng DS18B20 và nhiệt của Thermal Digital Twin.
3. **THERMAL_SIM:** trong CNC Monitor, chọn nguồn mô hình. Thermal Digital Twin thay đổi nhiệt theo tải và PWM; DS18B20 vẫn được hiển thị riêng, không bị thay bằng nhiệt mô hình.
4. **Làm nóng/làm mát Twin:** ở `THERMAL_SIM`, chọn `HEAVY_LOAD` để làm tăng nhiệt; chọn `IDLE` để mô hình nguội. Quá trình diễn ra theo thời gian, không nhảy nhiệt tức thời.
5. **BOOST:** nhấn nút BOOST trên CNC Monitor. Dashboard gửi lệnh, chờ ACK; quạt lên PWM raw 255 (100%) trong 10 giây, rồi firmware trở lại AUTO. Nhấn AUTO để hủy BOOST sớm và chuyển về chế độ tự động.
6. **OVERHEAT:** quay về `SENSOR`, tăng DS18B20 lên 60°C. Firmware chốt OVERHEAT và tăng PWM tối đa. Hạ xuống 59°C thì vẫn còn chốt; hạ về 57°C hoặc thấp hơn thì nhả chốt.
7. **Buzzer:** dưới 50°C còi im; từ 50°C đến dưới 60°C có bíp ngắn định kỳ; OVERHEAT có nhịp riêng; SENSOR_FAULT có nhịp riêng. Ở 57°C chốt OVERHEAT đã nhả nhưng còi vẫn phát cảnh báo nhiệt thường vì nhiệt còn trên 50°C. Hạ xuống dưới 50°C để còi tắt.
8. Để nghe, bật âm lượng Windows và Chrome, bỏ mute tab Wokwi, giữ simulation chạy. Buzzer nối GPIO18; DS18B20 GPIO4 và PWM quạt GPIO16.

**Demo SENSOR_FAULT (tùy chọn):** Dừng simulation, mở `diagram.json` trong editor Wokwi, ngắt các dây DS18B20/pull-up để mô phỏng mất cảm biến rồi Start lại. Không Save thay đổi này lên Cloud. Kỳ vọng `SENSOR_FAULT`, PWM raw 255, telemetry `sensor_ok=false` và nhịp Buzzer riêng. Sau demo, Stop, khôi phục toàn bộ `wokwi-cooling/firmware/diagram.json` vào editor rồi Start lại; nếu không chắc đang sửa bản chưa lưu, bỏ qua bước này và chỉ trình bày bằng báo cáo kiểm thử.

## 7. Kiểm tra MQTT và ACK

Đồ án dùng broker `broker.hivemq.com:1883`, device ID `n14-cnc-01` và topic gốc:

```text
n14/cnc/476196575269685249
```

Để kiểm tra luồng dữ liệu:

1. Trong Serial Monitor của Wokwi, kiểm tra có các dòng `[WIFI] Connected`, `[MQTT] Connected` và `[TELEMETRY] Sent`.
2. Trong CNC Monitor, đợi trạng thái **ONLINE**, nhiệt độ mới, trạng thái quạt và thời điểm nhận telemetry.
3. Bấm BOOST hoặc AUTO trên dashboard. Trong bảng **Lệnh & phản hồi MQTT**, tìm lệnh vừa gửi và ACK có cùng ID.
4. ACK được chấp nhận sẽ báo `accepted: true`; BOOST thường phản hồi PWM 255, AUTO phản hồi PWM theo nhiệt hiện tại.

Các topic quan trọng để đối chiếu:

| Mục đích | Topic |
|---|---|
| Telemetry thiết bị | `n14/cnc/476196575269685249/telemetry` |
| ACK lệnh | `n14/cnc/476196575269685249/ack` |
| Lệnh BOOST | `n14/cnc/476196575269685249/cmd/boost` |
| Lệnh AUTO | `n14/cnc/476196575269685249/cmd/mode` |
| Nguồn SENSOR/THERMAL_SIM và tải Twin | `n14/cnc/476196575269685249/cmd/simulation` |

Không chạy Node.js simulation trên cùng topic, không mở hai phiên ESP32 Wokwi cùng lúc. Telemetry trùng có thể làm dashboard khóa nút điều khiển để tránh gửi lệnh tới nhầm phiên.

## 8. Lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| Không có telemetry hoặc dashboard báo offline | Xác nhận `npm.cmd run wokwi` còn chạy; kiểm tra Wokwi đã Start và tab không bị Pause; xem Serial có Wi‑Fi/MQTT Connected và Telemetry Sent. Giữ tab Wokwi hiện rõ trong Chrome. Chờ vài giây để broker và dashboard nhận mẫu mới. |
| MQTT mất kết nối | Kiểm tra Internet và dòng `[MQTT]` trong Serial/terminal Node-RED. Chờ reconnect. Nếu vẫn mất, Stop rồi Start lại một phiên Wokwi; không mở thêm phiên khác trong lúc phiên cũ còn phát. |
| Cổng 1882 bị chiếm | Lệnh `npm.cmd run wokwi` sẽ báo cổng bận và không dừng ứng dụng đang dùng cổng đó. Có thể dùng cổng 1886 trong terminal PowerShell: `$env:WOKWI_RED_PORT = '1886'`, rồi chạy `npm.cmd run wokwi`. CNC Monitor khi đó ở `http://127.0.0.1:1886/dashboard/cnc`. |
| Wokwi hiện Pause/Resume | Bấm **Resume** để ESP32 tiếp tục chạy. Pause có thể làm telemetry ngừng dù tab vẫn mở. |
| Node-RED Editor kẹt “Loading Nodes 37/66” | Đợi terminal báo Node-RED đã khởi động xong, rồi nhấn **Ctrl+F5** ở Editor. Không cần cài `tslib` thủ công. CNC Monitor dashboard có thể mở riêng ở `/dashboard/cnc`. |
| Dashboard stale hoặc nút bị khóa | Dashboard chủ ý ẩn số liệu cũ khi telemetry quá 5 giây. Khôi phục kết nối Wokwi/MQTT và chờ telemetry mới; không gửi lặp lệnh khi ACK chưa về. |
| Không nghe Buzzer | Bật âm lượng hệ thống, bỏ mute Chrome/tab, đảm bảo simulation đang chạy và Wokwi chưa Pause. Thử 55°C rồi 60°C. Kiểm tra Serial có trạng thái cảnh báo; ở 45°C còi phải im. |

## 9. Dừng hệ thống an toàn

1. Nhấn **Stop the simulation** trong Wokwi trước để dừng publisher MQTT.
2. Ở terminal đang chạy `npm.cmd run wokwi`, nhấn **Ctrl+C** để dừng Node-RED.
3. Nếu chạy `npm.cmd run wokwi:open`, nhấn **Ctrl+C** ở terminal launcher; launcher sẽ dừng simulation của phiên đó.
4. Không dùng `taskkill /IM node.exe` hoặc tắt toàn bộ Node.js; có thể dừng ứng dụng khác không liên quan.

## 10. Khôi phục source khi chuyển sang máy khác

1. Tải ZIP mới nhất từ [thư mục backup Drive](https://drive.google.com/drive/folders/10coemAFau54BtEeE3oNoKfGuLWQUHz0T) và giải nén vào một thư mục mới.
2. Mở thư mục có `package.json` bằng VS Code.
3. Mở PowerShell tại thư mục gốc và xác minh các file theo manifest trong ZIP:

```powershell
$backupManifest = Get-Content -Raw .\SHA256SUMS.json | ConvertFrom-Json
$projectRoot = (Get-Location).Path
foreach ($entry in $backupManifest.files) {
    $filePath = Join-Path $projectRoot ($entry.path -replace '/', '\')
    $actualHash = (Get-FileHash -LiteralPath $filePath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualHash -ne $entry.sha256) { throw "Sai SHA256: $($entry.path)" }
}
Write-Output 'Source đã khớp SHA256.'
```

4. Cài lại packages bằng `npm.cmd ci --cache .npm-cache`.
5. Chạy `npm.cmd run wokwi:build` và `npm.cmd run test:wokwi`. Sau đó làm theo mục 5 để mở Node-RED, Wokwi và CNC Monitor.
6. Mở đúng project Cloud FINAL ở URL đầu tài liệu. Không tạo project thay thế, không chọn Save a Copy và không Save các thay đổi demo chưa được duyệt.

ZIP gồm source, cấu hình, hướng dẫn, báo cáo và `SHA256SUMS.json`; không kèm `node_modules`. Vì vậy cần chạy `npm.cmd ci` trên máy mới. Firmware và cấu hình MQTT đã được đóng gói; không cần viết lại source.
