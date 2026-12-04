# Nghiệm thu MQTT Local — CNC Smart Cooling Nhóm 14

> Bản công khai không kèm raw log, ảnh và backup. Các đường dẫn hồ sơ ghi bằng chữ là mã tra cứu bản lưu riêng của nhóm, không phải liên kết tải file. Kết quả và giới hạn của từng phiên được giữ nguyên.

Đối chiếu ngày 03/12/2026 (Asia/Bangkok); D01 mới nhất Boot `394a7ebf` với helper discovery native **PASS**: một BOOST10 thực và shutdown Ctrl+C đầy đủ đúng thứ tự.

**21 PASS chức năng/IPC Chặng4–6 giữ theo đúng phiên và phạm vi đã ghi; D01 mới nhất PASS — tổng 22 PASS, 0 FAIL, 0 NOT TESTED trong hai bảng bắt buộc.** `D01_NATIVE` là walkthrough thực mới, không dùng PASS của phiên MODEL/AUTO ngắn hoặc HiveMQ thay bằng chứng. Đúng một click/lệnh/ACK cùng Boot, PWM tăng/ds1 giảm/tự AUTO, bridge liên tục và shutdown đều đạt. Các lượt D01 FAIL lịch sử bên dưới giữ nguyên; HiveMQ15/15 là kết quả lịch sử.

PASS chỉ áp dụng cho hành vi, phiên bản và phạm vi đã có bằng chứng. NOT TESTED không có nghĩa đã phát hiện lỗi. Một lượt không thử reconnect không phủ định bằng chứng reconnect ở lượt khác.

## Bảng Chặng 4–6

