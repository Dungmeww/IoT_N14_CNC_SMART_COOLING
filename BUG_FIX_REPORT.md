# CNC Smart Cooling — lỗi và bản sửa

## B01 — MANUAL → MODEL mất đồng bộ (FAIL runtime trước sửa)

Bootb9709a93. MODEL command `02bc411c-b429-44ae-8b59-1bcd73b86910` được telemetry xác nhận seq419. Lúc06:04:19Z, DS59.8°C trong khi model39.7°C; tới06:06:57Z model36.5°C nhưng DS vẫn59.8. Trạng thái bridge đã quan sát `fault=true` nhưng reason vẫn `model sensor control`. Lệnh MANUAL `71f94ef8-2662-4a0e-9073-d0ed85241592` xác nhận seq507 để nhả bridge.

Source trước sửa dùng nhiều Arrow key RPC, mỗi key kiểm tra generation mới; telemetry đến có thể hủy giữa chừng. Chênh lệch>100 bước ném lỗi, readback quá hạn cũng latch fault. Không lưu được message lỗi UI gốc, nên chưa thể khẳng định nhánh nào là nguyên nhân duy nhất của lần chạy lỗi. Lỗi reason bị ghi đè bởi telemetry tiếp theo được xác định trực tiếp trong source và có test hồi quy.

Đã sửa `wokwi-cooling/scripts/ds18b20-boost.cjs`: cập nhật public range input một lần, phát input/change; giữ kiểm tra URL dự án, cảm biến duy nhất, range/step, boot/seq và guard. ESP32 vẫn đọc DS qua DallasTemperature; không sửa telemetry. Latch reason lỗi cho đến MANUAL hợp lệ; frame MANUAL lỗi không xóa fault. Chờ DS thật readback trước lần tiếp.

`open.cjs` ghi `logs/bridge.jsonl`. Bridge unit tests dùng stub/EventEmitter, không phải Wokwi. **Trạng thái: sửa source, local PASS; hồi quy runtime5 chu kỳ BLOCKED.** Không tuyên bố đã hết lỗi.

## B02 — nhãn kết nối Dashboard không phân biệt offline

Trước sửa, broker connected nhưng thiết bị offline vẫn ghi CHỜ TELEMETRY. Đã sửa computed statusText trong `node-red/dashboard.vue` để phân biệt BROKER_OFFLINE, DEVICE_OFFLINE, STALE, INVALID_DATA và WAITING_DATA. Giữ bố cục. Vue và2 test PASS; hash dashboard nằm trong build manifest khởi động13:10 đã khớp source. **UI runtime từng nhánh sau sửa: BLOCKED.**

## B03 — launcher hủy ngay khi MQTT connack timeout

Log người dùng15:08:11 cho thấy Node-RED kết nối HiveMQ, sau đó launcher lỗi `connack timeout`. Hai thành phần có MQTT client riêng. `open.cjs` trước sửa once(error) reject ngay, dù reconnectPeriod1000; outer deadline15s cũng ngắn.

Bản sửa lần này: `scripts/mqtt-ready.cjs`, dùng chính client hiện có, chờ reconnect tối đa60s, giữ connectTimeout12s mỗi lần và deadline hữu hạn; kết thúc client hủy chờ; dọn timer/listener; lỗi cuối được giữ trong timeout. `open.cjs` gắn logging error trước khi chờ. Không tạo client thứ hai, không nới safety/preflight, không đổi broker/topic/cổng. Timeout kiểm tra Node-RED120s giữ nguyên.

4 test mới PASS: lỗi thoáng qua rồi connect, deadline, shutdown, already-connected; cú pháp PASS. **Startup sau bản vá: PASS một lần theo WOKWI_READY người dùng và file preview/bootdee827f5/ONLINE. Kiểm thử nhánh transient timeout/retry runtime: chưa chạy.** Không giả định broker luôn sẵn sàng.

## Bảo toàn và sao lưu

- B01/B02: `backups/bridge-fix-20261127-130714`, `backups/acceptance-20261127-125859`.
- B03: `backups/mqtt-startup-20261127-150902/open.cjs`.
- CSV và báo cáo nếu có được sao lưu trước ghi mới; đường dẫn trong TEST_RESULTS.json.
- Không đổi firmware/thermal-model/config/start.cjs/run.cjs/engine/extension/Cloud baseline trong lần này. Các file sinh firmware được test tạo lại nhưng byte/hash không đổi.
- Runtime flow được launcher sinh ở lần khởi động của người dùng; không deploy thủ công hoặc ghi đè flow đang chạy.

