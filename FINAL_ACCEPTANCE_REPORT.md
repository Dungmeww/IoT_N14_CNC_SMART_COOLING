# CNC Smart Cooling — nghiệm thu runtime

> Bản công khai không kèm raw log, ảnh và backup. Các đường dẫn hồ sơ ghi bằng chữ là mã tra cứu bản lưu riêng của nhóm, không phải liên kết tải file. Kết quả và giới hạn của từng phiên được giữ nguyên.

> Báo cáo lịch sử runtime web ngày 27/11/2026. Dòng NOT READY và các FAIL/BLOCKED bên dưới giữ theo đúng lần chạy đó; trạng thái Local mới nhất ở [bảng nghiệm thu MQTT Local](docs/CNC_MQTT_LOCAL_ACCEPTANCE.md).

**NOT READY FOR DEMO** · cập nhật 2026-11-27T18:13:24.912813+07:00.

Các kết quả dưới đây chỉ lấy từ run đúng SHA256 bridge mới nhất. PASS của runner cũ được rà soát lại bằng MQTT/readback; không sửa hoặc xóa log gốc.

| Bài | Kết quả | Bằng chứng / ghi chú |
|---|---|---|
| Phiên/Serial/MQTT/Dashboard đúng thiết bị | **PASS** | {"boot": "750a680b", "url": "https://wokwi.com/projects/479060655043772417"} |
| 5 chu kỳ MANUAL → MODEL | **PASS** | [{"manual": 50, "sensor": 48, "model": 46.76411, "boot": "750a680b", "seq": 18}, {"manual": 52, "sensor": 49.25, "model": 48.08178, "boot": "750a680b", "seq": 27}, {"manual": 54, "sensor": 50.75, "model": 49.15478, "boot": "750a680b", "seq": 36}, {"manual": 56, "sensor": 52.25, "model": 50.0625, "boot": "750a680b", "seq": 45}, {"manual": 58, "sensor": 53.5, "model": 50.88847, "boot": "750a680b", "seq": 54}] |
| BOOST10 hậu sửa | **PASS** | {"id": "98f8e773-7c92-47e0-93f4-63eee29c5c1b", "boot": "750a680b", "sensor_before": 44.5, "sensor_after": 40.25} |
| BOOST60 hậu sửa | **PASS** | {"id": "eaf2b4c2-9a1b-48d3-ac5b-3a2c32ea063e", "boot": "750a680b", "sensor_before": 40.25, "sensor_after": 36.5} |
| BOOST liên tiếp | **PASS** | ["7c0de30c-8190-442e-b873-9da661399a6e", "ab78af9e-2335-412a-8e6f-e95762c36576"] |
| BOOST sau refresh | **PASS** | {"id": "395eedde-57e4-4e62-a596-e49a16038434", "boot": "750a680b", "sensor_before": 36.5, "sensor_after": 36.75} |
| HEAVY225 + OVERHEAT + kích hoạt buzzer | **PASS** | {"heat_watts": 225, "sensor": 62.5, "buzzer": "Serial tone2400Hz; audible output not independently measured"} |
| MANUAL62/58/57 + bảo vệ AUTO/BOOST | **PASS** | wokwi-cooling\evidence\acceptance-live-2026-11-27T10-48-27-536Z\results.json |
| Ngắt DS + SENSOR_FAULT/PWM255 + phục hồi | **PASS** | {"mechanism": "Preview-only DS wire removal; restored original diagram; never Cloud Save"} |
| Dừng/nối bridge + nhiệt DS giảm thật | **PASS** | {"id": "7d4ce375-5058-4ac7-9ae5-ddb12fea3c4b", "boot": "f16e521b", "sensor_before": 44.25, "sensor_after": 40.25} |
| ESP MQTT offline/reconnect, không BOOST tự phát | **PASS** | wokwi-cooling\evidence\acceptance-live-2026-11-27T10-48-27-536Z\results.json |
| Ngắt riêng Node-RED MQTT, phục hồi flow gốc | **PASS** | {"boot": "f16e521b", "method": "Temporary inject/action nodes; original flow restored and verified"} |
| Pause → stale → Resume | **BLOCKED** | No unambiguous supported Pause control; did not guess controls |
| Ổn định10phút với readback thực | **FAIL** | MODEL requires fresh actual DS readback throughout stability |
| Demo MODEL/NORMAL/AUTO + readback mới | **PASS** | {"last_command_id": "301232c2-3b74-412f-9343-775cbbcd81ce", "schema": 1, "device_id": "n14-cnc-01", "boot_id": "f16e521b", "seq": 84, "uptime_ms": 84666, "temperature": 33.5, "filtered": 32.91667, "pwm_raw": 77, "pwm": 30.2, "state": "AUTO", "mode": "AUTO", "sensor_ok": true, "overheat": false, "boost_remaining_ms": 0, "ds18b20_temperature": 33.5, "ds18b20_ok": true, "control_source": "SENSOR", "temperature_source": "DS18B20_WOKWI", "sensor_drive": "MODEL", "firmware_revision": "ds-loop-v1", "cnc_load": "NORMAL_LOAD", "source": "WOKWI", "chip_temperature": 35.98505, "chip_temperature_source": "THERMAL_MODEL", "heat_watts": 50, "ambient_temperature": 25, "chip_overheat": false} |
| 3 Ctrl+C/start: SIGINT, PID, lock và port1882 | **BLOCKED** | 0/3 phiên đã có bằng chứng dừng riêng biệt |
| Console Wokwi: chẩn đoán lỗi mô phỏng | **BLOCKED** | 46502 thông báo UNIMPLEMENTED đã ghi nhận; chưa ánh xạ PC/opcode tới ELF, chưa xác minh là vô hại. Không sửa firmware theo phỏng đoán. |

