# MQTT Authentication — bản thiết kế chặng 1

> Thiết kế lịch sử, không phải phương án Authentication đã triển khai. MQTT Local hiện dùng xác thực tài khoản và ACL tại Mosquitto; chưa triển khai HMAC ở tầng ứng dụng. Kết quả hiện hành ở [bảng nghiệm thu MQTT Local](CNC_MQTT_LOCAL_ACCEPTANCE.md).

Ngày: 2026-12-01, Asia/Bangkok. Trạng thái: DỰ THẢO CHỜ CHỐT MÔ HÌNH TIN CẬY/CẤP KHÓA.
Chỉ thiết kế; chưa có implementation hoặc kiểm thử dịch vụ Authentication. Không tạo credential.

## 1. Căn cứ và phạm vi

- `PRIMARY_VERSION.json`: primary `C:\IoT-CNC`, `BAN_CHINH` là snapshot; không phải Git repository.
- `config.json` trong `wokwi-cooling`: HiveMQ công khai TCP1883, root `n14/cnc/476196575269685249` (R), device `n14-cnc-01`.
- `firmware/sketch.ino:107–131,134–178`: MQTT callback chỉ kiểm schema/device/Boot; kết nối không username/password/TLS. Chưa có authentication ứng dụng.
- `node-red/engine.js:16–37,61–92,116–129`: freshness, phát lệnh, ACK và telemetry xác nhận; chưa có auth gate/MAC.
- `runtime/flows.json`: `wokwi_n14_engine` output2 → `wokwi_n14_out`; MQTT in telemetry/status/ack. Node-RED userDir này được chọn bởi `scripts/start.cjs:16–25`.
- `scripts/build-firmware.cjs:6`: source firmware gốc là `reference/sketch.ino`; không sửa riêng sketch sinh ra rồi để generator ghi đè.
- E8 `wokwi-cooling/evidence/vscode-walkthrough/20261201T073715488Z/assessment.json`: Boot a794e110, demo15/15 PASS là baseline lịch sử, không phải nghiệm thu auth.

## 2. Phương án đề xuất và điểm quyết định

Giữ broker/prefix; thêm challenge–response HMAC-SHA256 dùng khóa riêng từng thiết bị và MAC cho mọi lệnh điều khiển. Không truyền khóa hay mật khẩu qua MQTT. `device_id`, Boot và client ID chỉ dùng định tuyến/ràng buộc, không chứng minh danh tính.

Tin cậy Node-RED, tài khoản Windows, bước cấp khóa/build và môi trường Wokwi thực thi firmware. Không tin broker, người subscribe/publish công khai hoặc trường JSON không có MAC. Đối thủ mạng có thể nghe, sửa, chèn, replay, trì hoãn và chặn gói; HMAC không bảo mật nội dung hoặc chống DoS. Không dùng mật khẩu người dùng dễ đoán làm khóa HMAC.

Khóa K là 32 byte ngẫu nhiên do người quản trị cấp riêng, không có mặc định/chia sẻ chung. Node-RED đọc từ tệp riêng ngoài repository, giới hạn quyền tài khoản; cấu hình chỉ chứa đường dẫn. Firmware nhận khóa qua bước build riêng, không đưa vào source sinh, log, evidence hoặc manifest có nội dung khóa. ELF/BIN chứa khóa phải được coi là nhạy cảm, không công bố/copy vào evidence. Chưa chọn hay tạo đường dẫn/khóa trong lượt này. Build hiện tại chưa bị thay đổi.

**Giới hạn Wokwi:** người có firmware/ELF hoặc kiểm soát môi trường mô phỏng có thể lấy khóa/giả thiết bị. Không hứa bảo vệ khóa bằng phần cứng trong mô phỏng. Chất lượng entropy của API RNG trong đúng Wokwi hiện tại chưa được xác minh. Telemetry/ACK/LWT hiện không được ký; thiết kế này không biến toàn bộ đường cảm biến/bridge thành kênh tin cậy hoặc bảo mật sản xuất.

