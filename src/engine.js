// Embedded verbatim in a Node-RED Function node by scripts/build.js.
const ROOT = 'n14/cnc/476196575269685249'; // Khai báo ROOT để lưu chuỗi "n14/cnc/476196575269685249".
const DEVICE = 'n14-cnc-01'; // Khai báo DEVICE để lưu chuỗi "n14-cnc-01".
const STALE_MS = 5000, ACK_MS = 8000; // Khai báo ngưỡng tuổi dữ liệu để lưu 5000; Khai báo ACK_MS để lưu 8000.
const now = Date.now(); // Khai báo thời điểm hiện tại để lưu kết quả Date.now.
let s = context.get('cncState'); // Khai báo s để lưu kết quả context.get.
if (!s) s = { broker: false, status: null, sample: null, lastRx: null, // Chỉ xử lý nhánh này khi không có hoặc không đúng s.
    lastValid: null, trusted: false, boot: null, seq: -1, oldBoots: [], // Đặt trường mốc nhận mẫu hợp lệ của đối tượng dữ liệu hoặc cấu hình.
    latch: flow.get('cncAlarmLatch') === true, pending: {}, commands: [], history: [], connection: '' }; // Đặt trường latch của đối tượng dữ liệu hoặc cấu hình.
const outgoing = [], records = []; // Khai báo outgoing để lưu danh sách 0 mục; Khai báo records để lưu danh sách 0 mục.
function record(kind, detail, extra = {}) { // Hàm record: xử lý record trong mô-đun hiện tại.
    const item = { time: new Date(now).toISOString(), kind, detail, ...extra }; // Khai báo item để lưu đối tượng dữ liệu.
    s.history.unshift(item); s.history = s.history.slice(0, 150); // Lưu mục mới vào lịch sử sự kiện.
    records.push({ payload: JSON.stringify(item) }); // Lưu mục mới vào records.
} // Kết thúc hàm record.
function fresh() { return s.broker && s.status !== false && s.trusted && s.lastValid !== null && now - s.lastValid < STALE_MS; } // Hàm fresh: chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
function send(action, source) { // Hàm send: gửi dữ liệu qua kênh đã chọn.
    if (!fresh()) { record('blocked', 'Không gửi lệnh: chưa có telemetry mới hoặc broker mất kết nối', { action, source }); return; } // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
    const id = crypto.randomUUID(); // Khai báo mã nhận diện để lưu kết quả crypto.randomUUID.
    let payload, suffix; // Khai báo nội dung bản tin cho bước xử lý sau; Khai báo suffix cho bước xử lý sau.
    if (action === 'BOOST') { payload = { id, device_id: DEVICE, command: 'BOOST', duration: 10 }; suffix = 'boost'; } // Chỉ xử lý nhánh này khi action bằng chuỗi "BOOST".
    else if (action === 'AUTO') { payload = { id, device_id: DEVICE, mode: 'AUTO' }; suffix = 'mode'; } // Chỉ xử lý nhánh này khi action bằng chuỗi "AUTO".
    else if (action === 'HEAT') { // Chỉ xử lý nhánh này khi action bằng chuỗi "HEAT".
        payload = { id, device_id: DEVICE, heat_watts: Math.min(500, (s.sample.heat_watts || 0) + 25) }; suffix = 'heat'; // Cập nhật nội dung bản tin bằng đối tượng dữ liệu.
    } else if (action.startsWith('SOURCE:') && ['SENSOR', 'THERMAL_SIM'].includes(action.slice(7))) { // Chỉ xử lý nhánh này khi kết quả action.startsWith và danh sách có kết quả action.slice.
        payload = { id, device_id: DEVICE, control_source: action.slice(7) }; suffix = 'simulation'; // Cập nhật nội dung bản tin bằng đối tượng dữ liệu.
    } else if (action.startsWith('LOAD:') && ['IDLE', 'NORMAL_LOAD', 'HEAVY_LOAD'].includes(action.slice(5))) { // Chỉ xử lý nhánh này khi kết quả action.startsWith và danh sách có kết quả action.slice.
        payload = { id, device_id: DEVICE, cnc_load: action.slice(5) }; suffix = 'simulation'; // Cập nhật nội dung bản tin bằng đối tượng dữ liệu.
    } else { record('invalid_command', 'Lệnh điều khiển không hợp lệ', { action, source }); return; } // Gọi record để tiếp tục bước xử lý.
    const topic = ROOT + '/cmd/' + suffix; // Khai báo topic MQTT để lưu ROOT cộng chuỗi "/cmd/" cộng suffix.
    const c = { id, action, source, status: 'WAITING', sentAt: now, deadline: now + ACK_MS, boot: s.boot }; // Khai báo c để lưu đối tượng dữ liệu.
    s.pending[id] = c; s.commands.unshift(c); // Cập nhật [id] bằng c.
    // Keep pending entries until timeout, and the latest 100 completed commands.
    s.commands = s.commands.filter((v, i) => i < 100 || v.status === 'WAITING'); // Cập nhật danh sách lệnh bằng kết quả s.commands.filter.
    record('command', 'Đang chờ ACK', { id, action, source, topic, payload, retain: false }); // Gọi record để tiếp tục bước xử lý.
    outgoing.push({ topic, payload: JSON.stringify(payload), qos: '1', retain: false }); // Lưu mục mới vào outgoing.
} // Kết thúc hàm send.
function decode(payload) { // Hàm decode: xử lý decode trong mô-đun hiện tại.
    if (Buffer.isBuffer(payload)) payload = payload.toString('utf8'); // Chỉ xử lý nhánh này khi kết quả Buffer.isBuffer.
    if (typeof payload === 'string') { // Chỉ xử lý nhánh này khi kiểu dữ liệu của nội dung bản tin bằng chuỗi "string".
        if (payload.length > 8192) throw Error('Payload quá lớn'); // Chỉ xử lý nhánh này khi độ dài dữ liệu lớn hơn 8192.
        payload = JSON.parse(payload); // Cập nhật nội dung bản tin bằng kết quả JSON.parse.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw Error('Cần JSON object'); // Chỉ xử lý nhánh này khi không có hoặc không đúng nội dung bản tin hoặc kiểu dữ liệu của nội dung bản tin khác chuỗi "object" hoặc nội dung bản tin là mảng.
    if (payload.device_id !== DEVICE) throw Error('Sai device_id'); // Chỉ xử lý nhánh này khi mã thiết bị khác DEVICE.
    return payload; // Trả về nội dung bản tin cho nơi gọi.
} // Kết thúc hàm decode.
function number(v, lo, hi) { return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi; } // Hàm number: xử lý number trong mô-đun hiện tại.
// Timeout is evaluated before ACK, so an ACK arriving after deadline remains late.
for (const c of Object.values(s.pending)) { // Duyệt từng mục trong kết quả Object.values để xử lý độc lập.
    if (now >= c.deadline) { c.status = 'TIMEOUT'; delete s.pending[c.id]; record('timeout', 'Hết thời gian chờ ACK; không tự gửi lại', { id: c.id, action: c.action }); } // Chỉ xử lý nhánh này khi thời điểm hiện tại ít nhất bằng hạn chờ.
} // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
if (msg.kind === 'broker') { // Chỉ xử lý nhánh này khi kind bằng chuỗi "broker".
    const connected = msg.status && msg.status.fill === 'green'; // Khai báo cờ đã kết nối để lưu kết quả trạng thái và fill bằng chuỗi "green".
    if (s.broker !== connected) { // Chỉ xử lý nhánh này khi broker MQTT khác cờ đã kết nối.
        s.broker = connected; s.trusted = false; s.status = null; // Cập nhật broker MQTT bằng cờ đã kết nối.
        record('broker', connected ? 'MQTT đã kết nối; chờ telemetry mới' : 'MQTT mất kết nối'); // Gọi record để tiếp tục bước xử lý.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} else if (msg.kind === 'manual') { // Chỉ xử lý nhánh này khi kind bằng chuỗi "manual".
    if (['BOOST', 'AUTO', 'HEAT', 'SOURCE:SENSOR', 'SOURCE:THERMAL_SIM', 'LOAD:IDLE', 'LOAD:NORMAL_LOAD', 'LOAD:HEAVY_LOAD'].includes(msg.payload)) send(msg.payload, 'dashboard'); // Chỉ xử lý nhánh này khi danh sách có nội dung bản tin.
    else record('invalid_command', 'Lệnh điều khiển không hợp lệ'); // Gọi record để tiếp tục bước xử lý.
} else if (msg.topic === ROOT + '/telemetry') { // Chỉ xử lý nhánh này khi topic MQTT bằng ROOT cộng chuỗi "/telemetry".
    s.lastRx = now; // Cập nhật lastRx bằng thời điểm hiện tại.
    try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
        if (msg.retain === true) throw Error('Bỏ telemetry retained: không chứng minh thiết bị đang hoạt động'); // Chỉ xử lý nhánh này khi cờ lưu bản tin retained bằng đúng.
        const d = decode(msg.payload); // Khai báo d để lưu kết quả decode.
        if (d.schema !== 1 || typeof d.boot_id !== 'string' || !d.boot_id || d.boot_id.length > 64 || // Kiểm nhóm điều kiện về phiên bản định dạng, mã Boot, độ dài dữ liệu, isSafeInteger, số thứ tự mẫu; chỉ chạy nhánh khi biểu thức đúng.
            !Number.isSafeInteger(d.seq) || d.seq < 0 || !number(d.uptime_ms, 0, 4294967295) || // Kiểm tra không có hoặc không đúng điều kiện kiểu số của số thứ tự mẫu.
            typeof d.sensor_ok !== 'boolean' || !number(d.pwm, 0, 100) || !Number.isInteger(d.pwm_raw) || !number(d.pwm_raw, 0, 255) || // Tiếp tục đối chiếu kiểu dữ liệu của cờ cảm biến hợp lệ khác chuỗi "boolean".
            !['AUTO', 'BOOST'].includes(d.mode) || !['AUTO', 'BOOST', 'OVERHEAT', 'SENSOR_FAULT'].includes(d.state)) throw Error('Schema telemetry không hợp lệ'); // Kiểm tra không có hoặc không đúng danh sách có mode.
        if (d.sensor_ok && (!number(d.temperature, -55, 125) || !number(d.filtered, -55, 125))) throw Error('Nhiệt độ không hợp lệ'); // Chỉ xử lý nhánh này khi cờ cảm biến hợp lệ và không có hoặc không đúng kết quả number hoặc không có hoặc không đúng kết quả number.
        if (!d.sensor_ok && (d.temperature !== null || d.filtered !== null)) throw Error('sensor_ok=false cần nhiệt độ null'); // Chỉ xử lý nhánh này khi không có hoặc không đúng cờ cảm biến hợp lệ và nhiệt độ khác null hoặc filtered khác null.
        if (d.boot_id === s.boot && d.seq <= s.seq) throw Error('Bản tin trùng hoặc seq cũ'); // Chỉ xử lý nhánh này khi mã Boot bằng phiên khởi động và số thứ tự mẫu không vượt quá số thứ tự mẫu.
        if (s.oldBoots.includes(d.boot_id)) throw Error('Bản tin từ boot cũ'); // Chỉ xử lý nhánh này khi danh sách có mã Boot.
        if (s.boot !== d.boot_id) { // Chỉ xử lý nhánh này khi phiên khởi động khác mã Boot.
            if (s.boot) s.oldBoots = [...s.oldBoots, s.boot].slice(-32); // Chỉ xử lý nhánh này khi phiên khởi động.
            s.boot = d.boot_id; s.seq = -1; // Cập nhật phiên khởi động bằng mã Boot.
            record('device_boot', 'Nhận phiên khởi động thiết bị', { boot_id: d.boot_id }); // Gọi record để tiếp tục bước xử lý.
        } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        const previous = s.sample; // Khai báo previous để lưu số đo cảm biến.
        s.seq = d.seq; s.sample = d; s.lastValid = now; s.trusted = true; s.status = true; // Cập nhật số thứ tự mẫu bằng số thứ tự mẫu.
        if (!previous || previous.sensor_ok !== d.sensor_ok) record('sensor', d.sensor_ok ? 'Cảm biến hợp lệ' : 'Lỗi cảm biến; không dùng nhiệt độ cho rule'); // Chỉ xử lý nhánh này khi không có hoặc không đúng previous hoặc cờ cảm biến hợp lệ khác cờ cảm biến hợp lệ.
        if (d.sensor_ok && d.temperature <= 57 && s.latch) { // Chỉ xử lý nhánh này khi cờ cảm biến hợp lệ và nhiệt độ không vượt quá 57 và latch.
            s.latch = false; flow.set('cncAlarmLatch', false); record('rearm', 'Nhiệt <=57°C: cho phép cảnh báo lại'); // Cập nhật latch bằng sai.
        } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        if (d.sensor_ok && d.temperature >= 60 && !s.latch && fresh()) { // Chỉ xử lý nhánh này khi cờ cảm biến hợp lệ và nhiệt độ ít nhất bằng 60 và không có hoặc không đúng latch và kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
            s.latch = true; flow.set('cncAlarmLatch', true); // Cập nhật latch bằng đúng.
            record('alarm', 'Nhiệt >=60°C: chốt cảnh báo, yêu cầu BOOST 10 giây', { temperature: d.temperature }); // Gọi record để tiếp tục bước xử lý.
            send('BOOST', 'rule>=60'); // Gửi dữ liệu qua kênh đã chọn.
        } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } catch (err) { // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
        // An invalid/replayed frame never refreshes the last valid receive time.
        s.trusted = false; record('invalid_telemetry', err.message); // Cập nhật cờ dữ liệu đáng tin bằng sai.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} else if (msg.topic === ROOT + '/status') { // Chỉ xử lý nhánh này khi topic MQTT bằng ROOT cộng chuỗi "/status".
    try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
        const d = decode(msg.payload); // Khai báo d để lưu kết quả decode.
        if (typeof d.online !== 'boolean') throw Error('online cần boolean'); // Chỉ xử lý nhánh này khi kiểu dữ liệu của trạng thái online khác chuỗi "boolean".
        s.status = d.online; // Cập nhật kết quả trạng thái bằng trạng thái online.
        if (!d.online) s.trusted = false; // Chỉ xử lý nhánh này khi không có hoặc không đúng trạng thái online.
        record('status', d.online ? 'Status online (vẫn cần telemetry mới)' : 'Thiết bị báo offline', { retained: msg.retain === true }); // Gọi record để tiếp tục bước xử lý.
    } catch (err) { record('invalid_status', err.message); } // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
} else if (msg.topic === ROOT + '/ack') { // Chỉ xử lý nhánh này khi topic MQTT bằng ROOT cộng chuỗi "/ack".
    try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
        if (msg.retain === true) throw Error('Bỏ ACK retained'); // Chỉ xử lý nhánh này khi cờ lưu bản tin retained bằng đúng.
        const d = decode(msg.payload); // Khai báo d để lưu kết quả decode.
        if (typeof d.id !== 'string' || !d.id || d.id.length > 64 || typeof d.accepted !== 'boolean' || typeof d.duplicate !== 'boolean') throw Error('Schema ACK không hợp lệ'); // Kiểm nhóm điều kiện về mã nhận diện, độ dài dữ liệu, cờ chấp nhận lệnh, cờ lệnh trùng; chỉ chạy nhánh khi biểu thức đúng.
        const c = s.commands.find(v => v.id === d.id); // Khai báo c để lưu kết quả s.commands.find.
        if (!c) record('unmatched_ack', 'ACK không thuộc lệnh đã gửi', { ack: d }); // Chỉ xử lý nhánh này khi không có hoặc không đúng c.
        else if (d.boot_id !== c.boot) record('invalid_ack', 'ACK sai boot_id', { id: d.id, ack: d }); // Chỉ xử lý nhánh này khi mã Boot khác phiên khởi động.
        else if (c.status === 'TIMEOUT') { c.lateAck = d; record('late_ack', 'ACK đến sau timeout', { id: d.id, ack: d }); } // Chỉ xử lý nhánh này khi kết quả trạng thái bằng chuỗi "TIMEOUT".
        else { // Tiếp tục: Chỉ xử lý nhánh này khi kết quả trạng thái bằng chuỗi "TIMEOUT".
            c.status = d.duplicate ? 'DUPLICATE' : d.accepted ? 'ACCEPTED' : 'REJECTED'; c.ack = d; c.ackAt = now; // Cập nhật kết quả trạng thái bằng giá trị tùy điều kiện.
            delete s.pending[d.id]; record('ack', c.status, { id: d.id, ack: d }); // Kiểm tra kết quả phép delete trên id].
        } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } catch (err) { record('invalid_ack', err.message); } // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
} else if (msg.kind === 'error') record('runtime_error', msg.error?.message || String(msg.payload || 'Lỗi Node-RED')); // Chỉ xử lý nhánh này khi kind bằng chuỗi "error".

