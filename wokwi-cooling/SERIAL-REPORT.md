# Chẩn đoán và sửa Serial Monitor · 17/10/2026

> Bản công khai không kèm raw log, ảnh và backup. Các đường dẫn hồ sơ ghi bằng chữ là mã tra cứu bản lưu riêng của nhóm, không phải liên kết tải file. Kết quả và giới hạn của từng phiên được giữ nguyên.

> Chẩn đoán Serial nhánh trình duyệt ngày 17/10/2026. Nhiệt chip trong các số liệu bên dưới là mô hình, không phải DS18B20 giảm; hướng dẫn Local hiện hành ở [bảng nghiệm thu MQTT Local](../docs/CNC_MQTT_LOCAL_ACCEPTANCE.md).

## Nguyên nhân xác nhận được và giới hạn chẩn đoán

- `scripts/open.cjs` trước bản sửa **chỉ thay sketch.ino**. Nó không nạp diagram.json hoặc libraries.txt trong workspace vào cùng phiên browser.
- Cả `firmware/diagram.json` trước sửa và diagram đọc trực tiếp từ URL đã lưu **không có serialMonitor**. Vì vậy cấu hình `display:always` được nói tới không có trong hai bản đã kiểm tra. Nếu được sửa trong cửa sổ khác nhưng chưa lưu, nó không đi theo launcher mở cửa sổ mới.
- `build-firmware.cjs` trước sửa chép lại diagram từ reference, nên cấu hình Serial thêm riêng vào firmware có thể mất khi build.
- **Không tái hiện được mất UART trong phiên Chrome sạch.** Trước sửa, cùng firmware/wiring đã in log và Serial Monitor tự mở theo mặc định `auto`. TX0/RX0 đúng với pinInfo của ESP32 DevKit v1. Nhận được banner, log LOCAL và telemetry có cùng boot, seq/uptime tăng. Không có bằng chứng rằng Serial.begin không chạy, firmware treo hoặc TX/RX sai. Không kết luận cấu hình thiếu `always` tự nó làm mất toàn bộ log, cũng không kết luận browser của người dùng bị lỗi khi chưa quan sát được đúng cửa sổ đó.
- Có hai tiến trình launcher Wokwi đang tồn tại khi kiểm tra. Điều này cho thấy có nhiều phiên browser, nhưng không đủ để khẳng định hai nguồn telemetry đang phát. Không tự đóng cửa sổ hay xóa thay đổi chưa lưu của người dùng.

Bằng chứng trước sửa: latest-serial-before.json (hồ sơ lưu riêng: `wokwi-cooling/evidence/latest-serial-before.json`), thư mục `directory` chứa `baseline.png`, bản online của ba tệp và source workspace trước sửa. Serial panel được quan sát tại x=750, y=901, rộng 750, cao 199 trên viewport 1500×1100 — ở dưới vùng mạch bên phải, không dưới editor bên trái.

