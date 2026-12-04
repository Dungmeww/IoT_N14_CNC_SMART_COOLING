# Kiểm thử tích hợp Wokwi thật · N14 CNC

Chốt kết quả ngày **16/10/2026, khoảng 17:05 (UTC+7)**. **5/5 ca chức năng đã có bằng chứng từ Wokwi thật, MQTT công cộng và dashboard đang triển khai.** Không dùng dữ liệu giả để kết luận các ca này PASS.

Các mốc trong bảng dưới là giờ Asia/Bangkok (UTC+7); bản ghi JSON/JSONL dùng UTC ISO. Phiên ghi: `evidence/manual-2026-10-16T09-23-59-073Z/`. Kết quả máy đọc: `final-results.json` trong thư mục này.

| Ca | Kết quả thực tế | Bằng chứng |
|---|---|---|
| 45°C AUTO | **PASS**: temperature=filtered45, AUTO/AUTO, pwm_raw128, pwm50.2; dashboard khớp | `reviewed-auto45.json`, `011-dashboard.png`; baseline45 được kiểm tra lại trong lượt nút dashboard |
| BOOST tự hết hạn | **PASS theo đồng hồ ESP32 mô phỏng**: ACK khớp ID, duty255/PWM100, remaining10000→988→0; cùng boot tự về AUTO/duty128/PWM50.2 | `dashboard-buttons-1792143777815.json`, `boost-natural-expiry-dashboard.png` |
| AUTO hủy BOOST | **PASS**: BOOST đang còn9484ms; AUTO có ID/ACK riêng; remaining0, duty128/PWM50.2 trước hạn BOOST cũ | Cùng JSON trên, `auto-cancels-boost-dashboard.png` |
| Chốt nhiệt 60→58→57→60°C | **PASS**: không lặp khi giữ cao/58, mở chốt tại57, tăng lại đúng60 tạo ID/ACK mới; giữ cao tiếp hơn106giây uptime không phát thêm | `reviewed-hysteresis.json`, `reviewed-57C.json`, ảnh `086-dashboard.png`, `093-dashboard.png` |
| Chủ động dừng Wokwi | **PASS**: baseline ONLINE mới, mẫu cuối16:55:31.090; ẩn số/khóa nút16:55:36.849, sau5759ms; statusoffline16:55:53.189 | `reviewed-stop.json`, `stop-stale-dashboard.png`, `stop-offline-dashboard.png`, phản hồi người dùng sau bước Stop |

Hai giới hạn cần giữ nguyên khi trình bày kết quả:

- BOOST kéo dài **10000ms theo uptime ESP32 mô phỏng**. Thời gian từ observer nhận lệnh đến nhận mẫu AUTO là **15044ms ngoài máy**. Không kết luận đã đạt đúng10giây wall clock trên máy Windows.
- Lần tăng nhiệt đầu đi qua **66.25°C** trong lúc chỉnh cảm biến rồi giữ60°C. Lần kích hoạt lại sau khi hạ57 đã được ghi nhận **đúng60°C**. Không mô tả sai lần kích đầu là chính xác60°C.

## Môi trường và phạm vi giữ nguyên

Đã đọc README, TEST-REPORT cũ, settings và các node đang deploy qua HTTP GET `/flows`. Node-RED5.0.8, @flowfuse/node-red-dashboard1.33.0, Node.js22.22.0, npm10.9.4. Runtime `C:\IoT-CNC\runtime`, editor `http://127.0.0.1:1880/`, dashboard `http://127.0.0.1:1880/dashboard/cnc`.

Đầu và cuối phiên xác minh Node-RED PID4012 đang kết nối TCP tới `18.197.214.240:1883`, một IP DNS của `broker.hivemq.com`. Broker giữ nguyên `broker.hivemq.com:1883`, MQTT3.1.1, khôngTLS, khôngusername/password; dashboard báo broker đã kết nối cả khi thiết bị offline.

| Hướng | Topic thực tế |
|---|---|
| Nhận | `n14/cnc/476196575269685249/telemetry` |
| Nhận | `n14/cnc/476196575269685249/status` |
| Nhận | `n14/cnc/476196575269685249/ack` |
| Gửi | `n14/cnc/476196575269685249/cmd/boost` |
| Gửi | `n14/cnc/476196575269685249/cmd/mode` |

Device ID trong cấu hình, command, telemetry và ACK đối chiếu là `n14-cnc-01`. Các command được bắt có QoS1, retain=false, UUID khác nhau. Payload BOOST chỉ gồm id/device_id/commandBOOST/duration10; AUTO chỉ gồm id/device_id/modeAUTO.

