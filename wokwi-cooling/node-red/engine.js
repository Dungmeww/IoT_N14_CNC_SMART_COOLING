// Bộ dựng flow nhúng trực tiếp mã này vào Function node của Node-RED.
// Gốc topic MQTT dùng để nhận số đo và gửi lệnh.
const ROOT = 'n14/cnc/476196575269685249'; // Đặt gốc topic MQTT dùng chung cho lệnh và số đo.
// Chỉ xử lý dữ liệu và lệnh của thiết bị này.
const DEVICE = 'n14-cnc-01'; // Chỉ nhận dữ liệu của thiết bị có mã này.
// Dữ liệu quá 5 giây là cũ; chờ ACK tối đa 8 giây.
const STALE_MS = 5000, ACK_MS = 8000; // Giới hạn tuổi telemetry 5 giây và thời gian chờ ACK 8 giây.
const now = Date.now(); // Lấy thời điểm xử lý hiện tại theo mili giây.
// Đọc trạng thái đã lưu giữa các lần Function node chạy.
let s = context.get('cncState'); // Đọc trạng thái điều khiển được lưu giữa các lần chạy Function node.
if (!s) s = { broker: false, status: null, sample: null, lastRx: null, // Khởi tạo trạng thái broker, thiết bị và số đo khi chưa có dữ liệu lưu.
    lastValid: null, trusted: false, boot: null, seq: -1, oldBoots: [], // Khởi tạo thời điểm mẫu hợp lệ, độ tin cậy, Boot và lịch sử phiên cũ.
    latch: flow.get('cncAlarmLatch') === true, pending: {}, commands: [], history: [], connection: '' }; // Khôi phục chốt cảnh báo và tạo danh sách lệnh, lịch sử, trạng thái kết nối.