| ID | Tiêu chí | Trạng thái hiện tại | Bằng chứng và giới hạn |
|---|---|---|---|
| 4.1 | Build Local riêng, đúng ELF/BIN ghim | **PASS** | `FW`, `HEAT`: firmware làm mát thật, build `cooling-local-20261201T181156004Z`, không ghi đè artifact HiveMQ. |
| 4.2 | Khởi động Local với profile và credential riêng | **PASS** | `MANUAL_AFTER_STATE`: runner19132 sau sửa publishState khởi động/bridge ready, Bootba2319d5, firmware/Node-RED/runner CONNECT0 và exit0 sau shutdown. `CURRENT_MANUAL` startup EPERM/exit1 trước sửa giữ FAIL lịch sử, không đồng nhất với credential sai. |
| 4.3 | Collect telemetry DS18B20 thật tới Monitor, cùng Boot | **PASS** | `NR` Boot `fa742a78`: Node-RED nhận dữ liệu thật, 39 mẫu biểu đồ khớp Serial. `HEAT` Boot `d077f853`: 46 cặp Serial/MQTT khớp. |
| 4.4 | Control `cmd/boost` từ Monitor | **PASS** | `RECONNECT` Boot `dd0bd07a`: ACK/CONFIRMED, PWM133→255, DS45.5→41°C, tự AUTO; cập nhật thêm47s. |
| 4.5 | Control `cmd/mode` AUTO chủ động | **PASS** | `AUTO` Boot `2813a27d`: mã lệnh mới, ACK/Serial/telemetry seq71→72. Đang AUTO trước lệnh, chưa chứng minh hủy một BOOST đang chạy. |
| 4.6 | Control `cmd/simulation` đổi tải CNC | **PASS** | `LOAD` Boot `74e25b7a`: NORMAL_LOAD50→IDLE5W, ACK/CONFIRMED, seq29→30. |
| 4.7 | Control `cmd/heat` tăng nguồn nhiệt +25W | **PASS** | `HEAT` Boot `d077f853`: NORMAL_LOAD50→CUSTOM75W, ACK/CONFIRMED, seq21→23, seq28 giữ kết quả. |
| 4.8 | Giữ cấu hình và artifact HiveMQ để rollback | **PASS** | `HEAT` và pins-after: bảo toàn hash/pin/artifact. Không tuyên bố đã chạy thử rollback HiveMQ với shared scripts mới. |
| 5.1 | Authentication hợp lệ trên client hệ thống thật | **PASS** | `FW`, `NR`, `RECONNECT`: cooling firmware, Node-RED và runner CONNECT0 bằng đúng vai trò. |
| 5.2 | Sai mật khẩu bị broker từ chối | **PASS** | `AUTH`: hai role ở client loopback rc5. `PROBE`: ESP32 probe Wokwi Boot `972a6d64` rc5. Đây là kiểm broker-level, không phải cooling firmware ghim chạy sai mật khẩu. |
| 5.3 | Anonymous bị broker từ chối | **PASS** | `AUTH`: diagnostic CONNECT rc5; config/password file vẫn cùng hash. Không gán kết quả này thành phiên Node-RED hoặc cooling firmware chạy anonymous. |
| 5.4 | ACL cho phép Collect và các command nghiệp vụ cần thiết | **PASS** | `NR`, `RECONNECT`, `AUTO`, `LOAD`, `HEAT`, `MANUAL`: actual publish/receive telemetry, ACK và bốn topic command. Source command tới bridge được ghi trong phiên MANUAL. |
| 5.5 | Đóng xác minh ACL âm cho topic chịu thay đổi ở ACL hiện hành | **PASS** | `ACL_SIM`: ACL a488… hiện hành, cnc_server reader nhận marker server publish trước/sau; ESP32-role publish trái quyền không tới cả2 reader trong1705ms,4 client liên tục connected, positive controls đến cả2 reader. Broker Denied PUBLISH khớp client/message ID;4client đóng/broker signal0exit0. Diagnostic clients, chưa chạy firmware ở phép kiểm này. |
| 5.6 | Online/status retained/LWT hoạt động theo ACL | **PASS** | `LWT`: client thử xác minh retained online/offline và quyền status. `RECONNECT`: actual ESP32 có LWT offline rồi online. Không gán retained replay từ client thử thành retained replay firmware thật. |
| 6.1 | CNC Monitor nhận telemetry mới | **PASS** | `NR`, `HEAT`: Boot/seq/ONLINE từ actual firmware, không dùng cache hoặc bản tin chẩn đoán. |
| 6.2 | BOOST10 tăng PWM, DS18B20 giảm, tự về AUTO | **PASS** | `RECONNECT`: cùng Boot `dd0bd07a`, DS45.5→41°C, AUTO seq73→120/DS40.25→45.5°C. |
| 6.3 | Bridge MODEL/AUTO cập nhật DS18B20 thật | **PASS** | `RECONNECT`: 86 readback, 0 mismatch/fault. `HEAT`: 23 readback, 46 cặp Serial/MQTT. Không suy từ MQTT mới đơn lẻ. |
| 6.4 | MANUAL→MODEL/AUTO trên adapter hiện hành sau sửa guard | **PASS** | `MANUAL_AFTER_STATE` Bootba2319d5/adapter2f9b…/runner sau STATE_FIX: MANUAL nhả permit, helper đang chờ hủy trước ghi;0 helper_start/applied khi MANUAL. Một native edit42°C, seq71–79 giữ8s. MODEL/AUTO seq81–96/15007ms,10 readback và DS42→45°C; hai lệnh ACK/CONFIRMED cùng Boot. |
| 6.5 | Keep_alive PINGREQ/PINGRESP của ESP32 thật | **PASS** | `RECONNECT`: client `n14-cnc-01-dd0bd07a`, k15, 12 packet ping sau hồi phục. Không phải thử hết hạn keepalive khi kết nối im lặng. |
| 6.6 | Reconnect ESP32, telemetry/DS/bridge/điều khiển phục hồi cùng Boot | **PASS** | `RECONNECT`: MQTT21→26,35 readback trước điều khiển, BOOST10/ACK/DS/AUTO đạt,0 bridge fault. Raw observer FAIL do kỳ vọng read cmd/boost trái ACL; có bằng chứng độc lập xác nhận chức năng. |
| 6.7 | Shutdown đúng thứ tự, giải phóng tài nguyên của phiên | **PASS** | `MANUAL_AFTER_STATE`: runner IPCexit0→Stop/đóng Wokwi→Node-RED IPCexit0/broker signal0exit0;25.736s<300s,0 listener/lock/PID mới,4 baseline giữ. Không tuyên bố Ctrl+C/npm prompt trên Local. `HEAT` giữ bằng chứng trước. |