Kiểm kê trước khi ghi chỉ có launcher CNC PID8252 và Node-RED PID4012. Không có `tests/integration.js`, runtime `.test-runtime-*` hoặc nguồn phát giả thuộc bộ test đang chạy, nên không cần dừng nguồn nào. Trong phiên không khởi chạy bộ test giả. `tests/manual-observer.js` chỉ subscribe MQTT và đọc/chụp dashboard; `tests/manual-dashboard-checks.js` bấm các nút dashboard thật khi Wokwi do người dùng chạy. Script không tạo telemetry/ACK, không Start/Stop/reset Wokwi.

Không sửa flow, firmware, topic, cấu hình MQTT hay settings; không thêm tính năng. `/flows` trước/sau giống hệt nhau; SHA256 của `runtime/flows.json` trước/sau đều:

```text
0a9342d9943c93854fe03c27de3d7eb4e86249279a9f089349ffcc64deea32e1
```

Sau khi chốt, đóng riêng observer PID17588 và browser do nó tạo bằng file STOP của phiên. Node-RED PID4012 vẫn chạy, HTTP200; không dừng tiến trình ngoài tác vụ. Bằng chứng cấu hình/tiến trình: `deployed-flows-before.json`, `deployed-flows-after.json`, `manual-process-inventory.json`, `manual-process-inventory-final.json`, `final-results.json`.

## Lệnh dashboard và ACK thiết bị

Lượt đạt dùng một boot liên tục **b3bb42b0**, bắt đầu ở45°C/AUTO/PWM50.2.

| Mục đích | ID | ACK so với lúc observer nhận command |
|---|---|---|
| BOOST để tự hết hạn | `34472e17-56cb-46a6-81ed-6b64a502a303` | acceptedtrue, duplicatefalse, cùng boot;617ms |
| BOOST để thử hủy | `bf1187fe-c3d5-4369-91f1-3b1c1ca3608b` | acceptedtrue, duplicatefalse, cùng boot;542ms |
| AUTO hủy lệnh trên | `5f383c15-0303-4761-8005-1c71206ecd3b` | acceptedtrue, duplicatefalse, cùng boot;514ms |

BOOST tự hết hạn có các remaining10000,8996,7995,6994,5993,4992,3991,2990,1989,988ms. Các mẫu đều uptime+remaining=61595. Bắt đầu ở uptime51595, hạn61595; seq61 nhận16:43:14.707 có uptime61608, AUTO/AUTO, remaining0, duty128/PWM50.2, chỉ13ms sau hạn trong mẫu1giây. Không có lệnh khác hoặc boot thay đổi xen giữa. Dashboard về AUTO/PWM50.2, bảng lệnh ghi ĐƯỢC CHẤP NHẬN.

Ở lượt hủy, seq62 nhận16:43:16.006 có uptime62610, BOOST, remaining9484ms và duty255; hạn tự nhiên72094. AUTO gửi16:43:16.248 và được ACK. Seq63 nhận16:43:17.350 có uptime63613, AUTO, remaining0, duty128/PWM50.2. Vì63613<72094, đây là hủy trước hạn, không nhầm với tự hết10giây.

## Chốt nhiệt và cảnh báo

Toàn bộ pha này vẫn bootb3bb42b0, không có nút điều khiển thủ công xen giữa.

1. Vượt ngưỡng đầu: seq130, temperature66.25, nhận16:44:48.639. Node-RED ghi alarm và command source`rule>=60`; ID **661896f8-13ca-418f-a25e-f8d4eb347fdd**, nhận16:44:48.842, ACK16:44:49.328. Sau đó giữ60°C; qua hơn16giây uptime và cả khi BOOST hết10giây không phát lệnh tiếp.
2. Hạ58°C: mẫu ổn định seq162 nhận16:46:02.550, temperature=filtered58, AUTO/OVERHEAT, duty255/PWM100. Chốt vẫn bật, không có rearm hoặc command mới. Không có mẫu<=57 từ lần kích đầu cho tới trước mẫu mở chốt seq166.
3. Hạ57°C: seq166 nhận16:47:56.156, raw57; Node-RED ghi rearm16:47:56.157. Sau lọc ổn định, seq182 nhận16:48:14.545 có raw=filtered57, AUTO/AUTO, overheatfalse, duty232/PWM91. Dashboard chốt SẴN SÀNG. Vẫn không có command mới ở57.
4. Tăng lại đúng60°C: seq188 nhận16:50:36.853 có raw=filtered60. Alarm16:50:36.854, BOOST ID mới **b70a279c-c43a-4cfb-8da5-945e7c9d684b** nhận16:50:37.055, ACK cùng ID/boot16:50:37.548, acceptedtrue/duplicatefalse. Đến seq294/uptime294795 nhận16:52:49.380, nhiệt vẫn60, hơn106099ms uptime kể từ lần kích lại; không có lệnh thứ ba.

