# Demo MQTT Local — Wokwi VS Code

> Bản công khai không kèm raw log, ảnh và backup. Các đường dẫn hồ sơ ghi bằng chữ là mã tra cứu bản lưu riêng của nhóm, không phải liên kết tải file. Kết quả và giới hạn của từng phiên được giữ nguyên.

**Điều kiện áp dụng:** máy Windows đã được chuẩn bị Mosquitto, helper, private profile/DPAPI và build Local hợp lệ. Clone source hoặc chạy npm install chưa tạo các tài nguyên này. Xem [phụ thuộc và phần cần chuẩn bị riêng](../DEPENDENCIES.md). Không đưa credential hoặc build Local vào repository.

## Khởi động gọn: một lệnh

### Shortcut có đăng nhập trên máy demo

Mở **CNC Smart Cooling** trên Desktop và nhập mật khẩu **cnc_server**; tên tài khoản đã điền sẵn. Không cần mở Mosquitto hoặc công cụ kiểm tra đăng nhập riêng. Shortcut chạy launcher với `--login`: mở Mosquitto bằng cấu hình Local hiện có, rồi yêu cầu mật khẩu. Chỉ sau khi broker chấp nhận và client đăng nhập đóng sạch, launcher mới khởi động Node-RED, runner và mở workspace Wokwi. Sai mật khẩu giữ nguyên cửa sổ để nhập lại; đóng cửa sổ đăng nhập thì dừng broker do launcher vừa tạo, không mở hệ thống.