## Client thử, phiên bản và giới hạn kế thừa

- **Authentication:** đúng credential đã kiểm trên cooling firmware/Node-RED/runner thật. Sai credential/anonymous trên chính cooling build và Node-RED thật là **NOT TESTED**; kết quả âm có từ client thử và probe như bảng. Không bắt build lại firmware để lặp một tiêu chí broker-level đã PASS. Username/password qua TCP1883 không cung cấp bảo mật truyền tải; phạm vi hiện tại là loopback/gateway tin cậy, không mở LAN/firewall hoặc suy ra TLS.
- **ACL:** so sánh theo từng user, không chỉ text topic: thay đổi duy nhất là thêm quyền đọc `cmd/simulation` cho `cnc_server`. Không xóa quyền, không thêm wildcard. Bằng chứng quyền không đổi vẫn dùng được; `ACL_SIM` đã đóng xác minh âm giới hạn topic bị thay đổi, không chạy lại cả ma trận. MQTT3.1.1 SUBACK1/PUBACK không chứng minh được quyền: đánh giá delivery/non-delivery với positive controls. Không tuyên bố broker đã từ chối packet SUBSCRIBE.
- **MANUAL:** `MANUAL` cũ dùng adapter a011…; bản hiện hành2f9b… đã có kiểm thực tế `MANUAL_AFTER_STATE`. `FIX` và `STATE_FIX` giữ điều kiện guard, lượt mới xác nhận hủy helper trước ghi, giữ manual42°C rồi MODEL phục hồi; không dùng unit PASS thay cho runtime. Controller AUTO và sensor_drive MANUAL/MODEL là hai trạng thái riêng.
- **DS18B20:** căn cứ Serial sensor + Boot/seq, helper applied/readback và Monitor. `chip_model` hoặc telemetry MQTT mới riêng lẻ không chứng minh bridge vẫn ghi cảm biến.
- **Tài liệu:** `CNC_MQTT_LOCAL_PROFILE_DESIGN.md` còn các mốc cũ “chưa MANUAL/reconnect” và BOOST FAIL. Đây là tài liệu thiết kế/lịch sử, không phải bảng nghiệm thu hiện hành. Lượt này không sửa lại guide/README hoặc thiết kế.

## Lỗi startup trước sửa — giữ lịch sử

`CURRENT_MANUAL` — runner27564 thoát1 lúc2026-12-02T06:40:05.706Z, stderr private1036byte có stack `Timeout.publishState` tại `open-vscode.cjs:38`. File lỗi là **runtime/bridge-state.json**, khác **bridge-write-guard.json** của adapter đã sửa. Chưa có Boot, chưa Start Wokwi,0 chọn nguồn,0 snapshot/readback; bước MANUAL→MODEL **NOT TESTED**, không phải một lần chuyển nguồn thất bại. Không suy nguyên nhân reader/handle hoặc đồng nhất với exit1 lịch sử. Raw observer `FAIL_MANUAL_MODEL` và raw session `SESSION_STOPPED` được giữ; SESSION_STOPPED chỉ chứng minh dịch vụ đã dừng.

Cleanup tài nguyên PASS: runner đã tự thoát; đóng cửa sổ VSCode riêng chưa Start, Node-RED IPCexit0/broker signal0exit0,0 listener/lock/PID mới,4 baseline giữ. Không có Stop Wokwi vì chưa chạy; không tuyên bố runner graceful exit0. Artifact/config/credential/adapter giữ nguyên, log đầy đủ private và excerpt công khai đã lọc secret. Không chạy lại hoặc sửa source trong lượt.

## Sửa publishState — chỉ kiểm đường lỗi

