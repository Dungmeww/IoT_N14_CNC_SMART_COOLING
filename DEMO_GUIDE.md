# CNC Smart Cooling — khởi chạy và checklist nghiệm thu

**Chưa READY FOR DEMO.** Đọc FINAL_ACCEPTANCE_REPORT.md trước khi trình bày; các hàng dưới là thao tác/kết quả mong đợi, không phải PASS đã đạt.

## Khởi chạy / dừng

```powershell
Set-Location C:\IoT-CNC
npm.cmd run cooling
```

Giữ terminal mở. Chờ `NODE_RED_READY`, MQTT connected, `CLOUD_PREFLIGHT`, `WOKWI_READY`. Mở http://127.0.0.1:1882/dashboard/cnc và cửa sổ Wokwi do launcher tạo, URL https://wokwi.com/projects/479060655043772417. Không mở thêm simulator. Project chỉ unsaved preview; không bấm Save.

Dừng bằng Ctrl+C trong đúng terminal này, chờ các tiến trình con/cửa sổ Wokwi do launcher tạo kết thúc rồi mới chạy lại. Không taskkill toàn bộ Chrome/Node; không đóng app khác. Launcher từ chối trùng lock/port/topic; không xóa lock khi chưa xác minh owner. Nếu `connack timeout`: bản vá hiện thử lại trên cùng client trong60s, sau đó báo lỗi thật và dọn phiên; không đổi broker/firewall.

MODEL: chọn MODEL trên Dashboard, chờ telemetry đúng command ID xác nhận; bridge cần2 frame mới hợp lệ và kiểm tra Serial cùng boot. Banner/readback log phải xác nhận đang cập nhật, không chỉ select đã đổi. MANUAL: chọn MANUAL, chờ telemetry xác nhận và banner nhả quyền; mới chỉnh DS18B20 trên đúng Wokwi. Khi trở lại MODEL, model seed từ nhiệt DS hiện tại; chờ readback DS thay đổi. Không chỉnh tay khi MODEL đang sở hữu cảm biến.

## Checklist thao tác và kết quả mong đợi