Sau khi đăng nhập và Node-RED sẵn sàng, trình duyệt mở ngay hai tab: **[Node-RED](http://127.0.0.1:1882/)** và **[CNC Monitor](http://127.0.0.1:1882/dashboard/cnc)**, không đợi Start Wokwi. Monitor chờ dữ liệu của phiên mới. Bạn vẫn cần **Start Simulator** và mở popup **ds1** theo bước 2 bên dưới; chờ **LOCAL_MAIN_READY** trước khi điều khiển. Wokwi tiếp tục dùng **cnc_esp32** riêng. Dừng theo bước 4 như trước. Nếu Mosquitto cũ còn chạy, dừng đúng cửa sổ đó trước khi dùng shortcut; launcher không chiếm hoặc tắt broker của phiên khác.

**Tự mở log Mosquitto từ bản chính cập nhật ngày 11/12/2026:** sau khi đăng nhập thành công, cửa sổ **Mosquitto Local - BOOST / ACK / telemetry** tự mở cùng bộ demo. Bấm BOOST trên Monitor để xem lệnh, ACK và telemetry thật; đối chiếu cùng `id` với `last_command_id`. Cửa sổ chỉ quan sát bằng các quyền đọc hiện có, không phát lệnh hoặc thay đổi nhiệt độ. Dữ liệu retained được đánh dấu rõ. Đóng riêng cửa sổ log vẫn giữ máy chạy; khi dừng launcher, cửa sổ và các kết nối quan sát tự đóng. Log nằm tại `mosquitto-log` bên trong thư mục log của chính phiên đang chạy. Chế độ `--no-open` không mở cửa sổ này. Nếu giao diện log không mở được, launcher ghi nhận lỗi và tiếp tục demo.

VS Code mở sẵn `wokwi-cooling/firmware/sketch.ino` trong cây **IoT-CNC** đầy đủ. Mục **Wokwi Local** trong cùng cửa sổ chứa `wokwi.toml` của build đã ghim. Nếu lần đầu mở workspace mới và VS Code báo **Restricted Mode**, xác nhận tin cậy workspace của nhóm trong VS Code trước khi chạy Wokwi.

**Bản Monitor được duyệt làm bản chính ngày 05/12/2026:** hiệu ứng nóng ở trục chính, luồng gió BOOST theo PWM thực và ba góc **Xem chip**, **Xem quạt**, **Xem máy**. Kéo chuột để xoay, dùng **+ / −** để thu phóng. Quạt có mặt hút hướng ra ngoài và mặt thổi hướng vào trục chính. Bản lưu và SHA-256 nằm trong hồ sơ `demo-tools/approved` trên máy demo.

Bản chính được duyệt tiếp với ESP32 cố định trên dầm sau, cảm biến DS18B20 ở phía sau trục chính và động cơ Z bắt trên cụm trượt, nối xuống vít me. Bó dây có ống bọc đi qua xích cáp ngắn ngay sau đầu cắt rồi tách đến quạt và cảm biến. Chuyển động gia công và đường cắt là hoạt ảnh minh họa. Nhiệt độ/PWM theo telemetry Wokwi, đường tín hiệu lệnh theo mã lệnh cùng Boot, ACK và telemetry xác nhận thực thi.

Cửa sổ/shortcut được chuẩn bị riêng ngoài repository tại `%LOCALAPPDATA%\IoT-CNC\demo-tools\mqtt-auth`. Không có mật khẩu trong shortcut, tham số hoặc log. Đây là bước xác thực trước khi mở bộ demo, không khóa việc chạy riêng VS Code/Node-RED trên Windows. Các lệnh trực tiếp không có `--login` vẫn giữ hành vi trước đây.

Shortcut hiện trỏ **trực tiếp tới Node**, chạy `local-main.cjs --login`, không qua lệnh gọi native trong PowerShell. Trong phiên20261204T182130045Z/Boot2e99b9bc, người dùng bấm Ctrl+C một lần và giữ cửa sổ mở: launcher còn sống sau `runner.stopped`, chờ đóng tab Wokwi rồi dừng Node-RED/broker. Kết quả **STOPPED**, launcher native exit0 (giữ handle từ trước Ctrl+C), runner/Node-RED/broker exit0, không force-kill; cổng1882/1883/4000 và ba khóa tự giải phóng, guard bị thu hồi. Khi kiểm giao diện, Wokwi đã ở trạng thái Stop; assistant đóng riêng tab để cổng4000 đóng. Đây là PASS shutdown của shortcut hiện tại, giữ riêng với các phiên PowerShell bị ngắt trước đó.

**Bản chính cập nhật 05/12/2026:** shortcut vẫn gọi Node trực tiếp; cửa sổ hiển thị log và chuyển Ctrl+C tới tiến trình quản lý riêng. Tiến trình quản lý giữ nguyên thứ tự runner → chờ Stop/đóng Wokwi → Node-RED → broker → kiểm cổng/khóa. Khi bấm Ctrl+C, giữ cửa sổ mở, Stop và đóng riêng tab Wokwi khi được nhắc; chờ **LOCAL_MAIN_STOPPED**. Kiểm một phiên Boot `af3a06b2` đạt READY và shutdown: cửa sổ/tiến trình quản lý cùng exit0, runner/Node-RED/broker exit0, không force-kill, ba cổng và khóa sạch. Bằng chứng private: `logs/shutdown-supervisor/20261205T014210511Z/assessment.json`. Nhánh xử lý khi đóng terminal đột ngột đã thêm nhưng chưa thử riêng trong phiên này. FAIL trước đó Boot11385da2 với launcher thoát giữa STOPPING vẫn được giữ; không thay bằng PASS của phiên mới.

**Đã chốt kèm Telegram sau kiểm Wokwi:** Boot `1c985933`, chọn MANUAL rồi đặt ds1=60°C/57°C; Serial/MQTT xác nhận OVERHEAT/AUTO và người nhận xác nhận hai tin Telegram tương ứng. Không ghi nhận cảnh báo nóng lặp khi giữ60°C. Shutdown cùng phiên đạt STOPPED, host/owner/runner/Node-RED/broker đều exit0, không force-kill, cổng/khóa sạch. Chi tiết và phạm vi tại [kết quả Telegram](CNC_TELEGRAM_SETUP.md#kiểm-telegram-60c57c-trên-firmware-wokwi--bản-chính). Bản chính hiện dùng quy trình shortcut → đăng nhập → Start Wokwi → mởds1 → READY; token private đã lưu được nạp tự động, máy cần Internet. Manifest/SHA256 và bằng chứng raw giữ ngoài repository tại hồ sơ approved của máy nhóm; không kèm token, mật khẩu hoặc log private.

Phần đăng nhập mới đã kiểm riêng nhánh chặn/hủy; người dùng đã nhập mật khẩu thành công, Node-RED sẵn sàng và workspace Wokwi đã mở. Phiên này chưa có Boot/readback: launcher dừng do quá thời gian chờ Start Wokwi/mở ds1; các tiến trình con thoát0, cổng được giải phóng và không force-kill. Ở phiên tiếp theo 20261204T175540293Z, người dùng tự đăng nhập; assistant Start Wokwi và mở ds1, launcher đạt LOCAL_MAIN_READY trên Boot719f81c3: 23 readback, seq36 Serial/MQTT khớp, DS18B20 45,5°C, MODEL/AUTO/50W, bridge không fault. Đây là PASS khởi động tới READY; chưa BOOST hoặc kiểm shutdown trong phiên này. Giữ nguyên lỗi/timeout trước và không dùng 22 PASS lịch sử thay kết quả của phiên mới.

Bản đã đạt READY và bản hiện hành được lưu riêng có manifest/SHA256 ngoài source tại `%LOCALAPPDATA%\IoT-CNC\demo-tools\approved\LATEST.json`. Đã kiểm thực tế một lần khởi động mới (phiên20261204T181019224Z): user đăng nhập, hai trang tự mở trước khi Start Wokwi; Monitor hiện CHỜ TELEMETRY và cổng4000 chưa có listener. Sau Start/mởds1, đạt LOCAL_MAIN_READY Boot5e15a7fa, 11readback/seq25/DS45,5°C/MODEL/AUTO/50W/khôngfault; chưa BOOST hoặc shutdown phiên mới. Phiên cũ719f81c3 cần recovery vì launcher thoát sau runner.stopped, còn Node-RED/broker; đã dọn đúng PID và ghi bằng chứng, không coi là shutdown bình thường PASS.

### Khởi động trực tiếp

Các lệnh dưới đây giữ cho chẩn đoán. Kết quả shutdown vừa nêu áp dụng cho shortcut chạy Node trực tiếp; cách gọi qua pipeline PowerShell trước đó đã có phiên bị ngắt giữa cleanup, được giữ trong hồ sơ lịch sử.

Trong PowerShell, có thể chạy từ bất kỳ thư mục nào:

```powershell
node C:\IoT-CNC\wokwi-cooling\scripts\local-main.cjs
```

Lệnh tương đương khi terminal ở `C:\IoT-CNC`: `npm.cmd run cooling:local`.

1. Launcher dùng `profiles/local-main.json` để kiểm đúng build Local đã ghim; tự chạy Mosquitto loopback, Node-RED và runner/bridge với credential private hiện có. Không rebuild, không tạo tài khoản hoặc thay HiveMQ.
2. Trong cửa sổ firmware VS Code vừa mở: **F1 → Wokwi: Start Simulator**, rồi bấm **DS18B20 ds1** để mở popup. Đây là hai thao tác còn lại; không cần gõ thêm lệnh. Nếu VS Code chưa mở tự động, dùng đường dẫn workspace launcher in ra. Workspace cần Trusted và license Wokwi đã kích hoạt.
3. Giữ mô phỏng chạy và popup mở. Hai tab Node-RED/CNC Monitor đã được mở khi Node-RED sẵn sàng. Launcher chỉ báo **LOCAL_MAIN_READY** sau khi có ít nhất ba readback ds1 cùng Boot; sau đó mới thao tác điều khiển. Trang [demo chỉ quan sát](http://127.0.0.1:1882/cnc-demo/) vẫn có thể mở riêng.
4. Để dừng, tại terminal launcher bấm **Ctrl+C một lần**. Chờ thông báo runner đã dừng, rồi **Stop simulation và đóng riêng tab Wokwi**. Launcher chờ cổng4000 đóng trước khi tự dừng Node-RED và broker. Chờ **LOCAL_MAIN_STOPPED** rồi mới đóng terminal. Nếu chạy qua npm và được hỏi `Terminate batch job (Y/N)`, trả lời `Y` sau khi cleanup kết thúc.

Các tab trình duyệt có thể để mở; khi ngừng nhận dữ liệu, số đo hiện tại sẽ được ẩn. Không đóng popup ds1, Pause Wokwi hoặc kéo nhiệt độ khi nguồn là MODEL. Muốn chỉnh cảm biến bằng tay, chọn MANUAL và chờ xác nhận trước.

### Khi bấm Tăng nguồn nhiệt mà ds1 đứng yên

Bản sửa cầu nối ngày 05/12/2026 xử lý trường hợp Wokwi Pause đúng lúc đang ghi cảm biến. Cầu nối hủy thao tác đó, đợi hai mẫu mới rồi kiểm tra lại phiên đang chạy trước khi cập nhật ds1. Lỗi giao diện khác vẫn yêu cầu xác nhận MANUAL rồi MODEL. Kiểm phiên mới Boot `0e845e96` sau Pause/Resume đạt 33 readback, tăng tải 50 → 75 W làm ds1 tăng 45,5 → 48°C; BOOST đạt PWM255 và ds1 giảm còn 47,5°C, bridge không fault. Bằng chứng private nằm trong `wokwi-cooling/evidence/ds1-pause-recovery/result.json`.

1. Xem thanh điều khiển Wokwi. Nếu nút **Resume** màu vàng đang hiện, bấm để mô phỏng tiếp tục chạy. Giữ tab Wokwi hiển thị và mở popup **DS18B20 ds1**.
2. Trong Monitor, chọn **Tự động cập nhật** (`MODEL`). Sau khi mở demo từ đầu, chờ launcher in `LOCAL_MAIN_READY` rồi mới gửi lệnh. Trong `MANUAL`, giá trị ds1 do người dùng chỉnh trong Wokwi.
3. Bấm **Tăng nguồn nhiệt** một lần. Công suất tăng **25 W** và bảng lệnh sẽ hiện **ĐƯỢC CHẤP NHẬN** rồi **Telemetry xác nhận**. Chờ vài mẫu để nhiệt độ thay đổi và ESP32 đọc lại ds1. Bấm **Đặt lại nguồn nhiệt** để trở về mức demo **50 W**.

Kiểm tra ngày 05/12/2026 trên Boot `fc70a2d7`. Wokwi ở trạng thái Pause và cầu nối báo Serial cũ. Sau Resume, lệnh Monitor đổi tải **50 → 75 W**, DS18B20 tăng **45,5 → 48,8°C**, rồi lệnh đặt lại được xác nhận ở **50 W**. Lần kiểm tra dùng phiên Local đang mở sau khi đăng nhập, chưa tắt máy để tái hiện.

Nếu cổng1882/1883/4000 đang có phiên khác, launcher từ chối chạy trùng và không tắt tiến trình đó. Dừng đúng phiên đang chạy trước; không xóa khóa để chạy vượt kiểm tra. Log và `session.json` của lệnh gộp nằm ngoài source tại `%LOCALAPPDATA%\IoT-CNC\profiles\local\logs\local-main\<session>`. Firmware/hash, credential, ACL và hai launcher con được dùng lại; một lần khởi động READY không thay thế nghiệm thu BOOST/MANUAL/reconnect.

Các mục ba terminal bên dưới được giữ để chẩn đoán hoặc vận hành riêng từng thành phần.

Kiểm chứng lệnh gộp ngày03/12/2026 (hồ sơ lưu riêng: `wokwi-cooling/evidence/local-main-integration/20261203T095150462Z/assessment.json`): Boot `fa0c1127`,44 readback ds1 khớp Serial/MQTT, MODEL/AUTO/50W; hai tab Chrome tự mở. Ctrl+C → runner exit0 → Stop/đóng Wokwi → Node-RED/broker exit0; cổng1882/1883/4000 và khóa được giải phóng, không force-kill. Đây là kiểm tra khởi động/shutdown, không chạy lại D01. Mã thoát host PTY/PowerShell sau Ctrl+C là1 được ghi riêng; không coi đó là mã thoát native của launcher. Lần thử đầu có lỗi kiểm cổng IPv6 và cửa sổ ẩn được giữ nguyên bằng chứng, đã sửa và kiểm lại ở phiên này.

Nhóm 14 · cập nhật 03/12/2026. [Nghiệm thu Local](CNC_MQTT_LOCAL_ACCEPTANCE.md): **21 PASS chức năng/IPC theo các phiên đã ghi + D01 PASS**, tổng **22 PASS, 0 FAIL, 0 NOT TESTED** trong hai bảng bắt buộc. Hoàn tất phạm vi walkthrough demo Local đã thống nhất.

Walkthrough D01 mới nhất theo guide này, Boot `394a7ebf` (hồ sơ lưu riêng: `wokwi-cooling/evidence/local-d01-native-helper/20261203T051238293Z/assessment.json`) **PASS** với helper native mới và build Local ghim không rebuild: đúng một click → một widget-send → một lệnh BOOST10, ACK accepted/duplicate=false trong208ms; PWM133→255, DS18B20 thật45,5→41°C, tự AUTO. Toàn phiên459 readback khớp Serial/MQTT,0 bridge fault. Shutdown Ctrl+C C → Stop/đóng Wokwi → Ctrl+C B → broker đúng thứ tự; native exit C/B/Node-RED con/broker đều `0`, cổng/khóa/runtime của phiên đã giải phóng, tiến trình có sẵn được giữ.

Giới hạn: D01 không chọn MANUAL tùy chọn và không thử reconnect/live rollback. MANUAL/reconnect có bằng chứng riêng trong bảng nghiệm thu, chưa chạy lại trên helper mới. Không dùng D01 để tuyên bố mọi lỗi gián đoạn đã hết hoặc nguyên nhân gốc UIA lịch sử đã được chứng minh. TCP1883 không có TLS; phạm vi Local là loopback/gateway tin cậy.

**FAIL lịch sử được giữ:** walkthrough Boot `585ba6cc` (hồ sơ lưu riêng: `wokwi-cooling/evidence/local-demo-direct-walkthrough/20261202T152615262Z/assessment.json`) ghi nhận ACK/PWM tăng/ds1 giảm/tự AUTO và shutdown đúng thứ tự, native exit C/B/child/broker đều `0`. Tuy nhiên có hai UUID BOOST, lệnh đầu ACK trễ/UI TIMEOUT, nên phiên đó chưa chứng minh demo một BOOST10 đạt và vẫn FAIL. Nguyên nhân sự kiện thứ hai chưa rõ; không quy lỗi cho người dùng hoặc sửa raw observer FAIL thành PASS. Các lượt discovery FAIL lịch sử cũng giữ trong [nghiệm thu](CNC_MQTT_LOCAL_ACCEPTANCE.md).

Các kiểm tra shutdown riêng trước D01: Ctrl+C gọi trực tiếp không `*>` đã **PASS riêng từng phiên** tại runner C, Boot `b480de5b` (hồ sơ lưu riêng: `wokwi-cooling/evidence/local-runner-ctrlc-direct/20261202T144229871Z/assessment.json`) và Node-RED B (hồ sơ lưu riêng: `wokwi-cooling/evidence/local-nodered-ctrlc-direct/20261202T145808939Z/assessment.json`). Walkthrough cũ có chuyển hướng B/C (hồ sơ lưu riêng: `wokwi-cooling/evidence/local-demo-walkthrough/20261202T072334403Z/assessment.json`) vẫn là FAIL lịch sử; các kiểm tra riêng không thay kết quả walkthrough hoặc chứng minh toàn bộ nguyên nhân lỗi.

## Chuẩn bị

- Dùng máy Windows đã cấu hình Mosquitto2.1.4, Node.js/dependencies, VS Code/Wokwi có license; đăng nhập đúng Windows user đã cấp DPAPI. Hai account và credential store đã có, không nhập password vào lệnh hoặc source.
- Build Local ghim: `cooling-local-20261201T181156004Z`. Workspace: `%LOCALAPPDATA%\IoT-CNC\profiles\local\builds\cooling-local-20261201T181156004Z\firmware`. Dùng nguyên ELF/BIN và `wokwi.toml`, không rebuild hoặc đưa artifact Local lên Cloud.
- Trước chạy, ghi trạng thái cổng1882/1883/4000, khóa `C:\IoT-CNC\wokwi-cooling\runtime\*.lock` và tên các log `node-red-*.log` đã có trong thư mục private. Nếu đang có phiên khác, dừng đúng chủ sở hữu trước; không xóa khóa hoặc tắt hàng loạt tiến trình.
- Thư mục `%LOCALAPPDATA%\IoT-CNC\profiles\local\logs` đã được bảo vệ user+SYSTEM. Broker A và log chi tiết của B/C được lưu tại đó. B/C hiển thị READY/trạng thái trên terminal; không chép raw log/DPAPI/password file vào source hoặc bản chia sẻ.

## Khởi động ba terminal PowerShell

Trong **mỗi terminal**, chạy hai dòng này trước; giữ terminal mở suốt demo:

```powershell
Set-Location C:\IoT-CNC
$demoLogs = Join-Path $env:LOCALAPPDATA 'IoT-CNC\profiles\local\logs'
```

**A — Mosquitto:** dùng config loopback hiện có (`allow_anonymous false`, password file và ACL riêng).

```powershell
$log = Join-Path $demoLogs ("demo-broker-" + (Get-Date -Format yyyyMMdd-HHmmssfff) + ".log")
Write-Host "Log: $log"
& 'C:\Program Files\mosquitto\mosquitto.exe' -c "$env:LOCALAPPDATA\IoT-CNC\mosquitto\mosquitto.local.conf" -v *> $log
```

Trong một terminal phụ, xác nhận cổng1883 vừa mở là broker do A tạo, rồi ghi PID để dừng đúng phiên:

```powershell
Get-NetTCPConnection -State Listen -LocalPort 1883 | Select-Object LocalAddress,LocalPort,OwningProcess
```

Chỉ tiếp tục khi listener là `127.0.0.1:1883` và PID thuộc Mosquitto của A. Node-RED/runner dùng `127.0.0.1:1883`; ESP32 dùng `host.wokwi.internal:1883`. TCP này không có TLS.

**B — Node-RED Local:**

```powershell
node .\wokwi-cooling\scripts\start-node-red-local.cjs
```

Chờ **terminal B** báo `LOCAL_NODE_RED_READY`. Launcher vẫn ghi stdout/stderr của tiến trình Node-RED con vào log private sẵn có; store mã hóa và key DPAPI được dùng lại trong runtime Local riêng.

**C — runner/bridge Local:**

```powershell
node .\wokwi-cooling\scripts\open-vscode.cjs --profile local --build-id cooling-local-20261201T181156004Z
```

Chờ **terminal C** báo `VSCODE_WAITING` **trước khi Start Wokwi**. Giữ B/C chạy trực tiếp như hai lệnh trên, không thêm `*> $log`. Hai script tương ứng với npm scripts `cooling:nodered:local` và `cooling:runner:local`; để dùng một terminal, chạy lệnh gộp `cooling:local` ở đầu hướng dẫn.

### Log private của đúng phiên

Thực hiện mục này sau bước 3 của phần “Mở Wokwi và CNC Monitor” bên dưới, khi C đã báo `VSCODE_READY`, trước khi demo điều khiển. Trong terminal phụ tại `C:\IoT-CNC`, đọc metadata để nhận diện phiên:

```powershell
$demoLogs = Join-Path $env:LOCALAPPDATA 'IoT-CNC\profiles\local\logs'
$localRuntime = Join-Path $env:LOCALAPPDATA 'IoT-CNC\profiles\local\runtime'
Get-Content -LiteralPath (Join-Path $localRuntime 'local-session.json') -Raw | ConvertFrom-Json | Select-Object ready,nodeRedPid,started,stopped,exitCode,forcedKill
Get-Content -LiteralPath 'C:\IoT-CNC\wokwi-cooling\runtime\node-red.lock' -Raw | ConvertFrom-Json | Select-Object pid,started
Get-Content -LiteralPath (Join-Path $localRuntime 'runner-latest.json') -Raw | ConvertFrom-Json | Select-Object pid,directory
```

- **B:** `$demoLogs\node-red-<epoch>.log` chứa stdout/stderr Node-RED con; `local-session.json` ghi PID con, READY và kết quả dừng. Ghi nhận tệp mới xuất hiện của lượt chạy, đối chiếu timestamp trong tên tệp với lúc khởi động và report; không lấy log lịch sử chỉ vì `CreationTime` mới.
- **C:** `runner-latest.json` chỉ sang thư mục private `$demoLogs\vscode-runner\<session>\` của runner sau `VSCODE_READY`. Thư mục này có `serial.log`, `serial-frames.jsonl`, `mqtt.jsonl`, `adapter.jsonl`, `core-bridge.jsonl`, `bridge-write-guard.json`; khi dừng có `cleanup.jsonl` và `result.json`.
- Đối chiếu PID/thời gian mới và Boot/seq của phiên hiện tại trước khi dùng metadata; file `*-latest` hoặc report cũ có thể còn sau khi phiên trước đã dừng. Đọc raw log trong vùng private khi cần; B/C không tạo file `demo-nodered-*` hay `demo-runner-*` để bắt console trong cách gọi này.

## Mở Wokwi và CNC Monitor

1. VS Code → mở **đúng workspace Local ở trên**, đã Trusted. F1 → **Wokwi: Start Simulator** một lần.
2. Bấm **DS18B20 `ds1`** trên mạch, giữ popup nhiệt độ và tab mô phỏng hiển thị.
3. Chờ terminal C có `VSCODE_READY`; mở **http://127.0.0.1:1882/dashboard/cnc**.
4. Ghi PID/thư mục log theo mục “Log private của đúng phiên”; xác nhận ONLINE, sensor OK, nguồn MODEL, controller AUTO, tải NORMAL_LOAD50W; Boot/seq mới khớp Wokwi Serial. Caption HiveMQ cũ trên UI không chứng minh broker; dùng config và log CONNECT của broker Local.
5. Demo ngắn: BOOST10 một lần, chờ ACK/Telemetry xác nhận, PWM tăng, **ds1 thực** giảm rồi tự AUTO. Có thể minh họa MANUAL giữ42°C khoảng8s rồi MODEL cập nhật15s; MANUAL/MODEL là nguồn cảm biến, AUTO là chế độ điều khiển. Ghi số đo/Boot thực tế, không lấy chip_model thay ds1 hoặc ép trùng số lịch sử.

Nếu thiếu READY, hash/flow khác, sensor/bridge fault hoặc không có ACK: lưu thời điểm/log private và dừng đúng phiên; không bấm lặp hoặc đổi cấu hình để vượt kiểm tra.

Trong lần kiểm shutdown C, discovery từng báo `Expected exactly one firmware VS Code window; found 0`, khiến bridge pause trước Ctrl+C. Shutdown PASS không chứng minh bridge cập nhật liên tục. Nếu lỗi này lặp lại, ghi nhận và dừng; telemetry MQTT mới riêng lẻ không chứng minh ds1 được bridge cập nhật.

## Trang trình bày chỉ quan sát

Khi Local đang chạy theo các bước trên, mở **http://127.0.0.1:1882/cnc-demo/** ở tab/cửa sổ riêng. Trang gồm sơ đồ hệ thống, minh họa máy CNC/quạt theo PWM thật, diễn biến lệnh và biểu đồ DS18B20/PWM. Giữ Wokwi cùng popup ds1 hiển thị; thao tác điều khiển tại CNC Monitor như cũ.

Trang đọc cùng view trong bộ nhớ Node-RED mà CNC Monitor đang nhận, khoảng một lần/giây; không tạo MQTT client, gửi lệnh, ghi ds1 hoặc thay flow. Không cần thêm terminal hay credential. Link “Mở CNC Monitor” chỉ mở giao diện điều khiển hiện có.

ACK phải khớp UUID/Boot; bước giảm nhiệt/AUTO chỉ được đánh dấu khi có mẫu cảm biến/trạng thái tương ứng trong cùng Boot. Nếu thiếu mẫu trước lệnh trong bộ đệm lịch sử, trang ghi chưa đủ bằng chứng. Dữ liệu quá5giây hoặc mất kết nối làm ẩn số đo hiện tại/dừng hoạt ảnh; biểu đồ và lệnh cũ còn lại được ghi là lịch sử. Minh họa quạt theo PWM, không phải phép đo RPM.

Trang là phần bổ sung sau D01 PASS; kết quả D01 cũ không tự chứng minh mọi hành vi trang mới. Kiểm giao diện bằng phát lại có nhãn riêng, không thay cho một phiên sống.

## Dừng sạch

**Với shortcut hiện tại:** Ctrl+C một lần tại cửa sổ launcher → chờ runner dừng → Stop simulation và đóng riêng tab Wokwi → chờ `LOCAL_MAIN_STOPPED`. Giữ cửa sổ launcher mở tới khi hoàn tất; cửa sổ Node có thể tự đóng sau khi tiến trình thoát. Shutdown mới nhất đã xác nhận mã native0 và giải phóng đúng tài nguyên ở phiên2e99b9bc như mục shortcut trên. Quy trình ba terminal bên dưới giữ để vận hành riêng các thành phần.

**D01 mới nhất đã đạt toàn bộ shutdown:** C gọi trực tiếp có native exit `0`, `stop.done`, result `SIGINT`, permit thu hồi và khóa tự nhả; sau đó Stop/đóng Wokwi. B gọi trực tiếp có launcher và Node-RED con đều native exit `0`, log `Stopped flows`, report child exit `0` và khóa tự nhả; broker đúng chủ sở hữu nhận shutdown và native exit `0`. Các shell A/B/C còn ở prompt, không còn child ứng dụng; không kill hoặc recovery khóa. Xem shutdown-proof của Boot `394a7ebf` (hồ sơ lưu riêng: `wokwi-cooling/evidence/local-d01-native-helper/20261203T051238293Z/shutdown-proof.json`).

1. **Terminal C:** Ctrl+C **một lần**; giữ Wokwi mở trong lúc runner dừng. Sau khi prompt trở lại, kiểm đúng thư mục private của phiên: `cleanup.jsonl` tới `stop.done`, `result.json` có `finished`, `stop_reason: SIGINT`, Boot khớp và không có trường `error`; guard có `connected: false`, `allowed: false`, `permit_id` rỗng, khóa `wokwi-session.lock` tự nhả. Prompt hoặc riêng mốc `disposed` không đủ chứng minh cleanup hoàn tất. Nếu C đã tự thoát lỗi, ghi nhận lỗi thay vì coi là dừng thành công.
2. Trong VS Code: **Stop the simulation**, rồi đóng riêng tab Wokwi. Xác nhận nút Start trở lại.
3. **Terminal B:** Ctrl+C **một lần**; chờ Node-RED và launcher dừng, prompt trở lại. Log private đúng phiên phải có `Stopped flows`; `local-session.json` có `stopped`, `exitCode: 0`, không có `forcedKill: true`. Kiểm PID con đã ghi nhận và PID launcher từ `node-red.lock` trước dừng đều đã thoát, khóa tự nhả. `Stopping flows` riêng lẻ chưa đủ.
4. Trong terminal phụ, thay `<PID-broker-A>` bằng PID đã xác nhận của phiên A:

   ```powershell
   & 'C:\Program Files\mosquitto\mosquitto_signal.exe' -p <PID-broker-A> shutdown
   ```

   Chờ A trả dấu nhắc. Chỉ dừng broker do demo tạo; broker có sẵn thuộc phiên khác được giữ nguyên.
5. Kiểm lại cổng1882/1883/4000, hai khóa `wokwi-session.lock`/`node-red.lock` và PID của phiên. Tài nguyên demo phải được giải phóng, tiến trình có sẵn giữ như ban đầu. Không dùng kill hàng loạt hoặc xóa khóa còn chủ sở hữu sống.

Ghi PID/Boot/thời gian phiên trước khi dừng để đối chiếu. Nếu ghi `$LASTEXITCODE`, đọc ngay tại B/C sau khi prompt trở lại, trước lệnh native khác, và ghi rõ đây là mã PowerShell báo. Khóa stale phải được lưu và xác minh đúng owner đã chết trước khi recovery; recovery không thay cho PASS dừng bình thường.

## Rollback HiveMQ

Sau khi Local đã dừng và giải phóng cổng/khóa, mở folder **`C:\IoT-CNC\wokwi-cooling\firmware`** với build HiveMQ ghim `20261130T174522363Z-553d32a8`, rồi chạy tại `C:\IoT-CNC`:

```powershell
npm.cmd run cooling:vscode
```

Tiếp tục theo [hướng dẫn VS Code/HiveMQ](CNC_VSCODE_DEMO.md). Khi dừng nhánh này, xử lý Y nếu npm hỏi `Terminate batch job (Y/N)?` theo guide. Không cần sửa `config.json`, đổi topic, chép flow/credential Local sang HiveMQ hoặc xóa kho Local. Đây là phương án dùng lại cấu hình/pin đã bảo toàn; chưa kiểm live rollback sau các thay đổi shared scripts.

Hoàn tất phạm vi demo Local đã thống nhất; không còn nhiệm vụ kiểm thử bắt buộc trong phạm vi này. Các FAIL lịch sử và giới hạn nêu trên giữ nguyên, chưa kiểm live rollback. Không dùng kết quả ở một phiên để thay bằng chứng chưa có ở phiên khác.