Tài liệu [Wokwi Serial Monitor](https://docs.wokwi.com/guides/serial-monitor) xác nhận mặc định `display:auto` mở khi có output, `display:always` mở khi Start và `collapse:false` không thu gọn ban đầu. Không đổi UART, baud rate hoặc thêm delay theo suy đoán.

## Các thay đổi

| Tệp | Thay đổi |
|---|---|
| `scripts/build-firmware.cjs` | Luôn sinh diagram với display=always, collapse=false; thêm diagnostics khi sinh sketch |
| `scripts/serial-instrumentation.cjs` | Log boot/reset reason, WiFi/MQTT transitions, DATA/state/PWM/BOOST/command/ACK/publish; không đổi controller/mô hình |
| `firmware/sketch.ino` | Bản firmware sinh lại, log từ dữ liệu chạy |
| `firmware/diagram.json` | Thêm serialMonitor ở cấp gốc; wiring/components giữ nguyên |
| `scripts/session-files.cjs` | Nạp cả ba tệp, read-back/SHA256; kiểm chứng panel nhìn thấy và có DATA |
| `scripts/open.cjs` | Dùng loader chung trước Start; lưu bằng chứng của đúng phiên, xác minh Serial thay vì chỉ báo Start |
| `tests/live.cjs` | Nạp đủ tệp; đọc DOM Serial thật, đối chiếu UUID/boot/uptime/nhiệt/PWM với MQTT, chụp ảnh |
| `tests/flow.test.cjs` | Kiểm thử cấu hình Serial và giữ wiring/controller; kiểm tra logging/loader |
| `tests/serial-diagnose.cjs`, `tests/primary-dashboard.cjs` | Chẩn đoán trước sửa và kiểm tra dashboard 1882 hiện hữu |
| `exports/wokwi-project.zip`, `README.md` | Bộ source/diagram mới và hướng dẫn chạy |

Không sửa `CncController`, `ChipThermalModel`, nguồn DS18B20, broker/topic production, flow/runtime hoặc dashboard cũ. Không bấm Save trên Wokwi, không ghi đè dự án đã lưu.

## Kiểm thử đã chạy

**24 kiểm thử logic PASS:** Wokwi 9/9, engine cũ 8/8, mô phỏng laptop 7/7.

**Wokwi + Serial + HiveMQ + Node-RED thật: 10 nhóm PASS.** Dùng topic `n14/cnc/476196575269685249/serial-fix-20261017` và Node-RED runtime/cổng thử riêng để không ngắt phiên người dùng đang chạy. Source thử chỉ thay root topic; controller/thermal/logging giống firmware bàn giao.

- Sketch biên dịch và ESP32 Wokwi chạy thành công.
- Panel Serial được kiểm tra DOM: visible, cao 199px; có banner, boot, WiFi connected/disconnected ban đầu, MQTT connected và DATA cập nhật.
- Log COMMAND/ACK trùng UUID lệnh BOOST trên MQTT; log PWM 255/255 (100.0%) và STATE BOOST.
- 22 dòng DATA hợp lệ được đọc: cùng boot `e46dd22e`, uptime tăng, không thấy panic/watchdog/brownout hoặc reset giữa chừng. Chỉ có POWERON_RESET lúc khởi động.
- BOOST còn lại giảm từ 9261ms tới 257ms; sau đó có `[BOOST] Finished`, AUTO, PWM 77.
- Nhiệt chip **47.73946°C trước BOOST → 42.99913°C trong BOOST → 41.21874°C sau khi hết BOOST**. DS18B20 giữ 25°C. Sau đó chip tăng lại 42.78651°C.
- ACK publish/telemetry gửi thành công, chart/quạt cập nhật; HEAT và AUTO hoạt động.
- File nguồn/runtime/dashboard cũ giữ SHA256; Stop phiên thử khóa nút khi stale.

Toàn bộ log/đối chiếu: latest-serial-live.json (hồ sơ lưu riêng: `wokwi-cooling/evidence/latest-serial-live.json`). Bằng chứng ảnh:

- Serial lúc khởi động (hồ sơ lưu riêng: `wokwi-cooling/evidence/live-1792170876160/serial-startup.png`)
- Serial trong BOOST (hồ sơ lưu riêng: `wokwi-cooling/evidence/live-1792170876160/serial-boost.png`)
- Serial sau BOOST (hồ sơ lưu riêng: `wokwi-cooling/evidence/live-1792170876160/serial-after-boost.png`)
- Log Serial nguyên văn (hồ sơ lưu riêng: `wokwi-cooling/evidence/live-1792170876160/serial.log`)

Listener inventory: serial-process-inventory.json (hồ sơ lưu riêng: `wokwi-cooling/evidence/serial-process-inventory.json`). Tại thời điểm kiểm tra, mỗi cổng 1880/1881/1882/1884/3001 có một listener; cổng 1882 thuộc PID 19080. Không khởi chạy thêm instance trên các cổng này.

## Mở đúng phiên sau sửa

Dashboard 1882 đã chạy thì giữ nguyên. Dừng simulation trong các cửa sổ Wokwi cũ trước khi chạy launcher mới; không cần xóa cửa sổ hoặc thay đổi chưa lưu. Nếu launcher báo nguồn telemetry đang hoạt động, hãy Stop nguồn cũ trước, không bỏ qua chốt này.

```powershell
Set-Location C:\IoT-CNC
npm.cmd run wokwi:open
```

Nếu khởi động lại toàn bộ máy, terminal thứ nhất chạy `npm.cmd run wokwi`, terminal thứ hai chạy `npm.cmd run wokwi:open`. Dashboard: http://127.0.0.1:1882/dashboard/cnc.

Serial nằm dưới mạch mô phỏng bên phải. Launcher chỉ báo **ĐÃ KIỂM CHỨNG** sau khi đã thấy panel và DATA. Log khởi động phải có banner mới; DATA có `boot`/`seq`/`uptime_ms`. Bấm BOOST trên dashboard, đối chiếu cùng UUID trong `[COMMAND]`, `[ACK]`, trạng thái BOOST/PWM 255, `chip_model` giảm dần, rồi Finished/AUTO. Nhiệt chip là mô hình, không phải số đo cảm biến.

Launcher không tự thay firmware trong các cửa sổ cũ đang mở: phải Stop và mở phiên mới để nhận đủ ba tệp đã sửa. Nếu dùng trình duyệt riêng, cần chép cả `sketch.ino` lẫn `diagram.json` vào cùng phiên trước khi Start.
