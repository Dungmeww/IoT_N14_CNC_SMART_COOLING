# Nghiệm thu CNC Smart Cooling trong VS Code

> Bản công khai không kèm raw log, ảnh và backup. Các đường dẫn hồ sơ ghi bằng chữ là mã tra cứu bản lưu riêng của nhóm, không phải liên kết tải file. Kết quả và giới hạn của từng phiên được giữ nguyên.

Ngày đối chiếu: **01/12/2026**, múi giờ Asia/Bangkok. Phạm vi: kế hoạch bảy chặng của CNC Smart Cooling Nhóm 14 tại `C:\IoT-CNC`.

**Hoàn tất phạm vi bàn giao demo đã thống nhất.** Walkthrough đầy đủ E8 theo [hướng dẫn VS Code](CNC_VSCODE_DEMO.md) đạt trên Boot `a794e110`: khởi động đúng build, BOOST10 làm giảm DS18B20 thực, AUTO tiếp tục cập nhật, MANUAL giữ42°C rồi MODEL/AUTO phục hồi, Ctrl+C/npmY và Stop/đóng Wokwi giải phóng đúng tài nguyên. Bảng bắt buộc hiện có **15 PASS, 0 FAIL, 0 NOT TESTED**; A15 PASS theo E8. Lượt E7 FAIL và các chẩn đoán trước vẫn được giữ nguyên làm lịch sử; không suy ngược nguyên nhân E7 chỉ từ lần chạy mới thành công.

## Phiên bản và điều kiện tái sử dụng bằng chứng

- Firmware `ds-loop-v1`, build `20261130T174522363Z-553d32a8`, ESP32 FQBN `esp32:esp32:esp32doit-devkit-v1`.
- ELF SHA256 `2f94b9a91ba5dcc57b98b9e6b26dcc96c7da52f4f171fbecc5237a62aaf81756`; merged BIN SHA256 `c430aff3706de8577cdfbb339c37b448483ecc17f23a3923da61e2ffcfcfad80`.
- Cấu hình Wokwi trong `C:\IoT-CNC\wokwi-cooling\firmware` trỏ đúng cặp ELF/BIN; RFC2217 tại `127.0.0.1:4000`. Node-RED dùng `wokwi-cooling/runtime`, cổng 1882, runtime manifest ghi `VSCODE`.
- Đường chạy đã thử: `npm.cmd run cooling:vscode`. Broker `broker.hivemq.com:1883`, topic root `n14/cnc/476196575269685249`, device `n14-cnc-01`.
- Audit ngoại tuyến (hồ sơ lưu riêng: `wokwi-cooling/evidence/vscode-acceptance-audit/20261201T050934025Z/audit.json`): **35 phép so sánh hash khớp** trên các tệp có hash trong manifest build, manifest runtime, bằng chứng bridge/Dashboard và các probe. Đối chiếu lại 139 snapshot từ 5 lượt tích hợp với byte Serial và JSON MQTT đã lưu; sáu lượt bằng chứng dùng sáu Boot riêng, không ghép thành một phiên liên tục.
- Audit nêu trên là lịch sử trước các cập nhật metadata discovery và specificity responsive. E7 dùng guide đã lưu (hồ sơ lưu riêng: `wokwi-cooling/evidence/vscode-walkthrough/20261201T052725748Z/guide-used.md`) và FAIL. E8 dùng guide/hash mới được lưu trước chạy (hồ sơ lưu riêng: `wokwi-cooling/evidence/vscode-walkthrough/20261201T073715488Z/guide-used.md`), giữ cặp firmware ghim, không rebuild hoặc sửa mã vận hành trong walkthrough. E8 đối chiếu58 snapshot với byte Serial/MQTT,5 đọc popup native và8 hash manifest runtime; hash helper/source hiện hành ghi trong assessment. Chỉ cập nhật trạng thái tài liệu sau chạy, không đổi các bước thao tác.

PASS áp dụng cho điều kiện đã ghi, không chứng minh mọi thời lượng hoặc mọi lỗi mạng. `sensor` là giá trị DS18B20 do ESP32 đọc; `chip_model` là mô hình riêng, không dùng thay cảm biến.

## Bảng tiêu chí bắt buộc