## Nguồn bằng chứng

TEST_RESULTS.json (hồ sơ lưu riêng: `TEST_RESULTS.json`) chứa đường dẫn từng run, hash phiên bản, đánh giá lại và lỗi lịch sử. Trong mỗi thư mục run: results.json là log gốc, assessment.json là kết luận rà soát, mqtt.jsonl là MQTT thật có nhãn retain, ảnh PNG và Serial TXT theo từng bước. Không coi retained là realtime; CSV chỉ append mẫu khớp boot Serial đã xác minh và khử trùng boot+seq.

- `wokwi-cooling\evidence\acceptance-live-2026-11-27T10-23-07-470Z`: boot `e15e72ae`, kết thúc `2026-11-27T10:23:12.671Z`.
- `wokwi-cooling\evidence\acceptance-live-2026-11-27T10-28-12-805Z`: boot `755ef787`, kết thúc `2026-11-27T10:44:26.475Z`.
  Biểu đồ sensor/model/PWM (hồ sơ lưu riêng: `wokwi-cooling/evidence/acceptance-live-2026-11-27T10-28-12-805Z/LIVE_THERMAL_PWM.png`) — không nối giữa các boot.
- `wokwi-cooling\evidence\acceptance-live-2026-11-27T10-48-27-536Z`: boot `750a680b`, kết thúc `2026-11-27T10:56:39.476Z`.
  Biểu đồ sensor/model/PWM (hồ sơ lưu riêng: `wokwi-cooling/evidence/acceptance-live-2026-11-27T10-48-27-536Z/LIVE_THERMAL_PWM.png`) — không nối giữa các boot.

## Dữ liệu và giới hạn

THERMAL_TEST.csv hiện có 939 mẫu;113 mẫu gốc được bảo toàn nguyên byte. BOOST cũ45.25→44.00°C/10s và45.25→36.50°C/60s vẫn giữ, nhưng không dùng thay hồi quy source mới. Các đồ thị lịch sử khóa bootb9709a93; đồ thị mới dùng thời gian nhận MQTT thật và tách series theo boot.

MODEL duy nhất nằm trên ESP32; bridge chỉ cập nhật public DS range, ESP32 đọc lại DallasTemperature rồi phát telemetry. DS có lượng tử hóa và trễ transport; sai lệch với model hiện tại có thể lớn trong chuyển tải nhanh. Không thay sensor bằng model và không đổi hệ số. NORMAL50W ởPWM255 có cân bằng lý thuyết36.49°C; HEAVY225W≈76.72°C, nên full fan vẫn có thể nóng lên. OVERHEAT rawDS>=60°C, thoát<=57°C, SENSOR_FAULT timeout2500ms/PWM255.

51 ca khác nhau đã PASS cục bộ qua các lượt; lớp unit/flow/syntax không thay runtime. Chưa đo âm thanh trực tiếp; không có API invalid-sensor được xác minh. Console UNIMPLEMENTED vẫn là vấn đề chưa đóng nếu xuất hiện. Không kết luận READY khi còn hàng bắt buộc chưa PASS.

## Chạy và bàn giao

```powershell
Set-Location C:\IoT-CNC
npm.cmd run cooling
```

Dashboard: http://127.0.0.1:1882/dashboard/cnc · Wokwi: https://wokwi.com/projects/479060655043772417. Ctrl+C dừng đúng terminal. Không Save Cloud. [Hướng dẫn/checklist](DEMO_GUIDE.md), [bản sửa và nguyên nhân](BUG_FIX_REPORT.md).