`STATE_FIX` — đã sửa đúng `open-vscode.cjs` — Local Windows chỉ retry rename EPERM tối đa4 lần/đợi5,10,20ms, dùng nguyên snapshot/timestamp; không ghi đè trực tiếp. Heartbeat lỗi được bắt để dừng có kiểm soát. Cleanup vẫn đóng transport/xóa bản sao credential/nhả lock/IPC nếu lần ghi trạng thái hoặc result cuối thất bại; hủy inspect bình thường không biến thành exit1, hủy sau fatal không xóa exit1. Sensor guard `vscode-session.cjs` SHA2f9b… và bridgeSnapshot giữ nguyên.

15/15 **kiểm tra chọn lọc trong file vscode-runner.test.cjs** PASS (gồm3 snapshot và12 đường lỗi/cleanup); không phải bộ15/15 demo HiveMQ. Entry point chạy trong VM với transport/helper/timer/provider giả, dùng file state/result/lock tạm thật; không kết nối broker/Wokwi/Node-RED, không giải mã credential thật. Tại lượt sửa, unit PASS chưa đóng FAIL startup4.2 hoặc NOT TESTED6.4; số18PASS/1FAIL/2NOTTESTED được giữ ở thời điểm đó. Sau đó `MANUAL_AFTER_STATE` cung cấp runtime PASS, bảng hiện tại mới đổi20PASS/0FAIL/1NOTTESTED.

## MANUAL thực tế sau sửa publishState

`MANUAL_AFTER_STATE`, Boot **ba2319d5**, build Local ghim không rebuild; đúng runner có hash trong assessment sau `STATE_FIX`, adapter2f9b… giữ nguyên. Hai chọn nguồn MANUAL/MODEL từ Monitor được ACK/CONFIRMED;0 BOOST/reconnect. Permit trướcMANUAL allowed=true/id3f5ab171… → revoked vì core: MANUAL requested → helper_cancelled/write_applied=false. Manual confirmed allowed=false/busy=false; không có helper_start/helper_applied từ lúc yêu cầu MANUAL đến chọn MODEL. Một chỉnh native ds1=42°C được UI xác nhận, Serial seq71–79 giữ42°C/8000ms; MODEL/AUTO seq81–96/15007ms có10 readback mới,8 giá trị DS42→45°C. Toàn phiên33 readback/114 cặp Serial-MQTT/0 mismatch/0 bridge fault; native popup sau MODEL45.3°C. ACK source có thể là SENSOR_FAULT ngắn khi reset bộ lọc; không phải bridge fault và không đổi controller mode AUTO.

Runner stderr0/exit0; Node-RED/broker exit0, private capture user+SYSTEM. Runner đóng06:58:46.117Z→Stop Wokwi/Start observed→đóng tab→services request trong25.736s→session dừng06:59:12.348Z;0 cổng/lock/PID mới,4 baseline giữ; không timeout/kill.0 byte Serial gửi. Không sửa source/firmware/flow/helper/config, giữ HiveMQ. Không tuyên bố mọi syscall EPERM đã biến mất hoặc nguyên nhân reader/handle lịch sử được chứng minh.

## ACL cmd/simulation hiện hành

`ACL_SIM` — broker Mosquitto2.1.4 PID16576 chỉ listen127.0.0.1:1883, ACL SHAa48806…/config/password/DPAPI giữ nguyên. Bốn diagnostic client độc lập dùng hai account hiện có: server-read/server-write/esp-read/esp-write, CONNECT0, reconnect disabled. Chỉ subscribe một topic và publish ba marker QoS1/retain=false: server allowed-before → esp forbidden-write → server allowed-after; không gửi payload điều khiển thực. Cả server-read và esp-read nhận marker trước/sau (4 delivery),0 delivery marker trái quyền trong1705ms; hai observer vẫn active và có positive controls sau cửa sổ âm. Broker ghi Denied PUBLISH đúng esp-write client và message ID1870. PUBACK vẫn nhận được ở MQTT3.1.1, không dùng PUBACK đơn lẻ làm bằng chứng quyền.