| Mã | Tiêu chí theo kế hoạch | Kết quả | Bằng chứng và giới hạn |
|---|---|---|---|
| A01 | Build thành công, đúng firmware và mạch, ghim cặp ELF/BIN | **PASS** | E0: compile exit 0, source/artifact hash hiện tại khớp; `wokwi.toml` trỏ đúng build. |
| A02 | ESP32 thực chạy bằng Wokwi trong VS Code | **PASS** | E2 và E3–E6: native Wokwi firmware window, Boot/Serial thật, xác minh cùng build ghim. Không dùng Wokwi Cloud thay cho yêu cầu này. |
| A03 | Source và runtime tương ứng với bản được thử | **PASS** | Audit/E2 giữ phạm vi lịch sử; E8 xác nhận flow nạp đúng source hiện hành sau sửa responsive,8 hash manifest runtime VSCODE khớp, source/helper giữ nguyên trong walkthrough. |
| A04 | Node-RED, Monitor và bridge nhận đúng ESP32, không tạo phiên trùng ngoài ý muốn | **PASS** | E2: Boot `4744a6b8`, seq96/98/100 khớp Monitor/Serial/MQTT/heartbeat; khóa sở hữu và cleanup được ghi nhận. Áp dụng cho các phiên thử này. |
| A05 | Một mô hình trên ESP32, dữ liệu điều khiển lấy DS18B20, model hiển thị riêng | **PASS** | E3–E6 và hash core/model: target helper bằng `chip_temperature` firmware, DS có đọc lại riêng qua Serial/MQTT; không tạo đường nhiệt giảm định sẵn trong probe. |
| A06 | BOOST 10 giây từ Monitor tới đúng Boot, PWM tăng, DS giảm và Monitor phản ánh đúng | **PASS** | E3 giữ kết quả cũ. E8, Boot `a794e110`,50W: một click BOOST10 từ Monitor,3 lớp UI/Serial/MQTT cùng phiên; DS45.5→41.25°C trong BOOST, PWM133→255,10 mẫu BOOST. Popup native45.6→40.4°C tại hết hạn; AUTO seq32 đọc DS40.25°C/PWM86. ACK và Telemetry xác nhận. |
| A07 | BOOST 60 giây sau khi BOOST10 đạt, lưu sensor/model/PWM/state trước–trong–sau | **PASS** | E4, Boot `edb4db03`, 50 W: DS45.5→36.5°C, PWM131→255, 60 mẫu BOOST; 60019 ms từ mẫu BOOST đầu tới AUTO. |
| A08 | AUTO điều khiển theo DS và PWM thay đổi phù hợp sau chuyển trạng thái | **PASS** | E4/E5: AUTO phục hồi, PWM giảm khỏi255 rồi thay đổi theo DS; các mẫu hợp lệ không lấy model thay DS. |
| A09 | MANUAL nhả quyền bridge, giữ thao tác cảm biến thủ công, hủy ghi đang chờ | **PASS** | E5 giữ kết quả trước; E8 chỉnh popup ds1=42°C sau MANUAL/AUTO và permit=false/busy=false, seq151–159 giữ42°C trong8015ms,0 helper_start/helper_applied từ lúc MANUAL xác nhận tới chọn MODEL. E1 bổ sung hủy in-flight lịch sử; cập nhật helper sau đó chỉ đổi discovery/error formatter, phần set/guard không đổi. E8 không tạo thêm tình huống hủy in-flight. |
| A10 | MANUAL→MODEL trong khi controller AUTO, DS tiếp tục cập nhật | **PASS** | E5 giữ kết quả trước. E8 cùng Boot `a794e110`: hai lệnh nguồn từ Monitor ACK/CONFIRMED; sau MODEL/AUTO seq162–177 trong15006ms, DS42→45.25°C,8 giá trị DS và10 readback. |
| A11 | BOOST hết hạn tự về AUTO, cảm biến không đứng sau đó | **PASS** | E4 giữ kết quả trước; E8 BOOST10 tự về AUTO seq32/PWM86 rồi theo dõi20011ms tới seq52, DS40.25→45.25°C với mẫu mới liên tục. Không suy rộng thành thử10phút. |
| A12 | Mất MQTT có kiểm soát ở đúng client, telemetry/DS/điều khiển phục hồi | **PASS** | E6, Boot `0064d483`, client `n14-cnc-01-0064d483`: LWT/offline/khóa nút/permit=false; ESP32 tự reconnect không reboot. MQTT seq27→29, seq28 còn trên Serial;3 readback mới trước BOOST10, DS45.5→41°C rồi AUTO. Chỉ thử ngắt riêng ESP32, không ngắt riêng MQTT Node-RED/bridge. |
| A13 | Có bằng chứng nghiệm thu gắn với phiên bản và nhận diện phiên | **PASS** | E0–E6 có manifest/hash, Boot/seq, JSON, Serial thô, ảnh trước–sau và kết quả cleanup; audit lưu hash của các tệp bằng chứng chính. |
| A14 | Hướng dẫn demo ngắn, đúng VS Code, có khởi động/mở Dashboard/thao tác chứng minh/dừng | **PASS** | [Hướng dẫn](CNC_VSCODE_DEMO.md) nêu đủ lệnh/folder/build/popup/Monitor/nguồn/BOOST/dừng; README đã liên kết. E8 thực hiện đúng các bước; sau chạy chỉ cập nhật lời báo trạng thái nghiệm thu, không đổi thao tác. |
| A15 | Có thể làm lại demo theo hướng dẫn cuối, gồm cách dừng thực tế | **PASS** | E8, Boot `a794e110`: baseline seq20 MODEL/AUTO/50W/DS45.5°C/PWM133; BOOST10 được ACK/CONFIRMED, DS giảm và tự AUTO20s; MANUAL giữ42°C/8015ms/0 bridge write rồi MODEL/AUTO cập nhật15006ms.58 snapshot khớp byte Serial/MQTT và5 đọc popup native. Ctrl+C thật→SIGINT launcher21044→npmY/prompt→Stop/đóng riêng Wokwi; cổng1882/4000,locks,ownedPID=0;4 Node có sẵn giữ nguyên. E7 FAIL được giữ làm lịch sử. |