| Bài | Thao tác | Kết quả mong đợi / bằng chứng cần lưu |
|---|---|---|
| Kết nối | Chờ telemetry mới, đối chiếu Serial/boot/device/topic | Cùng n14-cnc-01, boot và seq tăng; không lấy retained làm realtime |
|5 chu kỳ nguồn | MODEL→MANUAL, chỉnh DS từng mức45/50/55/58/62°C nếu UI cho phép, rồi MODEL | MANUAL không có bridge write; ESP đọc DS mới; MODEL không đứng nhiệt cũ, mỗi sensor event có readback, không chồng write |
| BOOST10 | NORMAL50W, nhiệt khoảng45°C; bấm BOOST10 | ID/ACK/telemetry khớp, PWM255, countdown theo thời gian mô phỏng, DS giảm rồi AUTO; không chỉ model giảm |
| BOOST60 | Điều kiện tương tự, BOOST60 | Đủ60giây mô phỏng, DS giảm, hết hạn AUTO; so sánh mẫu đầu/cuối và lag |
| BOOST liên tiếp | Bấm lại sau khi lệnh trước xác nhận; lặp sau MANUAL→MODEL và refresh | Lệnh mới riêng ID, countdown đúng; không có lệnh tự phát hoặc command cũ chạy lại |
| IDLE/NORMAL/HEAVY | Đổi từng tải, chờ command telemetry | Heat5/50/225W; sensor/model diễn biến phù hợp actual PWM |
| HEAVY BOOST | MODEL HEAVY225W, thử BOOST | PWM255; có thể vẫn nóng lên. Tản tối đa cân bằng≈76.72°C, không bắt buộc hạ nhiệt |
| OVERHEAT model | HEAVY tới DS>=60°C | OVERHEAT, PWM255, cảnh báo và buzzer2400Hz theo nhịp; chụp cả Serial/DS/Dashboard |
| OVERHEAT manual | MANUAL, chỉnh DS60°C trên đúng tab | ESP đọc60, OVERHEAT255; AUTO/BOOST không hạ PWM an toàn |
| Hysteresis | Giữ MANUAL ở58°C rồi57°C, chờ mẫu/telemetry |58 vẫn OVERHEAT, <=57 thoát khi sensor hợp lệ; không ép dashboard state |
| Sensor fault | Trong unsaved preview đã dừng, ngắt dây data DS; chạy lại rồi phục hồi dây gốc | SENSOR_FAULT/PWM255, cảnh báo; phục hồi đọc DS. Không lưu Cloud. Startup fault tạm không đủ thay bài này |
| Invalid sensor | Chỉ dùng lỗi mà Wokwi thật sự hỗ trợ | UI -55..125 đều hợp lệ; không forge telemetry hoặc vượt range để đạt PASS |
| ESP MQTT loss | Ngắt transport riêng của thiết bị bằng công cụ được phép, không đụng broker công cộng | Offline/stale, bridge dừng; phục hồi fresh boot/seq hợp lệ, không BOOST ngoài ý muốn |
| Node-RED MQTT loss | Chỉ ngắt client MQTT Node-RED của dự án, rồi nối lại | Broker offline hiển thị riêng; retained không làm ONLINE, fresh telemetry khôi phục |
| Bridge dừng | Dừng transport của đúng phiên bằng cơ chế được phép | Banner bridge unavailable/stale sau timeout, không nhầm SENSOR_FAULT nếu DS còn trả giá trị |
| ESP restart/refresh | Restart ESP preview, refresh Dashboard | Boot mới, bỏ dữ liệu boot cũ, không replay BOOST; DS/bridge hồi phục mới điều khiển |
|10 phút | Theo dõi liên tục đổi tải/BOOST/nguồn | Ghi thời gian bắt đầu/kết thúc, telemetry gaps, bridge faults/readback, console/reconnect; không dùng chỉ số uptime làm thay chứng cứ |
|3 launcher cycles | Ctrl+C/chờ đóng rồi chạy cooling, lặp3lần | Port1882 free giữa các lần, không Node-RED/bridge/Wokwi trùng, mỗi lần flow matches source+preflight+fresh telemetry |
| Kết thúc | MODEL+NORMAL_LOAD+AUTO, chờ nhiệt an toàn | Sensor-model đồng bộ, không fault/overheat do test; không tắt bảo vệ để có AUTO |

## Lưu bằng chứng

`wokwi-cooling/logs/history.jsonl`: lệnh/ACK/xác nhận thực thi. `logs/bridge.jsonl`: sensor target/readback/paused/error. `runtime/bridge-state.json` chỉ có hiệu lực khi timestamp mới và cùng boot; file cũ không chứng minh runtime. Chụp DS popup+Serial và Dashboard. Với CSV mới phải có boot/seq/uptime/temp thật; khử trùng theo boot+seq, không nội suy để lấp mất mẫu. Đừng ghi đè113 mẫu THERMAL_TEST.csv cũ.

Đồ thị có sẵn nằm trong `wokwi-cooling/evidence/acceptance-20261127`; chỉ dùng để trình bày BOOST đã chạy trước sửa. Các kiểm tra local và kết quả runtime tách riêng trong TEST_RESULTS.json.

## Không thấy terminal cũ

Dùng Alt+Tab tìm Windows PowerShell. Nếu không tìm thấy, đóng riêng cửa sổ Wokwi preview do cooling tạo, không Save; launcher có browser-disconnected handler để dọn bridge/MQTT và báo parent dừng Node-RED. Chờ dọn xong, mở PowerShell mới và chạy đúng lệnh đầu tài liệu. Nếu launcher báo owner/port còn bận, dừng ở đó và kiểm tra; không chạy thêm phiên, không xóa lock mù hoặc đóng mọi Chrome/Node.

Sau sửa source, phải thấy last-open-files.json có thời gian startup mới và history có boot mới; WOKWI_READY của phiên cũ không chứng minh mã sửa vừa được nạp.

## Bộ kiểm thử E2E dùng chính phiên launcher