**Cần chốt trước khi triển khai:** chấp nhận mô hình demo HMAC trên broker hiện tại, với môi trường mô phỏng đáng tin và cấp khóa ngoài project hay không. Nếu không chấp nhận ranh giới này, cần thiết kế lại đường kết nối bằng broker TLS có credential/ACL riêng (vẫn cần auth ứng dụng nếu thầy yêu cầu PASS/FAIL), cùng quy trình cấp khóa. Không tự đổi hạ tầng. TLS cũng không giải quyết việc người giữ firmware lấy khóa.

## 3. Topic và payload tối thiểu được đề xuất

Hai topic mới, chỉ sau khi thiết kế được xác nhận; QoS1, retain=false; cả hai đầu từ chối gói retained.

| Topic | Chiều | Các bản tin |
|---|---|---|
| `R/auth/request` | ESP32 → Node-RED | `hello`, `proof` |
| `R/auth/response` | Node-RED → ESP32 | `challenge`, `result` |

Mọi bản tin có `v:1, type, device_id, boot_id, client_nonce`. `client_nonce` mới 32 byte mỗi lần MQTT connect, kể cả Boot không đổi; không tái sử dụng Boot32-bit làm nonce bảo mật. Nonce và session dùng hex thường, kiểm đúng độ dài.

- `hello`: các trường chung; chưa xác thực, chỉ được tạo pending có giới hạn.
- `challenge`: thêm `server_nonce`32 byte, `session_id`16 byte ngẫu nhiên, `handshake_ms:10000`, `lease_ms:600000`, `mac`.
- `proof`: lặp toàn bộ tuple của challenge và thêm `mac` theo nhãn client-proof.
- `result`: tuple như trên, thêm `result:PASS|FAIL`, `reason` enum, `mac` theo nhãn server-result; FAIL luôn `lease_ms:0`.

MAC bao phủ version, type/nhãn vai trò, topic đầy đủ và MỌI trường nghiệp vụ, trừ chính mac. Chốt encoding v1: danh sách trường cố định cho từng type theo thứ tự trên; mỗi chuỗi ASCII là uint32 big-endian độ dài byte + byte chuỗi; số là chuỗi thập phân chuẩn không dấu/không zero thừa. Không ký JSON.stringify tùy thứ tự; từ chối kiểu, trường thừa, khóa trùng, payload quá cỡ trước khi cấp phát lớn. Cần golden vector Node.js/ESP32 trước tích hợp.

HMAC-SHA256(K, encoded-message), tag đủ32 byte; so sánh constant-time sau kiểm độ dài. Nhãn riêng cho challenge/proof/result/command tránh dùng một MAC cho vai trò khác. Khóa phiên lệnh Kcmd = HMAC(K, encoding('cmd-key',device,boot,client_nonce,server_nonce,session_id)); không truyền Kcmd.

## 4. Trình tự, timeout và replay

1. Sau MQTT connect, ESP32 vào LOCKED, xóa quyền/epoch cũ, subscribe response rồi gửi hello; ghi mốc monotonic t0.
2. Server tra device trong registry, sinh challenge và pending tối đa10s. Hello công khai không được xóa/ghi đè phiên đã xác thực. Giới hạn pending/rate/payload; không ghi secret vào context/debug.
3. ESP32 kiểm challenge MAC, tuple, pending và deadline; chỉ sau đó gửi proof. Server kiểm proof bằng K và pending còn hiệu lực, chỉ dùng challenge một lần.
4. Server phát result có MAC; ESP32 chỉ mở khóa sau PASS hợp lệ trong10s từ t0, đúng tuple và đúng MQTT connection epoch. FAIL hợp lệ đóng pending/quyền. Sai MAC/khác tuple/retained bỏ qua, không kéo dài timeout.
5. Lease tối đa600s từ khi bắt đầu hello ở mỗi bên, không tính lại từ lúc nhận PASS. Dùng monotonic để không cần NTP; cách tính phía ESP32 bảo thủ hơn thời gian bắt đầu server nhận hello. PASS/proof gửi lại do QoS không gia hạn lease.
6. MQTT mất kết nối/reboot: ESP32 thu hồi ngay, xóa/đánh dấu vô hiệu lệnh queued thuộc epoch cũ; kết nối lại sinh client_nonce mới và xác thực lại. Node-RED mất broker/redeploy/restart xóa quyền và pending. Không suy auth từ online/telemetry; mất trạng thái phía server phải có handshake mới.
7. Nếu server restart khi ESP32 chưa hết lease: server vẫn từ chối lệnh; ESP32 về LOCKED chậm nhất khi lease cũ hết và bắt đầu hello mới. Không giả định ESP32 biết tức thời server restart. Không tự retry dày: FAIL/timeout chốt LOCKED đến MQTT reconnect hoặc yêu cầu retry rõ ràng ở lượt thử sau; lease hết bình thường bắt đầu một handshake mới.