const online = fresh(); // Khai báo trạng thái online để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
const connection = !s.broker ? 'BROKER_OFFLINE' : online ? 'ONLINE' : s.status === false ? 'DEVICE_OFFLINE' : s.lastValid === null ? 'WAITING_DATA' : !s.trusted && now - s.lastValid < STALE_MS ? 'INVALID_DATA' : 'STALE'; // Khai báo trạng thái kết nối để lưu giá trị tùy điều kiện.
if (connection !== s.connection) { record('connection', connection); s.connection = connection; } // Chỉ xử lý nhánh này khi trạng thái kết nối khác trạng thái kết nối.
const view = { device_id: DEVICE, online, broker: s.broker, connection, stale_ms: STALE_MS, // Khai báo dữ liệu Monitor để lưu đối tượng dữ liệu.
    temperature: online && s.sample.sensor_ok ? s.sample.temperature : null, // Đặt trường nhiệt độ của đối tượng dữ liệu hoặc cấu hình.
    filtered: online && s.sample.sensor_ok ? s.sample.filtered : null, // Đặt trường filtered của đối tượng dữ liệu hoặc cấu hình.
    control_source: online ? (s.sample.control_source || 'SENSOR') : '—', // Đặt trường nguồn phản hồi điều khiển của đối tượng dữ liệu hoặc cấu hình.
    temperature_source: online ? (s.sample.temperature_source || 'DS18B20_WOKWI') : '—', // Đặt trường nhãn nguồn nhiệt của đối tượng dữ liệu hoặc cấu hình.
    ds18b20_temperature: online && (s.sample.ds18b20_ok ?? s.sample.sensor_ok) ? (s.sample.ds18b20_temperature ?? s.sample.temperature) : null, // Đặt trường số đo DS18B20 của đối tượng dữ liệu hoặc cấu hình.
    ds18b20_ok: online && (s.sample.ds18b20_ok ?? s.sample.sensor_ok), // Đặt trường cờ DS18B20 hợp lệ của đối tượng dữ liệu hoặc cấu hình.
    chip_temperature: online && number(s.sample.chip_temperature, -273.15, 2000) ? s.sample.chip_temperature : null, // Đặt trường nhiệt mô hình của đối tượng dữ liệu hoặc cấu hình.
    cnc_load: online ? (s.sample.cnc_load || '—') : '—', // Đặt trường mức tải CNC của đối tượng dữ liệu hoặc cấu hình.
    heat_watts: online && number(s.sample.heat_watts, 0, 500) ? s.sample.heat_watts : null, // Đặt trường công suất nguồn nhiệt của đối tượng dữ liệu hoặc cấu hình.
    ambient_temperature: online && number(s.sample.ambient_temperature, -55, 125) ? s.sample.ambient_temperature : null, // Đặt trường nhiệt môi trường của đối tượng dữ liệu hoặc cấu hình.
    pwm: online ? s.sample.pwm : null, pwm_raw: online ? s.sample.pwm_raw : null, // Đặt trường công suất quạt của đối tượng dữ liệu hoặc cấu hình.
    mode: online ? s.sample.mode : '—', state: online ? s.sample.state : '—', // Đặt trường mode của đối tượng dữ liệu hoặc cấu hình.
    sensor: online ? ((s.sample.ds18b20_ok ?? s.sample.sensor_ok) ? 'OK' : 'FAULT') : 'UNKNOWN', // Đặt trường sensor của đối tượng dữ liệu hoặc cấu hình.
    control_sensor: online ? (s.sample.sensor_ok ? 'OK' : 'FAULT') : 'UNKNOWN', // Đặt trường control_sensor của đối tượng dữ liệu hoặc cấu hình.
    last_received: s.lastRx === null ? null : new Date(s.lastRx).toISOString(), // Đặt trường last_received của đối tượng dữ liệu hoặc cấu hình.
    last_valid: s.lastValid === null ? null : new Date(s.lastValid).toISOString(), // Đặt trường last_valid của đối tượng dữ liệu hoặc cấu hình.
    age_ms: s.lastValid === null ? null : now - s.lastValid, // Đặt trường age_ms của đối tượng dữ liệu hoặc cấu hình.
    alarm_latched: s.latch, commands: s.commands.slice(0, 25), history: s.history }; // Đặt trường alarm_latched của đối tượng dữ liệu hoặc cấu hình.
context.set('cncState', s); // Lưu chuỗi "cncState" vào context.
return [{ payload: view }, outgoing.length ? outgoing : null, records.length ? records : null]; // Trả về danh sách 3 mục cho nơi gọi.