Dừng đúng cooling cũ trước, rồi chạy:

```powershell
Set-Location C:\IoT-CNC
npm.cmd run cooling -- --acceptance
```

Không thao tác nút Dashboard/Wokwi trong khi runner điều khiển để tránh trộn lệnh. Giữ terminal và cửa sổ Wokwi mở. Sau WOKWI_READY sẽ có `ACCEPTANCE: RUN ...`; mỗi bước có PASS/FAIL riêng. Dự kiến hơn10phút khi mạng/simulator đủ ổn định vì có bài10phút liên tục riêng. Nếu không có frame hợp lệ90s, fresh_session FAIL và các bước phụ thuộc BLOCKED.

Runner dùng cùng browser Wokwi, chỉ thêm1 Dashboard tab và giữ Wokwi ở foreground tab để giảm ảnh hưởng tab nền; không tắt cơ chế an toàn trình duyệt. Không Save Cloud. Bài fault chỉ tháo dây DS trên unsaved preview rồi khôi phục; nếu người dùng dừng giữa bài, kiểm tra trường restore_diagram_error trước khi tiếp tục demo. CSV được backup vào thư mục kết quả trước append, khử trùng boot+seq và không dùng giá trị model thay DS. Unit fixtures chỉ ghi thư mục temp, không ghi log nghiệm thu.

Theo dõi `wokwi-cooling/evidence/acceptance-live-.../progress.log`, `results.json`, `mqtt.jsonl` và ảnh/Serial. Chỉ khi kết thúc mới có `evidence/latest-acceptance-live.json`. Không tự coi runner kết thúc là READY: cần xử lý FAIL và hai bài riêng Node-RED MQTT/3 Ctrl+C còn thiếu. Sau kiểm thử, runner cố khôi phục MODEL+NORMAL+AUTO và ghi kết quả final_demo; nếu thất bại phải báo đúng, không hạ ngưỡng bảo vệ. Lệnh demo cuối vẫn `npm.cmd run cooling`.

## Chạy lại chỉ stale/ổn định, không lặp toàn bộ

Sau Ctrl+C phiên đã kết thúc:

```powershell
npm.cmd run cooling -- --acceptance-stability
```

Chỉ chạy fresh session, Pause/stale/Resume,10 phút ổn định và khôi phục demo. Source/firmware không đổi; khoảng readback theo cadence quan sát được, deadline UI4s và telemetry stale5s giữ nguyên. Nếu chỉ cần bài Pause dùng --acceptance-stale. Các bài ngoài lựa chọn được NOT RUN trong run này, không xóa PASS/FAIL của run đầy đủ trước.

## Ba chu kỳ Ctrl+C với bằng chứng host thật

Sau khi targeted test hoàn thành, thực hiện3 lần: nhấn Ctrl+C trong đúng terminal; nếu hỏi Terminate batch job chọn Y; rồi chạy dòng sau và chờ WOKWI_READY trước lần Ctrl+C kế tiếp:

```powershell
node wokwi-cooling/scripts/verify-stopped.cjs; if ($LASTEXITCODE -eq 0) { npm.cmd run cooling }
```

Mỗi lần phải có STOP_CHECK PASS mới tính1 chu kỳ. Probe ghi evidence/launcher-stop-checks.jsonl, chống đếm trùng startup; cần SIGINT lifecycle đúng launcherPID,3 ownerPID chết, lock vắng, cổng1882 bind được. Nếu NOT VERIFIED thì không mở thêm runtime; không xóa lock hoặc taskkill mọi Node/Chrome. Sau lần thứ3, giữ cooling vừa mở ở MODEL/NORMAL/AUTO; runtime/last-telemetry.json chứa MQTT thật không retained, khớp boot Serial để đối chiếu trạng thái cuối.

Lệnh demo một bước vẫn npm.cmd run cooling; helper chỉ dùng cho nghiệm thu. report-acceptance.py tổng hợp từ log thật và giữ lại FAIL lịch sử; không coi unit test hoặc runner hoàn tất là READY.