const outgoing = [], records = []; // Tạo hai danh sách đầu ra cho lệnh MQTT và bản ghi lịch sử.
// Lưu sự kiện để hiển thị lịch sử và ghi log.
function ghiSuKien(kind, detail, extra = {}) { // Ghi một sự kiện vào lịch sử và danh sách log xuất ra.
    const item = { time: new Date(now).toISOString(), kind, detail, ...extra }; // Tạo bản ghi có thời gian ISO, loại sự kiện, nội dung và dữ liệu bổ sung.
    s.history.unshift(item); s.history = s.history.slice(0, 150); // Thêm sự kiện mới lên đầu và chỉ giữ 150 sự kiện gần nhất.
    records.push({ payload: JSON.stringify(item) }); // Đóng gói sự kiện thành chuỗi JSON cho đầu ra ghi log.
} // Kết thúc khối xử lý hoặc lời gọi hàm.
// Chỉ coi thiết bị online khi broker kết nối và số đo hợp lệ còn mới.
function duLieuConMoi() { return s.broker && s.status !== false && s.trusted && s.lastValid !== null && now - s.lastValid < STALE_MS; } // Chỉ xác nhận dữ liệu mới khi broker kết nối, thiết bị không offline và mẫu tin cậy chưa quá 5 giây.
// Đổi thao tác trên Monitor thành lệnh MQTT.
function guiLenh(action, source) { // Chuyển thao tác điều khiển thành lệnh MQTT có mã nhận diện riêng.
    if (!duLieuConMoi()) { ghiSuKien('blocked', 'Không gửi lệnh: chưa có telemetry mới hoặc broker mất kết nối', { action, source }); return; } // Chặn gửi lệnh khi chưa có telemetry mới hoặc broker mất kết nối.
    // Tạo mã riêng cho mỗi lệnh để ghép ACK và tránh nhầm lệnh.
    const id = crypto.randomUUID(); // Tạo UUID riêng để ghép ACK và telemetry với đúng lệnh.
    let payload, suffix; // Khai báo nội dung lệnh và nhánh topic sẽ gửi.
    if (action === 'BOOST' || action === 'BOOST60') { payload = { id, device_id: DEVICE, command: 'BOOST', duration: action === 'BOOST60' ? 60 : 10 }; suffix = 'boost'; } // Tạo BOOST 10 hoặc 60 giây trên nhánh topic boost.
    else if (action === 'AUTO') { payload = { id, device_id: DEVICE, mode: 'AUTO' }; suffix = 'mode'; } // Tạo lệnh chuyển về AUTO trên nhánh topic mode.
    // Tăng nguồn nhiệt thêm 25 W, tối đa 500 W.
    else if (action === 'HEAT') { // Xử lý yêu cầu tăng công suất nguồn nhiệt.
        payload = { id, device_id: DEVICE, heat_watts: Math.min(500, (s.sample.heat_watts || 0) + 25) }; suffix = 'heat'; // Tăng thêm 25 W, giới hạn 500 W và gửi trên nhánh heat.
    } else if (action.startsWith('SOURCE:') && ['SENSOR', 'THERMAL_SIM', 'MODEL', 'MANUAL'].includes(action.slice(7))) { // Chỉ nhận các lựa chọn nguồn cảm biến nằm trong danh sách hỗ trợ.
        payload = { id, device_id: DEVICE, control_source: action.slice(7) }; suffix = 'simulation'; // Ghi lựa chọn nguồn vào lệnh gửi trên nhánh simulation.
    } else if (action.startsWith('LOAD:') && ['IDLE', 'NORMAL_LOAD', 'HEAVY_LOAD'].includes(action.slice(5))) { // Chỉ nhận mức tải nghỉ, thường hoặc nặng được hỗ trợ.
        payload = { id, device_id: DEVICE, cnc_load: action.slice(5) }; suffix = 'simulation'; // Ghi mức tải CNC vào lệnh trên nhánh simulation.
    } else { ghiSuKien('invalid_command', 'Lệnh điều khiển không hợp lệ', { action, source }); return; } // Ghi lỗi và dừng xử lý nếu thao tác không được hỗ trợ.
    // Gắn Boot hiện tại để lệnh không nhắm nhầm phiên.
    payload.boot_id=s.boot; // Ràng buộc lệnh với đúng phiên khởi động ESP32 hiện tại.
    const topic = ROOT + '/cmd/' + suffix; // Ghép gốc topic với nhánh lệnh đã chọn.
    // Lưu trạng thái chờ ACK và chờ telemetry xác nhận thực thi.
    const c = { id, action, source, status: 'WAITING', sentAt: now, deadline: now + ACK_MS, boot: s.boot, seq:s.seq, expected:payload, execution:'WAITING_TELEMETRY' }; // Lưu nội dung mong đợi, Boot, thứ tự mẫu và hạn chờ ACK/telemetry.
    if(source==='telegram')c.telegramRequestId=msg.telegramRequestId; // Gắn mã yêu cầu Telegram để trả lời đúng lệnh từ điện thoại.
    s.pending[id] = c; s.commands.unshift(c); // Thêm lệnh vào tập đang chờ và đầu danh sách lịch sử lệnh.
    // Giữ mọi lệnh chờ đến khi hết hạn và 100 lệnh đã hoàn tất gần nhất.
    s.commands = s.commands.filter((v, i) => i < 100 || v.status === 'WAITING'); // Giữ 100 lệnh gần nhất cùng tất cả lệnh vẫn đang chờ ACK.
    ghiSuKien('command', 'Đang chờ ACK', { id, action, source, topic, payload, retain: false }); // Ghi sự kiện phát lệnh cùng topic, nội dung và dấu không retained.
    // Gửi lệnh QoS 1, không retained để tránh thực thi lại lệnh cũ khi kết nối.
    outgoing.push({ topic, payload: JSON.stringify(payload), qos: '1', retain: false }); // Đưa lệnh vào đầu ra MQTT với QoS 1 và không lưu retained.
} // Kết thúc khối xử lý hoặc lời gọi hàm.
// Đọc JSON và kiểm đúng thiết bị trước khi dùng dữ liệu.
function giaiMa(payload) { // Đọc JSON, giới hạn kích thước và kiểm tra mã thiết bị.
    if (Buffer.isBuffer(payload)) payload = payload.toString('utf8'); // Chuyển bộ đệm byte sang chuỗi UTF-8 trước khi giải mã.
    if (typeof payload === 'string') { // Giải mã khi payload nhận vào là chuỗi.
        if (payload.length > 8192) throw Error('Payload quá lớn'); // Từ chối chuỗi JSON dài quá 8.192 ký tự.
        payload = JSON.parse(payload); // Chuyển chuỗi JSON thành đối tượng JavaScript.
    } // Kết thúc khối xử lý hoặc lời gọi hàm.
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw Error('Cần JSON object'); // Yêu cầu payload là đối tượng, không nhận null hoặc mảng.
    if (payload.device_id !== DEVICE) throw Error('Sai device_id'); // Từ chối dữ liệu có device_id khác thiết bị đang quản lý.
    return payload; // Trả về payload đã giải mã và kiểm tra mã thiết bị.
} // Kết thúc khối xử lý hoặc lời gọi hàm.
function laSoTrongKhoang(v, lo, hi) { return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi; } // Kiểm tra giá trị là số hữu hạn nằm trong khoảng cho phép, kể cả hai đầu.
// Xét hết hạn trước ACK để phản hồi sau hạn luôn được ghi là đến muộn.
// Đánh dấu hết hạn trước khi xét ACK; không tự gửi lại lệnh.
for (const c of Object.values(s.pending)) { // Duyệt các lệnh đang chờ để xử lý hết hạn trước khi nhận ACK.
    if (now >= c.deadline) { c.status = 'TIMEOUT'; delete s.pending[c.id]; ghiSuKien('timeout', 'Hết thời gian chờ ACK; không tự gửi lại', { id: c.id, action: c.action }); } // Đánh dấu TIMEOUT, bỏ lệnh khỏi tập chờ và ghi log; không tự gửi lại.
} // Kết thúc khối xử lý hoặc lời gọi hàm.
for(const c of s.commands){if(c.execution==='WAITING_TELEMETRY'&&now>=c.deadline)c.execution='UNCONFIRMED';} // Đánh dấu chưa xác nhận khi telemetry không chứng minh thực thi trước hạn.
// Theo dõi kết nối broker; khi đổi kết nối phải chờ số đo mới.
if (msg.kind === 'broker') { // Xử lý thông báo thay đổi trạng thái kết nối broker.
    const connected = msg.status && msg.status.fill === 'green'; // Đọc dấu xanh của MQTT node để xác định kết nối broker.
    if (s.broker !== connected) { // Chỉ cập nhật khi tình trạng kết nối broker thay đổi.
        s.broker = connected; s.trusted = false; s.status = null; // Lưu trạng thái broker và yêu cầu số đo mới để thiết lập lại độ tin cậy.
        ghiSuKien('broker', connected ? 'MQTT đã kết nối; chờ telemetry mới' : 'MQTT mất kết nối'); // Ghi sự kiện kết nối hoặc mất kết nối MQTT.
    } // Kết thúc khối xử lý hoặc lời gọi hàm.
} else if (msg.kind === 'telegram') { // Xử lý yêu cầu điều khiển từ nhánh Telegram.
    if(['BOOST','BOOST60','AUTO'].includes(msg.payload) && typeof msg.telegramRequestId==='string')guiLenh(msg.payload,'telegram'); // Chỉ gửi BOOST, BOOST60 hoặc AUTO khi có mã yêu cầu Telegram dạng chuỗi.
} else if (msg.kind === 'manual') { // Xử lý thao tác điều khiển từ Monitor.
    if (['BOOST', 'BOOST60', 'AUTO', 'HEAT', 'SOURCE:SENSOR', 'SOURCE:THERMAL_SIM', 'SOURCE:MODEL', 'SOURCE:MANUAL', 'LOAD:IDLE', 'LOAD:NORMAL_LOAD', 'LOAD:HEAVY_LOAD'].includes(msg.payload)) guiLenh(msg.payload, 'dashboard'); // Kiểm danh sách thao tác Monitor cho phép trước khi tạo lệnh.
    else ghiSuKien('invalid_command', 'Lệnh điều khiển không hợp lệ'); // Ghi sự kiện nếu thao tác trên giao diện không hợp lệ.
} else if (msg.topic === ROOT + '/telemetry') { // Xử lý số đo nhận trên topic telemetry.
    // Ghi thời điểm telemetry đến; chỉ mẫu hợp lệ mới làm mới trạng thái tin cậy.
    s.lastRx = now; // Ghi thời điểm nhận bản tin, dù nội dung có thể bị từ chối ở bước sau.
    try { // Thực hiện xử lý có bắt lỗi để giữ node hoạt động.
        // Không dùng telemetry lưu sẵn để chứng minh thiết bị đang chạy.
        if (msg.retain === true) throw Error('Bỏ telemetry retained: không chứng minh thiết bị đang hoạt động'); // Từ chối telemetry retained vì nó có thể thuộc lần chạy cũ.
        const d = giaiMa(msg.payload); // Giải mã số đo và kiểm đúng thiết bị; bộ dựng flow chèn thêm kiểm tra Wokwi tại đây.
        if (d.schema !== 1 || typeof d.boot_id !== 'string' || !d.boot_id || d.boot_id.length > 64 || // Kiểm phiên bản dữ liệu và mã Boot không rỗng, tối đa 64 ký tự.
            !Number.isSafeInteger(d.seq) || d.seq < 0 || !laSoTrongKhoang(d.uptime_ms, 0, 4294967295) || // Kiểm số thứ tự nguyên an toàn và thời gian chạy trong dải uint32.
            typeof d.sensor_ok !== 'boolean' || !laSoTrongKhoang(d.pwm, 0, 100) || !Number.isInteger(d.pwm_raw) || !laSoTrongKhoang(d.pwm_raw, 0, 255) || // Kiểm cờ cảm biến, PWM phần trăm và PWM nguyên từ 0 đến 255.
            !['AUTO', 'BOOST'].includes(d.mode) || !['AUTO', 'BOOST', 'OVERHEAT', 'SENSOR_FAULT'].includes(d.state)) throw Error('Schema telemetry không hợp lệ'); // Chỉ nhận chế độ và trạng thái điều khiển nằm trong danh sách hỗ trợ.
        if (d.sensor_ok && (!laSoTrongKhoang(d.temperature, -55, 125) || !laSoTrongKhoang(d.filtered, -55, 125))) throw Error('Nhiệt độ không hợp lệ'); // Khi cảm biến tốt, yêu cầu nhiệt gốc và nhiệt lọc đều nằm trong -55 đến 125°C.
        if (!d.sensor_ok && (d.temperature !== null || d.filtered !== null)) throw Error('sensor_ok=false cần nhiệt độ null'); // Khi cảm biến lỗi, yêu cầu cả hai trường nhiệt độ là null.
        // Loại mẫu trùng hoặc seq cũ trong cùng Boot.
        if (d.boot_id === s.boot && d.seq <= s.seq) throw Error('Bản tin trùng hoặc seq cũ'); // Bỏ mẫu trùng hoặc lùi số thứ tự trong cùng Boot.
        // Không nhận lại dữ liệu của phiên đã kết thúc.
        if (s.oldBoots.includes(d.boot_id)) throw Error('Bản tin từ boot cũ'); // Bỏ dữ liệu thuộc một phiên ESP32 đã kết thúc.
        if (s.boot !== d.boot_id) { // Xử lý khi nhận mã Boot mới.
            if (s.boot) s.oldBoots = [...s.oldBoots, s.boot].slice(-32); // Giữ tối đa 32 Boot cũ để ngăn dữ liệu cũ quay lại.
            s.boot = d.boot_id; s.seq = -1; // Đặt Boot mới và khởi tạo lại số thứ tự mẫu.
            ghiSuKien('device_boot', 'Nhận phiên khởi động thiết bị', { boot_id: d.boot_id }); // Ghi nhận ESP32 bắt đầu một phiên khởi động mới.
        } // Kết thúc khối xử lý hoặc lời gọi hàm.
        const previous = s.sample; // Giữ số đo trước đó để phát hiện thay đổi cảm biến.
        s.seq = d.seq; s.sample = d; s.lastValid = now; s.trusted = true; s.status = true; // Lưu mẫu mới và xác nhận dữ liệu đang hợp lệ, tin cậy, online.
        for(const c of s.commands){ // Đối chiếu mẫu mới với các lệnh đang chờ xác nhận thực thi.
            if(c.execution!=='WAITING_TELEMETRY'||c.boot!==d.boot_id||d.seq<=c.seq||d.last_command_id!==c.id)continue; // Chỉ xét telemetry mới hơn lệnh, cùng Boot và có đúng mã lệnh đã thực thi.
            const e=c.expected; // Lấy nội dung trạng thái mong đợi của lệnh.
            // Đối chiếu telemetry mới với nội dung lệnh, cùng Boot và mã lệnh.
            const matches=e.command==='BOOST' ? d.mode==='BOOST'&&d.pwm_raw===255&&d.boost_remaining_ms>0&&d.boost_remaining_ms<=e.duration*1000 : // Xác nhận BOOST khi quạt 255, đúng chế độ và thời gian còn lại khớp thời lượng.
                e.mode==='AUTO' ? d.mode==='AUTO' : // Xác nhận AUTO khi telemetry báo đã trở về chế độ tự động.
                e.heat_watts!==undefined ? d.heat_watts===e.heat_watts : // Xác nhận lệnh nhiệt bằng công suất nguồn nhiệt phản hồi.
                e.cnc_load ? d.cnc_load===e.cnc_load : // Xác nhận chọn tải bằng mức tải CNC phản hồi.
                e.control_source ? d.sensor_drive===(['MODEL','THERMAL_SIM'].includes(e.control_source)?'MODEL':'MANUAL') : false; // Xác nhận chọn nguồn bằng cách cập nhật MODEL hoặc MANUAL thực tế.
            if(matches){c.execution='CONFIRMED';c.executedAt=now;ghiSuKien('executed','Telemetry confirmed command',{id:c.id,seq:d.seq});} // Đánh dấu CONFIRMED, lưu thời điểm thực thi và ghi sự kiện xác nhận.
        } // Kết thúc khối xử lý hoặc lời gọi hàm.

        if (!previous || previous.sensor_ok !== d.sensor_ok) ghiSuKien('sensor', d.sensor_ok ? 'Cảm biến hợp lệ' : 'Lỗi cảm biến; không dùng nhiệt độ cho rule'); // Ghi sự kiện khi cảm biến đổi giữa hợp lệ và lỗi.
        if (d.sensor_ok && d.temperature <= 57 && s.latch) { // Cho phép cảnh báo lại khi cảm biến tốt và nhiệt xuống không quá 57°C.
            s.latch = false; flow.set('cncAlarmLatch', false); ghiSuKien('rearm', 'Nhiệt <=57°C: cho phép cảnh báo lại'); // Gỡ chốt cảnh báo ở bộ nhớ node và flow, đồng thời ghi log hồi phục.
        } // Kết thúc khối xử lý hoặc lời gọi hàm.
        // Chốt cảnh báo; flow Wokwi thay lệnh tự động này bằng ghi lịch sử bảo vệ.
        if (d.sensor_ok && d.temperature >= 60 && !s.latch && duLieuConMoi()) { // Chốt một đợt cảnh báo mới khi nhiệt từ 60°C, dữ liệu còn mới và chưa chốt.
            s.latch = true; flow.set('cncAlarmLatch', true); // Bật chốt cảnh báo trong node và bộ nhớ flow.
            ghiSuKien('alarm', 'Nhiệt >=60°C: chốt cảnh báo, yêu cầu BOOST 10 giây', { temperature: d.temperature }); // Ghi cảnh báo quá nhiệt; flow Wokwi sẽ để ESP32 tự bảo vệ tại bước kế tiếp.
            guiLenh('BOOST', 'rule>=60'); // Vị trí ghép của flow: bản Wokwi thay phát lệnh tự động bằng ghi lịch sử bảo vệ.
        } // Kết thúc khối xử lý hoặc lời gọi hàm.
    } catch (err) { // Bắt lỗi định dạng, dữ liệu cũ hoặc điều kiện telemetry không hợp lệ.
        // Khung lỗi hoặc phát lại không làm mới mốc nhận dữ liệu hợp lệ.
        s.trusted = false; ghiSuKien('invalid_telemetry', err.message); // Đánh dấu dữ liệu không còn tin cậy và ghi lý do từ chối.
    } // Kết thúc khối xử lý hoặc lời gọi hàm.
} else if (msg.topic === ROOT + '/status') { // Xử lý trạng thái online/offline từ topic status.
    try { // Thực hiện xử lý có bắt lỗi để giữ node hoạt động.
        const d = giaiMa(msg.payload); // Giải mã bản tin trạng thái và kiểm mã thiết bị.
        // Status chỉ báo online/offline; online vẫn cần telemetry mới.
        if (typeof d.online !== 'boolean') throw Error('online cần boolean'); // Yêu cầu cờ online phải có kiểu boolean.
        s.status = d.online; // Lưu trạng thái online/offline do thiết bị công bố.
        if (!d.online) s.trusted = false; // Bỏ độ tin cậy của mẫu hiện tại khi thiết bị báo offline.
        ghiSuKien('status', d.online ? 'Status online (vẫn cần telemetry mới)' : 'Thiết bị báo offline', { retained: msg.retain === true }); // Ghi trạng thái và dấu retained; online vẫn cần telemetry mới.
    } catch (err) { ghiSuKien('invalid_status', err.message); } // Ghi lý do nếu bản tin trạng thái không hợp lệ.
} else if (msg.topic === ROOT + '/ack') { // Xử lý ACK xác nhận lệnh từ ESP32.
    try { // Thực hiện xử lý có bắt lỗi để giữ node hoạt động.
        if (msg.retain === true) throw Error('Bỏ ACK retained'); // Từ chối ACK retained để không nhận nhầm phản hồi cũ.
        const d = giaiMa(msg.payload); // Giải mã ACK và kiểm đúng thiết bị.
        if (typeof d.id !== 'string' || !d.id || d.id.length > 64 || typeof d.accepted !== 'boolean' || typeof d.duplicate !== 'boolean') throw Error('Schema ACK không hợp lệ'); // Kiểm mã lệnh tối đa 64 ký tự và hai cờ accepted, duplicate kiểu boolean.
        // Ghép ACK bằng mã lệnh rồi kiểm Boot và thời hạn.
        const c = s.commands.find(v => v.id === d.id); // Tìm lệnh đã gửi có cùng mã nhận diện với ACK.
        if (!c) ghiSuKien('unmatched_ack', 'ACK không thuộc lệnh đã gửi', { ack: d }); // Ghi ACK không khớp bất kỳ lệnh đã gửi nào.
        else if (d.boot_id !== c.boot) ghiSuKien('invalid_ack', 'ACK sai boot_id', { id: d.id, ack: d }); // Từ chối ghép ACK nếu Boot khác phiên của lệnh.
        else if (c.status === 'TIMEOUT') { c.lateAck = d; ghiSuKien('late_ack', 'ACK đến sau timeout', { id: d.id, ack: d }); } // Ghi riêng ACK đến muộn mà không đổi kết quả TIMEOUT.
        else { // Cập nhật ACK còn trong hạn và đúng phiên ESP32.
            c.status = d.duplicate ? 'DUPLICATE' : d.accepted ? 'ACCEPTED' : 'REJECTED'; c.ack = d; c.ackAt = now; // Phân loại lặp/chấp nhận/từ chối rồi lưu ACK cùng thời điểm nhận.
            delete s.pending[d.id]; ghiSuKien('ack', c.status, { id: d.id, ack: d }); // Bỏ lệnh khỏi tập chờ và ghi kết quả ACK vào lịch sử.
        } // Kết thúc khối xử lý hoặc lời gọi hàm.
    } catch (err) { ghiSuKien('invalid_ack', err.message); } // Ghi lỗi nếu ACK không hợp lệ.
} else if (msg.kind === 'error') ghiSuKien('runtime_error', msg.error?.message || String(msg.payload || 'Lỗi Node-RED')); // Ghi lỗi thực thi được Node-RED chuyển tới engine.