Bốn client đóng trước broker; mosquitto_signal shutdown0/brokerexit0, khôngkill.0 listener/lock/PIDmới/service,4Node baseline giữ. Raw broker/client stdout/stderr lưu private user+SYSTEM, clientstderr0; public chỉ metadata/delivery và excerpt broker đã kiểm secret. Không firmware/Wokwi/Node-RED/runner/bridge/build, không đổi source/ACL/firewall/HiveMQ. Đây là kiểm quyền broker của hai vai trò, không phải negative publish từ cooling firmware thật.

## FAIL lịch sử được giữ nguyên

| Bằng chứng | Kết quả đã xảy ra | Quan hệ với kết quả hiện tại |
|---|---|---|
| `OLD_EP`, Boot `85ff00c2` | **FAIL** bridge EPERM khi rename guard, DS ngừng cập nhật dù MQTT mới | `FIX` đã sửa đường lỗi; `RECONNECT` Boot `dd0bd07a` phục hồi thực đạt. Không coi EPERM là lỗi đang tái hiện; chưa xác định handle gốc hoặc chứng minh mọi syscall EPERM đã hết. |
| `OLD_EXIT`, Boot `5927e647` | **FAIL** runner exit1; stderr cũ bị bỏ | Các phiên capture private sau đó exit0, không tái hiện. Exception lịch sử chưa xác định; không tự đặt nguyên nhân. |
| `MANUAL`, Boot `671e86f4` | Chức năng PASS, **FAIL shutdown order** do hết300s chờ services request | Shutdown chuyên biệt sau đó và các phiên `RECONNECT`/`HEAT` đạt đúng thứ tự; không sửa lại kết quả phiên cũ. |
| `RECONNECT`, raw observer | **FAIL_CHECKER_ACL_EXPECTATION**: đòi đọc cmd/boost bằng cnc_server | Broker ghi đúng1 publish Node-RED; ACK độc lập/Serial/telemetry/readback/UI chứng minh chức năng PASS. Không đổi ACL, chạy lại hoặc sửa raw FAIL. |

`helper_guard_failed` sau disposed với `permit_not_allowed` và `write_applied=false` là hủy ghi an toàn lúc shutdown, không tự tính thành runtime bridge fault.

## Phạm vi chức năng/IPC và walkthrough bổ sung

**21 dòng Local có bằng chứng chức năng/IPC đạt trong các phiên đã ghi.** 5.5 bởi `ACL_SIM`; startup4.2/MANUAL6.4 bởi `MANUAL_AFTER_STATE`. **D01 bổ sung hiện PASS bởi `D01_NATIVE`** với helper native mới, từ startup tới shutdown thực. Không suy từ walkthrough này rằng MANUAL/reconnect đã chạy lại trên helper mới; các tiêu chí đó vẫn có phạm vi/version trong bằng chứng riêng. Không tuyên bố nguyên nhân gốc UIA lịch sử đã được xác định.

| Mục bổ sung | Trạng thái | Bằng chứng |
|---|---|---|
| D01 — walkthrough `CNC_MQTT_LOCAL_DEMO.md`, ba PowerShell và Ctrl+C đúng thứ tự | **PASS** | `D01_NATIVE`, Boot `394a7ebf`, build Local ghim `cooling-local-20261201T181156004Z`, helper SHA383d991c…2d688/MVIDffe2428d…8145. Workspace Trusted, đúng ELF/BIN; A listener127.0.0.1:1883, B/C gọi trực tiếp không `*>`; MQTT CONNACK0 và Monitor ONLINE cùng Boot/MODEL/AUTO/50W. Đúng1 trustedclick→1 widget-send→1 broker cmd/boost/UUID7e257d79…0869; ACK accepted=true/duplicate=false trong208ms, execution CONFIRMED. PWM133→255, DS18B20 thực45.5→41°C trong10 mẫu BOOST seq30–39; tựAUTO seq40/DS41°C/PWM90 và ít nhất3 readback sauAUTO lúc observer kết thúc. Toàn phiên459 readback khớp Serial+MQTT/460helper_applied/0bridgefault/guardfailure/metadata mới/byteSerial gửi; lần apply cuối trước disposed chưa có readback tiếp. Shutdown userCtrl+C C22488/native0/SIGINT/stop.done20/permitthu hồi/khóatựnhả→UIStop+đóngtabWokwi/Startobserved→userCtrl+C B17304+child21252/native0/Stoppedflows/report0/khóatựnhả→broker13052 exactowner/signal0/native0.0ownedruntimePID/cổng/khóa,watcherexit0;4Node có sẵn và Chrome user giữ,Code riêng đóng;A/B/C PowerShell còn ở prompt,không child ứng dụng.19rawlog private user+SYSTEM,24hash trước sửa docs không đổi;khôngkill/recovery/build/sửa logic/HiveMQ. MANUAL tùy chọn không chọn,chưa reconnect/live rollback. |