## File thay đổi

Kế thừa: bridge script, open script, dashboard.vue, bridge.test.cjs, dashboard-status.test.cjs, plot-acceptance.ps1 và các PNG/CSV bằng chứng. Lần này thêm mqtt-ready.cjs, mqtt-ready.test.cjs; sửa open.cjs để dùng bounded wait; tạo4 báo cáo root và log kết quả test.

## B04 — frame mới cùng phiên làm mất cơ hội cập nhật DS

Khi bootdee827f5 chạy, bridge state mới liên tục nhưng log không có sensor/readback. Source vẫn tăng generation ở mỗi frame và guard yêu cầu token cũ khớp generation hiện tại, nên frame hợp lệ đến trong lúc đợi UI cũng hủy write. Đây là vấn đề liveness ngay cả sau khi đã thay nhiều Arrow RPC bằng cập nhật range một lần.

Đã bổ sung test phát frame mới trong lúc write đang await: FAIL trước sửa (`false !== true`), PASS sau sửa. Generation nay chỉ thay khi reset safety epoch; frame mới cùng boot/mode giữ epoch. Giữ kiểm tra freshness, local Serial cùng boot/seq và tối đa3frame/3500ms lệch; giữ busy một thao tác; mode/boot/fault/stale/disconnect vẫn hủy. Không đổi mô hình hoặc sensor telemetry.

Backup trước sửa: `backups/bridge-generation-20261127-151340`. File sửa: ds18b20-boost.cjs và bridge.test.cjs. Bằng chứng test trước/sau ở evidence/acceptance-20261127/bridge-starvation-*.tap. **Chỉ kết luận lỗi logic được tái hiện và sửa cục bộ; chưa có readback runtime hậu sửa để đóng B01/B04.**

## Bộ E2E phục vụ nghiệm thu trong phạm vi dự án

Vì native Computer Use không kết nối được, thêm acceptance-live.cjs và acceptance-recorder.cjs như test harness dùng lại page/client có sẵn. Sửa open.cjs để gọi khi có --acceptance, giữ event log trong bộ nhớ hữu hạn; run.cjs chỉ chuyển tiếp flag được phép. Không sửa start.cjs/timeout120, firmware, physics, flow hay UI. Backup trước thay đổi: `backups/acceptance-runner-20261127-165147`.

Thêm acceptance-recorder.test.cjs,5 local test PASS. Recorder bảo toàn sensor thực khi controller đang flush, để trống khi DS mất thật; chống retained/duplicate/old boot và chỉ nhận boot đã thấy trên Serial của đúng page. Có before-CSV backup, raw MQTT và ảnh/Serial thật nếu runner được chạy. **Source/test harness đã sẵn sàng; E2E chưa chạy, các blocker nghiệm thu vẫn còn.**

Các phát biểu run.cjs không đổi ở phần trước áp dụng thời điểm trước khi thêm forwarding flag này. Không thay hành vi chạy thường và không reset Git.

## B05–B09 — nghiệm thu runtime và các bản sửa bổ sung

**B05: Playwright owned context.** Lượt17:23 boot e15e72ae đã có2 telemetry thật nhưng runner lỗi Please use browser.newContext(). Sửa acceptance-browser.cjs tạo context Dashboard rõ ràng trong cùng browser; không tạo ESP32 thứ hai. Ba test context/cleanup/console flood PASS. Console lặp được gộp theo message và đếm đầy đủ, không bỏ qua pageerror sau giới hạn bộ nhớ.

**B06: readback deadline sống qua safety epoch.** Lượt17:28 đã PASS5 chu kỳ và BOOST10/60, nhưng lệnh MODEL reset bộ lọc trước HEAVY làm deadline write cũ bắn lỗi giả lúc17:31:42. Gate đã đổi epoch mà pendingReadback chưa hủy. Test readback-epoch-before.tap FAIL đúng lỗi; sửa gắn generation vào pending và hủy khi epoch thay đổi. Sau sửa nhóm bridge10/10 PASS; lượt17:48 đã vượt bài HEAVY.