AUTO/BOOST là chế độ bộ điều khiển; MANUAL/MODEL là quyền cấp nhiệt cho cảm biến. E5 có ACK `SENSOR_FAULT` ngắn khi đổi nguồn do xóa bộ lọc; telemetry MODEL seq30 fault→seq31 AUTO, không phải lỗi bridge bị bỏ qua.

## Danh mục bằng chứng

| Mã | Tệp đối chiếu chính | Nhận diện và nội dung |
|---|---|---|
| E0 | [Build manifest](../wokwi-cooling/evidence/firmware-build/20261130T174522363Z-553d32a8/manifest.json) | Build/pin source và binary. `runtime_tested=false` là trạng thái tại thời điểm compile; chứng cứ chạy sau đó nằm ở E2–E6, không sửa cờ lịch sử này. |
| E1 | Bridge và hủy permit (hồ sơ lưu riêng: `wokwi-cooling/evidence/vscode-bridge/20261201T022337344Z/verification.json`) | Boot `06fdca9a`, 36 frame, 7 readback, native đang chờ được hủy trước ghi; không có Dashboard ở lượt này. |
| E2 | Tích hợp Monitor (hồ sơ lưu riêng: `wokwi-cooling/evidence/vscode-dashboard/20261201T024314104Z/verification.json`) | Boot `4744a6b8`, 3 snapshot, flow matches, launcher shutdown thành công. |
| E3 | BOOST10 (hồ sơ lưu riêng: `wokwi-cooling/evidence/vscode-boost10/20261201T043431468Z/verification.json`) | Boot `db48cd5a`, 30 frame, DS giảm4.5°C. |
| E4 | BOOST60 và sau AUTO (hồ sơ lưu riêng: `wokwi-cooling/evidence/vscode-boost60/20261201T044131554Z/verification.json`) | Boot `edb4db03`, 96 frame, DS giảm9°C, 66 readback, theo dõi sau AUTO20s. |
| E5 | MANUAL→MODEL từ Monitor (hồ sơ lưu riêng: `wokwi-cooling/evidence/vscode-manual-model/20261201T045018699Z/verification.json`) | Boot `49522c41`, 47 frame, 11 readback; thao tác thử chỉnh tay được ghi riêng với ghi của bridge. |
| E6 | ESP32 MQTT reconnect (hồ sơ lưu riêng: `wokwi-cooling/evidence/vscode-reconnect/20261201T050045206Z/verification.json`) | Boot `0064d483`, 44 frame, 18 readback; log mất/nối, UI offline/phục hồi và BOOST sau phục hồi. |
| E7 | Walkthrough thực tế A15 (hồ sơ lưu riêng: `wokwi-cooling/evidence/vscode-walkthrough/20261201T052725748Z/assessment.json`) | Boot `c898abfd`,101 frame Serial; bước BOOST FAIL/chưa chuyển nguồn, shutdown PASS. Có PTY transcript, SIGINT, ảnh, tài nguyên trước/trong/sau, guide/hash; không gửi shutdown IPC hoặc kill launcher từ bộ thử. |
| E8 | Walkthrough đầy đủ sau sửa responsive (hồ sơ lưu riêng: `wokwi-cooling/evidence/vscode-walkthrough/20261201T073715488Z/assessment.json`) | Boot `a794e110`,218 frame Serial,58 snapshot,5 đọc popup,3 command/ACK/CONFIRMED. BOOST10→AUTO20s→MANUAL42/8s→MODEL/AUTO15s→Ctrl+C/npmY/Stop/close/cleanup PASS. Native UI edit báo lỗi công cụ nhưng trạng thái mới và Serial xác nhận42°C, không ghi lần hai; chi tiết trong assessment. |