Tổng cộng đúng hai alarm, hai lệnh tự động/hai ACK và một rearm. AUTO/OVERHEAT vẫnPWM100 ở60 hoặc58 là hành vi ưu tiên quá nhiệt của firmware, không phải lệnh BOOST bị gửi lặp.

## Dừng Wokwi và dữ liệu cũ

Sau hướng dẫn lấy baseline mới rồi Stop một lần, người dùng gửi lại trạng thái THIẾT BỊ OFFLINE, nhiệt/PWM`—`, cảm biến/stateUNKNOWN, mốc nhận cuối16:55:31, broker vẫn kết nối. Phản hồi này được đối chiếu với bộ ghi độc lập:

- Baseline ONLINE lúc16:55:30.826, nhiệt60/PWM100, nút enabled.
- Mẫu cuối seq329/uptime329825, bootb3bb42b0, nhận16:55:31.090.
- Dashboard ẩn số, mode`—`, state/cảm biếnUNKNOWN và khóa cả hai nút lúc16:55:36.849: **5759ms từ bản tin cuối**, trong khoảng watchdog5–6giây.
- Broker phát statusonlinefalse khôngretained lúc16:55:53.189, sau22099ms từ mẫu cuối. Dashboard chuyển THIẾT BỊ OFFLINE, không hồi sinh số cũ. Tới khi đóng bộ ghi17:04:07 không có telemetry mới.

Người dùng không cung cấp giờ bấmStop chính xác; báo cáo chỉ đo độ trễ từ **bản tin cuối**, không tự gán giờ bấm nút bằng giờ nhận bản tin. Các gián đoạn trước bước Stop không được dùng thay cho ca chủ động này.

## Bằng chứng và các lượt không dùng để kết luận PASS

Thư mục phiên chứa `mqtt.jsonl` (topic/rawpayload/retain/qos/thời điểm nhận), `dashboard.jsonl`, `dashboard-events.jsonl`, ảnh, `node-red-history-final.json` và các JSON đối chiếu từng ca. `summary.json` đã cập nhật các ca sau khi observer kết thúc. `TEST-REPORT-progress-history.md` lưu nguyên nhật ký báo cáo trước khi chốt.

Lượt BOOST cũ ID`f1fed07f-b68c-42c1-a324-153123ee9d7c` có ACK/PWM100 và remaining giảm tới61ms, nhưng sau đó đổi boot. Người dùng xác nhận có Stop/Start/reset hoặc thêm phiên. Lượt đó giữ **INCOMPLETE cho tự hết hạn**, không đổi thành PASS; kết luận đạt dùng lượt mới34472e17… cùng boot liên tục.

Các lần thử tự mở Wokwi trước phiên thủ công bị compiling/không cótelemetry vẫn INCOMPLETE trong `wokwi-attempt1.json`/`wokwi-live-report.json`. Tám nhóm logic và12 kiểm tra với thiết bị giả từ giai đoạn triển khai được giữ riêng tại `evidence/integration-report.json`; không chạy lại và không dùng chúng để suy ra kết quả thiết bị thật.

Trong phiên có các đoạn mấttelemetry/LWT khi thao tác qua lại; đã ghi và dashboard ẩn dữ liệu, không tăng watchdog hay sửa firmware để che lỗi. Nhịp mô phỏng/truyền chậm hơn thời gian thực ở một số đoạn; chưa đo tách riêng nguyên nhân hiệu năng/mạng. Chưa kiểm tra CNC vật lý hoặc bảo đảm thời gian wall clock trên phần cứng thật.

Trạng thái cuối: Wokwi đã dừng, Node-RED vẫn kết nối broker, dashboard offline và ẩn số. Chốt vẫn ĐÃ KÍCH HOẠT vì mẫu cuối60°C; đây là trạng thái giữ nguyên đúng rule. Trong demo tiếp theo cần có mẫu hợp lệ<=57°C để mở lại. Không còn thiếu ca nào trong năm ca chức năng Wokwi yêu cầu; giới hạn thời gian mô phỏng và điểm vượt ngưỡng đầu đã nêu ở đầu báo cáo.