Device không đăng ký: server ghi UNKNOWN_DEVICE đã làm sạch, không thể tạo result được thiết bị đó tin cậy nếu không có khóa; thiết bị timeout. Sai khóa: server FAIL nhưng firmware cũng không tin MAC challenge/result ký bằng khóa khác, do đó kết quả cục bộ thường là timeout. Không ép nó hiển thị FAIL chưa được xác thực. Ca kiểm chứng FAIL có thể dùng proof bị sửa với thiết bị vẫn giữ đúng K để kiểm được result FAIL; đây phải được ghi là fault injection, không phải thiết bị hợp lệ.

## 5. Kiểm soát tất cả lệnh

- Node-RED `send()` phải yêu cầu freshness hiện có VÀ phiên auth đúng device/Boot còn lease; kiểm trước khi tạo pending command. Không có đường bypass từ rule, Dashboard hay MQTT out khác.
- Giữ các topic `/cmd/boost`, `/cmd/mode`, `/cmd/simulation`, `/cmd/heat` và trường cũ; bổ sung envelope `auth_v,auth_session,auth_seq,auth_mac`. Auth MAC bằng Kcmd bao phủ topic, toàn bộ trường lệnh và envelope trừ mac. `auth_seq` uint32 tăng trong phiên; dừng/reauth trước wrap. Không cho phép unsigned legacy fallback.
- ESP32 kiểm auth/lease/epoch, MAC, schema, Boot/session và seq trước enqueue; kiểm lại epoch/quyền/lease ngay trước thực thi ở main loop để không lọt lệnh đang chờ khi reconnect/timeout. Đồng bộ trạng thái giữa task mạng và loop; không chỉ dùng boolean thiếu đồng bộ.
- Seq mới được nhận một lần. QoS duplicate đúng seq/id/nội dung đã nhận chỉ được trả ACK duplicate, không thực thi lại/kéo dài BOOST; seq cũ/khác nội dung bị loại. Chặn cả lệnh AUTO/MANUAL/MODEL/HEAT/LOAD, không chỉ BOOST.
- Chưa auth/FAIL/timeout: vẫn đọc DS18B20, phát telemetry và chạy controller/an toàn cục bộ. Thu hồi auth không đổi thuật toán nhiệt/PWM hay tự đặt tải/nguồn; BOOST đã nhận hợp lệ trước đó vẫn hết hạn bình thường. MANUAL là sensor_drive, không phải controller mode.
- ACK/telemetry cũ giữ schema. Vì chưa ký, Node-RED không được coi chúng là bằng chứng auth; chúng vẫn chỉ là phản hồi chức năng như baseline. Bảo vệ toàn bộ phản hồi/cảm biến là phạm vi khác nếu cần, không ngầm tuyên bố đã có.

## 6. File dự kiến và ảnh hưởng