Lượt `D01_MANAGED` giữ **FAIL lịch sử**, không bị sửa thành PASS: `D01_MANAGED`, Boot `65f9db60`, build Local ghim `cooling-local-20261201T181156004Z`, helper SHA83a94113…8be705/MVIDa45ead85…60fb4. Startup/Wokwi/ds1/Monitor cùng Boot, MODEL/AUTO, baseline seq32/DS45.5°C/PWM133.69 helper applied/readback khớp Serial/MQTT, cuối seq89/45.5°C19:50:10.017Z. Core fault19:50:11.763Z (03/12 02:50:11+07): ElementNotAvailableException trong enumeration cả2attempt; raw observer FAIL/exit1 tự đóng Chrome. User xác nhận CHƯA bấm:0 trustedclick/widget-send/brokercommand/SerialBOOST. ACK/PWM tăng/ds1 giảm/tựAUTO **NOT TESTED**. Shutdown **PASS**: userCtrl+C C8220 native0/SIGINT/20mốc tới stop.done/permitthu hồi/khóatựnhả→Stop+đóngtabWokwi→userCtrl+C B21752+child27136 native0/Stopped flows/report0/khóatựnhả→broker27220 exactowner/signal0/native0.0ownedruntimePID/cổng/khóa/extraPID,15baseline giữ(4Node),Code của user giữ;17rawlog private user+SYSTEM. Khôngkill ứng dụng/recoverylock/build/sửa logic/guard hoặc HiveMQ.

Metadata `D01_MANAGED`: source `UIAutomation.RootElement.Children(TrueCondition).Where(ControlType.Window)`; enumeration19:50:11.0163555Z→11.6402045Z/623.4567ms, attempts2, enumeration_ok=false, stage=enumerate; cả first/final error là ElementNotAvailableException. Không có window_type_count và validation_started_at=null/filter_records=[]: lỗi trước validation, **không ghi thành found0**. Retry đúng một lần rồi từ chối an toàn, không bypass guard. Snapshot riêng sau đó completed/root10/Window8/Pane2, thấy CodePID18216/HWND6554620/titleWokwi; không chứng minh phần tử lỗi là Code hoặc Code đã đóng. Chưa phân biệt FindAll với đọc Current.ControlType trong hàm enumeration. Không suy nguyên nhân từ focus/Chrome/bố trí hoặc user; không resume/MANUAL/reconnect/thử lại. Source/helper/config/pins không đổi trong lượt.

`D01_SPLIT` Boot `feb593de` giữ **FAIL lịch sử**:192readback trước query0/fault, user khi đó báo một lần bấm nhưng0command được ghi; BOOST chưa xác minh, shutdown Ctrl+C PASS. Không thay bằng phiên mới hoặc sửa raw observer.

Metadata lịch sử `D01_SPLIT`: typed query19:00:50.3059783Z→50.6188232Z/312.9874ms trả window_type_count=0, enumeration_ok=true/attempts1, không candidate qua process/title vì danh sách ban đầu rỗng; unique-check từ chối. Snapshot riêng ngay sau50.6248241Z→50.7366545Z/111.9786ms hoàn tất, root10/control Window7 và thấy Code PID6412/HWND9439372/title firmware Wokwi; có một record metadata_error ElementNotAvailableException. Snapshot xảy ra sau query, không chứng minh trạng thái đúng tại thời điểm query hoặc nguyên nhân query0; không nới guard. User xác nhận hai cửa sổ cùng hiển thị không chứng minh bố trí sửa kết nối. Source/helper/config/pins/flow/store không đổi; raw log private. Không bấm lại/resume/reconnect sau fault.