// Tổng hợp trạng thái hiện tại để giao diện hiển thị.
const online = duLieuConMoi(); // Tính trạng thái online từ độ mới và độ tin cậy của dữ liệu.
const connection = !s.broker ? 'BROKER_OFFLINE' : online ? 'ONLINE' : s.status === false ? 'DEVICE_OFFLINE' : s.lastValid === null ? 'WAITING_DATA' : !s.trusted && now - s.lastValid < STALE_MS ? 'INVALID_DATA' : 'STALE'; // Phân loại mất broker, online, mất thiết bị, chờ dữ liệu, dữ liệu lỗi hoặc quá hạn.
if (connection !== s.connection) { ghiSuKien('connection', connection); s.connection = connection; } // Chỉ ghi sự kiện kết nối khi kết quả phân loại thay đổi.
// Tạo dữ liệu cho CNC Monitor; ẩn số đo hiện tại khi không còn mới.
const view = { boot_id:s.boot, sensor_drive:online?s.sample.sensor_drive:'UNKNOWN', firmware_revision:online?s.sample.firmware_revision:null, device_id: DEVICE, online, broker: s.broker, connection, stale_ms: STALE_MS, // Tạo dữ liệu giao diện với Boot, nguồn cảm biến, thiết bị và tình trạng kết nối.
    temperature: online && s.sample.sensor_ok ? s.sample.temperature : null, // Chỉ hiển thị nhiệt gốc khi online và cảm biến hợp lệ.
    filtered: online && s.sample.sensor_ok ? s.sample.filtered : null, // Chỉ hiển thị nhiệt đã lọc khi online và cảm biến hợp lệ.
    control_source: online ? (s.sample.control_source || 'SENSOR') : '—', // Hiển thị nguồn điều khiển; mặc định SENSOR nếu trường cũ chưa có.
    temperature_source: online ? (s.sample.temperature_source || 'DS18B20_WOKWI') : '—', // Hiển thị nhãn nguồn nhiệt điều khiển DS18B20.
    ds18b20_temperature: online && (s.sample.ds18b20_ok ?? s.sample.sensor_ok) ? (s.sample.ds18b20_temperature ?? s.sample.temperature) : null, // Hiển thị nhiệt DS18B20 hợp lệ, hỗ trợ trường dữ liệu của bản trước.
    ds18b20_ok: online && (s.sample.ds18b20_ok ?? s.sample.sensor_ok), // Xuất cờ hợp lệ của DS18B20 khi thiết bị online.
    chip_temperature: online && laSoTrongKhoang(s.sample.chip_temperature, -273.15, 2000) ? s.sample.chip_temperature : null, // Chỉ hiển thị nhiệt mô hình khi là số hữu hạn trong dải cho phép.
    cnc_load: online ? (s.sample.cnc_load || '—') : '—', // Hiển thị mức tải CNC hiện tại khi online.
    heat_watts: online && laSoTrongKhoang(s.sample.heat_watts, 0, 500) ? s.sample.heat_watts : null, // Chỉ hiển thị công suất nhiệt hợp lệ trong khoảng 0 đến 500 W.
    ambient_temperature: online && laSoTrongKhoang(s.sample.ambient_temperature, -55, 125) ? s.sample.ambient_temperature : null, // Chỉ hiển thị nhiệt môi trường hợp lệ trong -55 đến 125°C.
    pwm: online ? s.sample.pwm : null, pwm_raw: online ? s.sample.pwm_raw : null, // Xuất PWM phần trăm và PWM thô khi thiết bị online.
    mode: online ? s.sample.mode : '—', state: online ? s.sample.state : '—', // Xuất chế độ và trạng thái hiện tại; dùng dấu trống khi offline.
    sensor: online ? ((s.sample.ds18b20_ok ?? s.sample.sensor_ok) ? 'OK' : 'FAULT') : 'UNKNOWN', // Chuyển cờ DS18B20 thành nhãn OK, FAULT hoặc UNKNOWN.
    control_sensor: online ? (s.sample.sensor_ok ? 'OK' : 'FAULT') : 'UNKNOWN', // Chuyển cờ cảm biến điều khiển thành nhãn tình trạng.
    last_received: s.lastRx === null ? null : new Date(s.lastRx).toISOString(), // Định dạng thời điểm nhận bản tin gần nhất theo ISO.
    last_valid: s.lastValid === null ? null : new Date(s.lastValid).toISOString(), // Định dạng thời điểm nhận mẫu hợp lệ gần nhất theo ISO.
    age_ms: s.lastValid === null ? null : now - s.lastValid, // Tính tuổi mẫu hợp lệ hiện tại bằng mili giây.
    alarm_latched: s.latch, commands: s.commands.slice(0, 25), history: s.history }; // Xuất chốt cảnh báo, 25 lệnh gần nhất và lịch sử sự kiện.
// Lưu trạng thái cho lượt xử lý tiếp theo.
context.set('cncState', s); // Lưu trạng thái để lần xử lý tiếp theo tiếp tục theo dõi lệnh và mẫu.
// Ba đầu ra: giao diện, lệnh MQTT, và bản ghi lịch sử.
return [{ payload: view }, outgoing.length ? outgoing : null, records.length ? records : null]; // Trả ba đầu ra: giao diện, danh sách lệnh MQTT và bản ghi log.