| Phần | Dự kiến sửa sau khi chốt | Tác động/kiểm tra cần thiết |
|---|---|---|
| Server | mới `node-red/auth.cjs`; `node-red/settings.cjs`, `scripts/build-flow.cjs`, `node-red/engine.js` | registry riêng, crypto/clock injectable cho test, auth in/out, gate và signer; không đưa K vào flow/export/context/debug |
| Firmware | `reference/sketch.ino`, module auth mới; generator `scripts/build-firmware.cjs` | thêm handshake, callback/queue guards; soát chuỗi replace generator, giới hạn PubSubClient/JSON/queue cho envelope mới |
| Build/cấp khóa | `scripts/compile-firmware.ps1` hoặc staging riêng | chỉ build sau cấp khóa được chốt; không copy header/key hoặc binary có khóa vào evidence công khai; hash không chứa khóa, quyền tệp riêng |
| Runtime | `runtime/flows.json`, manifest/build pin mới | đồng bộ có chủ đích ở chặng sau; launcher VSCode hiện từ chối flow lệch và kiểm artifact ghim; không lách kiểm tra đó |
| Dashboard | chỉ trạng thái khóa/auth nếu cần | chưa sửa layout; có thể báo blocked trong history đang có trước |
| Launcher/bridge | không dự kiến đổi sensor/helper/thermal | chỉ kiểm soát đường cấp cấu hình bí mật và redaction khi cần; MQTT observer không log key; bridge không được cấp khóa |

Thay firmware cần build/pin mới; 15/15 hiện tại giữ làm baseline cho build cũ, không kế thừa PASS sang build mới. Acceptance4 dịch vụ tách riêng; regression sau này chỉ phần bị ảnh hưởng: Collect mới, command/ACK, BOOST10/expiry, MANUAL→MODEL, Wokwi và shutdown. Keep_alive chưa triển khai trong nhiệm vụ này; ưu tiên reuse telemetry freshness/LWT/reconnect ở chặng4.

## 7. Tiêu chí dự kiến, chưa chạy

| Ca | Kết quả cần chứng minh |
|---|---|
| PASS | challenge/proof/result hợp lệ cùng connection; auth mở và một lệnh MAC hợp lệ thực thi/ACK |
| FAIL | proof sai bị server từ chối, FAIL có MAC được firmware đúng K kiểm; không thực thi điều khiển |
| Timeout | thiếu/không tin challenge/result, khóa thiếu/sai; hết10s vẫn LOCKED; điều khiển không chạy |
| Replay/sai phiên | PASS/proof cũ, retained, nonce/Boot/session sai, hết lease, result sửa bị loại; không gia hạn |
| Bypass/queue | publish unsigned/sửa lệnh khi có/không auth, replay seq, reconnect giữa enqueue/thực thi không chạy lệnh trái phép |
| Phục hồi | reconnect cùng Boot đổi nonce/session, lệnh cũ bị loại, auth mới phục hồi; server restart fail closed |
| Bảo mật vận hành | không có K/Kcmd/header/binary chứa khóa trong source công khai/evidence/log; nonce RNG Wokwi và quản lý artifact được kiểm riêng |

Unit test clock/crypto/fixtures chỉ chứng minh xử lý biệt lập; phải ghi NOT TESTED tích hợp đến khi ESP32/Node-RED thật có timestamp, Boot/session/topic và kết quả. Không publish khóa mẫu lên public broker.

## 8. Nguồn kỹ thuật và bước kế tiếp

- Node.js crypto: https://nodejs.org/api/crypto.html — createHmac/randomBytes/timingSafeEqual; kiểm phiên bản Node thực tế trước dùng.
- ESP32 RNG: https://docs.espressif.com/projects/esp-idf/en/v5.0/esp32/api-reference/system/random.html — esp_fill_random, điều kiện entropy RF; tài liệu phần cứng không tự chứng minh RNG mô phỏng.
- Wokwi VSCode: https://docs.wokwi.com/vscode/getting-started — mô phỏng firmware/ELF; không coi đây là kho khóa bảo mật.

Nhiệm vụ nhỏ kế tiếp duy nhất: chốt ranh giới demo HMAC và quy trình cấp/giữ khóa riêng. Chưa sang chặng2, chưa tạo credential/build hoặc đổi broker.