**B07: chốt MANUAL không nhả khi chuyển nhanh.** MANUAL được firmware xác nhận trong frame SENSOR_FAULT tạm do flush filter; bridge cũ chỉ nhả manualRequested sau frame sensor hợp lệ. MODELMANUAL→MODEL nhanh khiến latch tồn tại, DS đứng45°C trong khi model thay đổi. Test manual-confirm-before.tap tái hiện1!=2. Sửa phân biệt xác nhận thực thi nguồn với sensor validity: cần đúng command ID/boot/seq/source; fault frame chỉ xác nhận lệnh, không mở write hoặc xóa UI fault. Request MODEL mới thay request MANUAL cũ; chống request trùng, sai boot, ID sai; reconnect/new session khẳng định bằng2 frame mới. Chỉ MANUAL sensor khỏe xóa lỗi UI đã latch. Nhóm bridge12/12 PASS, có bằng chứng source_confirmed và readback runtime sau chuyển nhanh trong lượt17:48.

**B08: PASS của runner chưa đủ chặt.** Lượt17:28 đánh PASS bridge reconnect và10 phút dù rawDS đứng45 trong khi model thay đổi. Giữ nguyên results.json gốc và tạo assessment.json: bác các PASS không có readback hoặc không giảm nhiệt từ điều kiện phù hợp. model() mới bắt buộc readback sau command; reconnect có BOOST từ45°C và phải giảm DS thật; final_demo đòi bridge MODEL và readback mới. Không dùng model thay sensor.

**B09: ngưỡng kiểm thử readback5s không theo cadence Wokwi.** Lượt17:48 dừng ổn định lúc17:56:20.621; echo trước17:56:15.575, echo sau17:56:20.815, tức194ms sau báo lỗi. Nhiều echo cách2seq/5.2s vì simulator chậm. Sửa CHỈ test health: budget=2×median khoảng nhận mỗi seq+deadline readback4s đang có; guard telemetry stale5s và bridge deadline4s không đổi. Hai local test kiểm tra cadence và bác frozen/wrong boot/future echo. FAIL gốc giữ nguyên, phải chạy lại targeted stability, không tự chuyển sang PASS.

Bản sao trước sửa B06/B07: backups/bridge-readback-epoch-20261127-173318. B05: backups/acceptance-context-20261127-172625. Firmware, thermal coefficients, broker/topic/device,1882 và start.cjs120s không thay.

## Kiểm thử Node-RED và launcher

acceptance-nodered.cjs dùng API flow v2 có revision và deployment nodes: thêm đúng4 node probe tạm (tab,2 inject,1 mqtt-out action) dùng broker hiện có; không sửa node nghiệp vụ hoặc publish telemetry. Gọi connect/disconnect qua các inject đúng loại; cuối bài khôi phục và GET xác minh flow gốc rồi trả nguyên byte file generated. Từ chối overwrite nếu có sửa flow đồng thời. Hai local test plan/restore PASS; runtime17:55:31 PASS ngắt broker Node-RED trong khi ESP vẫn phát telemetry.

verify-stopped.cjs là probe chỉ đọc sau Ctrl+C: cần SIGINT đúng PID launcher/thời điểm, owners đã exit, lock vắng, bind/đóng1882 thành công. Không kill/xóa lock. Hai local test bảo đảm EPERM không bị coi là process chết và SIGTERM/PID khác không bị coi là Ctrl+C. run.cjs ghi launcher-lifecycle.jsonl; open.cjs thêm metadata owner và snapshot MQTT cuối đúng boot Serial. Source telemetry snapshot không phát/đổi dữ liệu.

Đồ thị lịch sử khóa bootb9709a93. plot-live-acceptance.ps1 dùng timestamp nhận MQTT thật, tách series theo boot và không nối dữ liệu reboot; không cắt trục để che model vượt sensor. Console APP_CPU UNIMPLEMENTED giữ trong báo cáo, chưa xác định opcode/ELF nên không đổi firmware theo phỏng đoán.

## Serial Monitor nằm ngoài cửa sổ hiển thị

Ảnh người dùng cho thấy vùng mô phỏng bị cắt phía dưới. Launcher ép viewport1500×1000; bounding box Serial đã ghi nhận y801..1000, trong khi cửa sổ thực thấp hơn. diagram.json đã display:always/collapse:false nên không phải cấu hình tắt Serial. Sửa open.cjs: viewport:null ở chế độ tương tác để theo kích thước Chrome thật; headless giữ1500×1000. Bản sao trước sửa nằm trong backups/serial-viewport-<timestamp>. Cú pháp PASS; chưa xác minh cửa sổ sau khởi động lại. Phiên đang mở có thể giảm zoom Ctrl+- để thấy panel trước khi restart. Không đổi firmware/flow/Cloud.