Ảnh, `result.json`, MQTT JSONL và `verify.cjs` nếu có nằm cạnh mỗi verification. Serial thô của E2–E6 nằm trong `runner_directory` được ghi trực tiếp trong verification và audit. Không chạy lại các probe để lập bảng này.

## Bằng chứng lịch sử và phạm vi chưa thử

Lượt helper độc lập 45→46→45°C (hồ sơ lưu riêng: `wokwi-cooling/evidence/vscode-sensor-helper/20261201T020911748Z/verification.json`) dùng native helper trước khi bổ sung permit; không dùng trực tiếp cho bản hiện tại. E1/E5 là các phiên trước cập nhật metadata discovery. Bằng chứng cập nhật helper (hồ sơ lưu riêng: `wokwi-cooling/evidence/helper-discovery-metadata/20261201T070444285Z/assessment.json`) xác nhận phần set/Serial guard không đổi; E8 kiểm chứng bản EXE hiện hành trong walkthrough. Không coi hash audit cũ tự động khớp EXE mới.

Các lượt thất bại vẫn được giữ. E2 đã thử lại sau lỗi thoát IPC; E6 đã thử lại sau lỗi kỳ vọng chuỗi heartbeat của probe. Assessment reconnect đầu (hồ sơ lưu riêng: `wokwi-cooling/evidence/vscode-reconnect/20261201T045758846Z/assessment.json`) phân biệt lỗi bộ thử với lỗi chức năng. Không xóa lịch sử FAIL để tăng số PASS.

[FINAL_ACCEPTANCE_REPORT.md cũ](../FINAL_ACCEPTANCE_REPORT.md) ghi runtime web ngày27/11 và vẫn được giữ nguyên. Các mục sau thuộc checklist lịch sử hoặc phạm vi mở rộng; không tự bổ sung chúng thành điều kiện bắt buộc mới của kế hoạch bảy chặng:

| Phạm vi cũ hoặc mở rộng | Trạng thái cho VS Code hiện tại | Giới hạn bằng chứng |
|---|---|---|
| Ổn định liên tục10phút, nhiều chu kỳ MANUAL/đổi tải | **NOT TESTED** | Các lượt hiện có ngắn hơn; không lấy uptime hoặc nhiều Boot cộng lại thay một lượt liên tục. |
| 3 chu kỳ Ctrl+C/start | **NOT TESTED** | E7 xác nhận1 lần Ctrl+C thật và cleanup; chưa thử3 chu kỳ. Không áp đặt3 chu kỳ thành điều kiện mới của A15. |
| Ngắt riêng MQTT Node-RED hoặc bridge; mất mạng kéo dài | **NOT TESTED** | E6 chỉ ngắt client ESP32 đang được xác minh. |
| Pause/stale/resume; reset ESP/refresh Dashboard trong demo | **NOT TESTED** | Không tái sử dụng PASS web để gán cho phiên VS Code. |
| OVERHEAT/hysteresis, tháo DS và buzzer trên bản VS Code | **NOT TESTED** | Source bảo vệ giữ nguyên; chưa có lượt VS Code hiện tại cho các phép thử riêng này. Fault khởi động/đổi source không thay phép thử tháo DS. |
| Console mô phỏng UNIMPLEMENTED từng ghi ở bản web | **NOT TESTED** | Chưa có audit console VS Code tương ứng. Không tuyên bố lỗi cũ đã hết hoặc lỗi đó đang tái diễn chỉ từ Serial không có cảnh báo. |

## Trạng thái bàn giao

Toàn bộ15 tiêu chí bắt buộc đạt trong phạm vi và điều kiện bằng chứng đã ghi. E8 đóng phần walkthrough còn thiếu bằng một phiên mới đầy đủ; không ghép các Boot lịch sử thành một demo liên tục. Lượt E7 và các chẩn đoán trước được giữ nguyên.

Không còn nhiệm vụ bắt buộc trong phạm vi bàn giao demo đã thống nhất. Các mục mở rộng NOT TESTED phía trên giữ nguyên; không tự mở thêm phép thử hoặc công việc.