`D01_NEW_HELPER` Boot19d92962 vẫn giữ **FAIL lịch sử**:96readback rồi discovery0 lúc18:03:28.192Z; snapshot sau lỗi thất bại,0command; shutdown PASS. Metadata của lượt mới có snapshot khả dụng hơn nhưng chưa giải thích lỗi lịch sử hoặc chứng minh đã sửa discovery.

**Lượt walkthrough lịch sử `TERMINAL_DIRECT_WALK` vẫn FAIL:** `TERMINAL_DIRECT_WALK`, Boot585ba6cc. Startup/Monitor cùng Boot, MODEL/AUTO, PWM133→255, DS45.5→39.5°C, tựAUTO và3readback sauAUTO được ghi nhận. Người dùng xác nhận một lần bấm; log có2UUID BOOST từ dashboard,2 broker PUBLISH và2 ACK accepted/duplicatefalse. Lệnh đầu ACK trễ hạn8s nên UI TIMEOUT/UNCONFIRMED; lệnh sau CONFIRMED. Chưa xác định nguồn lệnh thứ hai, không quy cho thao tác người dùng. Raw observer FAIL2!=1 giữ nguyên; dữ liệu nhiệt trải qua hai lệnh, không chấm một BOOST10 PASS. C native0/stop.done/resultSIGINT/permitthu hồi/khóa tự nhả; Stop/đóng Wokwi→B parent+child native0/Stoppedflows/reportstopped/khóa tự nhả→broker signal0/native0 đúng thứ tự. Cleanup PASS, không recovery khóa stale.

Raw log của lượt lịch sử này giữ private, metadata ở `TERMINAL_DIRECT_WALK`. C ghi3691readback/0bridgefault/0commandpublished/0byteSerial gửi. Không có click tự động trong observer, không agent publish/inject hoặc gửi tín hiệu thay Ctrl+C người dùng; B chuyển tiếp shutdown cho child qua thiết kế có sẵn. MANUAL tùy chọn không chọn, không reconnect/live rollback. Cuối lượt tài nguyên demo được giải phóng; hai Node baseline của người dùng giữ PID+creation. Hai worker công cụ cũ được thay khi kernel reset sau thời gian chờ, được ghi riêng, không tuyên bố mọi PID baseline bất biến.

FAIL lịch sử `TERMINAL_WALK`, Boot53a419fb, vẫn giữ: C ghi disposed nhưng thiếu result/khóa còn; B chỉ Stopping flows/thiếu stopped/khóa còn, PowerShell báo-1. Recovery hai khóa stale khi đó không tính là PASS shutdown. Lượt gọi trực tiếp mới không xóa kết quả lịch sử hoặc chứng minh nguyên nhân tổng quát của lỗi cũ.

**Hoàn tất phạm vi walkthrough demo Local đã thống nhất; không còn nhiệm vụ bắt buộc trong lượt này.** Dừng sau cập nhật bằng chứng/nghiệm thu/checkpoint; không tự mở thêm kiểm tra.

Các giới hạn bổ sung: chưa silent keepalive timeout, outage dài, ngắt riêng MQTT Node-RED, hủy BOOST bằng AUTO, BOOST60 Local, rollback HiveMQ chạy thật hoặc walkthrough15/15 Local. Không tự thêm các kiểm tra này thành yêu cầu của sáu chặng đã thống nhất. Không cần ProcMon hoặc truy tìm exception lịch sử để chứng minh lại các chức năng mới đã PASS.

## Hồ sơ đối chiếu lưu riêng

- `AUTH`: hồ sơ `wokwi-cooling/evidence/mosquitto-auth-loopback/20261201T111113848Z/assessment.json` (lưu riêng, không kèm repository).
- `ACL`: hồ sơ `wokwi-cooling/evidence/mosquitto-acl-loopback/20261201T112110519Z/assessment.json` (lưu riêng, không kèm repository).
- `LWT`: hồ sơ `wokwi-cooling/evidence/mosquitto-status-lwt/20261201T112816963Z/assessment.json` (lưu riêng, không kèm repository).
- `PROBE`: hồ sơ `wokwi-cooling/evidence/mqtt-local-live-recheck/20261201T174726675Z/assessment.json` (lưu riêng, không kèm repository).
- `FW`: hồ sơ `wokwi-cooling/evidence/cooling-local-trust-check/20261201T183534313Z/assessment.json` (lưu riêng, không kèm repository).
- `NR`: hồ sơ `wokwi-cooling/evidence/nodered-local-live/20261201T185005674Z/assessment.json` (lưu riêng, không kèm repository).
- `BRIDGE`: hồ sơ `wokwi-cooling/evidence/runner-bridge-local-live/20261201T192048963Z/assessment.json` (lưu riêng, không kèm repository).
- `MANUAL`: hồ sơ `wokwi-cooling/evidence/local-manual-model/20261202T035522954Z/assessment.json` (lưu riêng, không kèm repository).
- `FIX`: hồ sơ `wokwi-cooling/evidence/guard-publish-eperm-fix/20261202T052316566Z/verification.json` (lưu riêng, không kèm repository).
- `RECONNECT`: hồ sơ `wokwi-cooling/evidence/local-reconnect-private/20261202T054708735Z/assessment.json` (lưu riêng, không kèm repository).
- `AUTO`: hồ sơ `wokwi-cooling/evidence/local-auto-command/20261202T055719377Z/assessment.json` (lưu riêng, không kèm repository).
- `LOAD`: hồ sơ `wokwi-cooling/evidence/local-load-command/20261202T060914385Z/assessment.json` (lưu riêng, không kèm repository).
- `HEAT`: hồ sơ `wokwi-cooling/evidence/local-heat-command/20261202T062007180Z/assessment.json` (lưu riêng, không kèm repository).
- `OLD_EP`: hồ sơ `wokwi-cooling/evidence/local-reconnect/20261202T044113235Z/assessment.json` (lưu riêng, không kèm repository).
- `OLD_EXIT`: hồ sơ `wokwi-cooling/evidence/local-model-after-guard-fix/20261202T052854594Z/assessment.json` (lưu riêng, không kèm repository).

- `CURRENT_MANUAL`: hồ sơ `wokwi-cooling/evidence/local-manual-current/20261202T063931133Z/assessment.json` (lưu riêng, không kèm repository).

- `STATE_FIX`: hồ sơ `wokwi-cooling/evidence/state-publish-eperm-fix/20261202T064727864Z/assessment.json` (lưu riêng, không kèm repository).

- `MANUAL_AFTER_STATE`: hồ sơ `wokwi-cooling/evidence/local-manual-after-state-fix/20261202T065455464Z/assessment.json` (lưu riêng, không kèm repository).

- `ACL_SIM`: hồ sơ `wokwi-cooling/evidence/local-acl-simulation/20261202T070616818Z/assessment.json` (lưu riêng, không kèm repository).

- `TERMINAL_WALK`: hồ sơ `wokwi-cooling/evidence/local-demo-walkthrough/20261202T072334403Z/assessment.json` (lưu riêng, không kèm repository).

- `TERMINAL_DIRECT_WALK`: hồ sơ `wokwi-cooling/evidence/local-demo-direct-walkthrough/20261202T152615262Z/assessment.json` (lưu riêng, không kèm repository).

- `D01_NEW_HELPER`: hồ sơ `wokwi-cooling/evidence/local-d01-new-helper/20261202T175724230Z/assessment.json` (lưu riêng, không kèm repository).

- `D01_SPLIT`: hồ sơ `wokwi-cooling/evidence/local-d01-split-screen/20261202T185052020Z/assessment.json` (lưu riêng, không kèm repository).

- `D01_MANAGED`: hồ sơ `wokwi-cooling/evidence/local-d01-managed-helper/20261202T194626007Z/assessment.json` (lưu riêng, không kèm repository).


- `D01_NATIVE`: hồ sơ `wokwi-cooling/evidence/local-d01-native-helper/20261203T051238293Z/assessment.json` (lưu riêng, không kèm repository).
