// Embedded verbatim in a Node-RED Function node by scripts/build.js.
const ROOT = 'n14/cnc/476196575269685249';
const DEVICE = 'n14-cnc-01';
const STALE_MS = 5000, ACK_MS = 8000;
const now = Date.now();
let s = context.get('cncState');
if (!s) s = { broker: false, status: null, sample: null, lastRx: null,
    lastValid: null, trusted: false, boot: null, seq: -1, oldBoots: [],
    latch: flow.get('cncAlarmLatch') === true, pending: {}, commands: [], history: [], connection: '' };
const outgoing = [], records = [];
function record(kind, detail, extra = {}) {
    const item = { time: new Date(now).toISOString(), kind, detail, ...extra };
    s.history.unshift(item); s.history = s.history.slice(0, 150);
    records.push({ payload: JSON.stringify(item) });
}
function fresh() { return s.broker && s.status !== false && s.trusted && s.lastValid !== null && now - s.lastValid < STALE_MS; }
function send(action, source) {
    if (!fresh()) { record('blocked', 'Không gửi lệnh: chưa có telemetry mới hoặc broker mất kết nối', { action, source }); return; }
    const id = crypto.randomUUID();
    let payload, suffix;
    if (action === 'BOOST' || action === 'BOOST60') { payload = { id, device_id: DEVICE, command: 'BOOST', duration: action === 'BOOST60' ? 60 : 10 }; suffix = 'boost'; }
    else if (action === 'AUTO') { payload = { id, device_id: DEVICE, mode: 'AUTO' }; suffix = 'mode'; }
    else if (action === 'HEAT') {
        payload = { id, device_id: DEVICE, heat_watts: Math.min(500, (s.sample.heat_watts || 0) + 25) }; suffix = 'heat';
    } else if (action.startsWith('SOURCE:') && ['SENSOR', 'THERMAL_SIM', 'MODEL', 'MANUAL'].includes(action.slice(7))) {
        payload = { id, device_id: DEVICE, control_source: action.slice(7) }; suffix = 'simulation';
    } else if (action.startsWith('LOAD:') && ['IDLE', 'NORMAL_LOAD', 'HEAVY_LOAD'].includes(action.slice(5))) {
        payload = { id, device_id: DEVICE, cnc_load: action.slice(5) }; suffix = 'simulation';
    } else { record('invalid_command', 'Lệnh điều khiển không hợp lệ', { action, source }); return; }
    payload.boot_id=s.boot;
    const topic = ROOT + '/cmd/' + suffix;
    const c = { id, action, source, status: 'WAITING', sentAt: now, deadline: now + ACK_MS, boot: s.boot, seq:s.seq, expected:payload, execution:'WAITING_TELEMETRY' };
    s.pending[id] = c; s.commands.unshift(c);
    // Keep pending entries until timeout, and the latest 100 completed commands.
    s.commands = s.commands.filter((v, i) => i < 100 || v.status === 'WAITING');
    record('command', 'Đang chờ ACK', { id, action, source, topic, payload, retain: false });
    outgoing.push({ topic, payload: JSON.stringify(payload), qos: '1', retain: false });
}
function decode(payload) {
    if (Buffer.isBuffer(payload)) payload = payload.toString('utf8');
    if (typeof payload === 'string') {
        if (payload.length > 8192) throw Error('Payload quá lớn');
        payload = JSON.parse(payload);
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw Error('Cần JSON object');
    if (payload.device_id !== DEVICE) throw Error('Sai device_id');
    return payload;
}
function number(v, lo, hi) { return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi; }
// Timeout is evaluated before ACK, so an ACK arriving after deadline remains late.
for (const c of Object.values(s.pending)) {
    if (now >= c.deadline) { c.status = 'TIMEOUT'; delete s.pending[c.id]; record('timeout', 'Hết thời gian chờ ACK; không tự gửi lại', { id: c.id, action: c.action }); }
}
for(const c of s.commands){if(c.execution==='WAITING_TELEMETRY'&&now>=c.deadline)c.execution='UNCONFIRMED';}
if (msg.kind === 'broker') {
    const connected = msg.status && msg.status.fill === 'green';
    if (s.broker !== connected) {
        s.broker = connected; s.trusted = false; s.status = null;
        record('broker', connected ? 'MQTT đã kết nối; chờ telemetry mới' : 'MQTT mất kết nối');
    }
} else if (msg.kind === 'manual') {
    if (['BOOST', 'BOOST60', 'AUTO', 'HEAT', 'SOURCE:SENSOR', 'SOURCE:THERMAL_SIM', 'SOURCE:MODEL', 'SOURCE:MANUAL', 'LOAD:IDLE', 'LOAD:NORMAL_LOAD', 'LOAD:HEAVY_LOAD'].includes(msg.payload)) send(msg.payload, 'dashboard');
    else record('invalid_command', 'Lệnh điều khiển không hợp lệ');
} else if (msg.topic === ROOT + '/telemetry') {
    s.lastRx = now;
    try {
        if (msg.retain === true) throw Error('Bỏ telemetry retained: không chứng minh thiết bị đang hoạt động');
        const d = decode(msg.payload);
        if (d.schema !== 1 || typeof d.boot_id !== 'string' || !d.boot_id || d.boot_id.length > 64 ||
            !Number.isSafeInteger(d.seq) || d.seq < 0 || !number(d.uptime_ms, 0, 4294967295) ||
            typeof d.sensor_ok !== 'boolean' || !number(d.pwm, 0, 100) || !Number.isInteger(d.pwm_raw) || !number(d.pwm_raw, 0, 255) ||
            !['AUTO', 'BOOST'].includes(d.mode) || !['AUTO', 'BOOST', 'OVERHEAT', 'SENSOR_FAULT'].includes(d.state)) throw Error('Schema telemetry không hợp lệ');
        if (d.sensor_ok && (!number(d.temperature, -55, 125) || !number(d.filtered, -55, 125))) throw Error('Nhiệt độ không hợp lệ');
        if (!d.sensor_ok && (d.temperature !== null || d.filtered !== null)) throw Error('sensor_ok=false cần nhiệt độ null');
        if (d.boot_id === s.boot && d.seq <= s.seq) throw Error('Bản tin trùng hoặc seq cũ');
        if (s.oldBoots.includes(d.boot_id)) throw Error('Bản tin từ boot cũ');
        if (s.boot !== d.boot_id) {
            if (s.boot) s.oldBoots = [...s.oldBoots, s.boot].slice(-32);
            s.boot = d.boot_id; s.seq = -1;
            record('device_boot', 'Nhận phiên khởi động thiết bị', { boot_id: d.boot_id });
        }
        const previous = s.sample;
        s.seq = d.seq; s.sample = d; s.lastValid = now; s.trusted = true; s.status = true;
        for(const c of s.commands){
            if(c.execution!=='WAITING_TELEMETRY'||c.boot!==d.boot_id||d.seq<=c.seq||d.last_command_id!==c.id)continue;
            const e=c.expected;
            const matches=e.command==='BOOST' ? d.mode==='BOOST'&&d.pwm_raw===255&&d.boost_remaining_ms>0&&d.boost_remaining_ms<=e.duration*1000 :
                e.mode==='AUTO' ? d.mode==='AUTO' :
                e.heat_watts!==undefined ? d.heat_watts===e.heat_watts :
                e.cnc_load ? d.cnc_load===e.cnc_load :
                e.control_source ? d.sensor_drive===(['MODEL','THERMAL_SIM'].includes(e.control_source)?'MODEL':'MANUAL') : false;
            if(matches){c.execution='CONFIRMED';c.executedAt=now;record('executed','Telemetry confirmed command',{id:c.id,seq:d.seq});}
        }

        if (!previous || previous.sensor_ok !== d.sensor_ok) record('sensor', d.sensor_ok ? 'Cảm biến hợp lệ' : 'Lỗi cảm biến; không dùng nhiệt độ cho rule');
        if (d.sensor_ok && d.temperature <= 57 && s.latch) {
            s.latch = false; flow.set('cncAlarmLatch', false); record('rearm', 'Nhiệt <=57°C: cho phép cảnh báo lại');
        }
        if (d.sensor_ok && d.temperature >= 60 && !s.latch && fresh()) {
            s.latch = true; flow.set('cncAlarmLatch', true);
            record('alarm', 'Nhiệt >=60°C: chốt cảnh báo, yêu cầu BOOST 10 giây', { temperature: d.temperature });
            send('BOOST', 'rule>=60');
        }
    } catch (err) {
        // An invalid/replayed frame never refreshes the last valid receive time.
        s.trusted = false; record('invalid_telemetry', err.message);
    }
} else if (msg.topic === ROOT + '/status') {
    try {
        const d = decode(msg.payload);
        if (typeof d.online !== 'boolean') throw Error('online cần boolean');
        s.status = d.online;
        if (!d.online) s.trusted = false;
        record('status', d.online ? 'Status online (vẫn cần telemetry mới)' : 'Thiết bị báo offline', { retained: msg.retain === true });
    } catch (err) { record('invalid_status', err.message); }
} else if (msg.topic === ROOT + '/ack') {
    try {
        if (msg.retain === true) throw Error('Bỏ ACK retained');
        const d = decode(msg.payload);
        if (typeof d.id !== 'string' || !d.id || d.id.length > 64 || typeof d.accepted !== 'boolean' || typeof d.duplicate !== 'boolean') throw Error('Schema ACK không hợp lệ');
        const c = s.commands.find(v => v.id === d.id);
        if (!c) record('unmatched_ack', 'ACK không thuộc lệnh đã gửi', { ack: d });
        else if (d.boot_id !== c.boot) record('invalid_ack', 'ACK sai boot_id', { id: d.id, ack: d });
        else if (c.status === 'TIMEOUT') { c.lateAck = d; record('late_ack', 'ACK đến sau timeout', { id: d.id, ack: d }); }
        else {
            c.status = d.duplicate ? 'DUPLICATE' : d.accepted ? 'ACCEPTED' : 'REJECTED'; c.ack = d; c.ackAt = now;
            delete s.pending[d.id]; record('ack', c.status, { id: d.id, ack: d });
        }
    } catch (err) { record('invalid_ack', err.message); }
} else if (msg.kind === 'error') record('runtime_error', msg.error?.message || String(msg.payload || 'Lỗi Node-RED'));

const online = fresh();
const connection = !s.broker ? 'BROKER_OFFLINE' : online ? 'ONLINE' : s.status === false ? 'DEVICE_OFFLINE' : s.lastValid === null ? 'WAITING_DATA' : !s.trusted && now - s.lastValid < STALE_MS ? 'INVALID_DATA' : 'STALE';
if (connection !== s.connection) { record('connection', connection); s.connection = connection; }
const view = { boot_id:s.boot, sensor_drive:online?s.sample.sensor_drive:'UNKNOWN', firmware_revision:online?s.sample.firmware_revision:null, device_id: DEVICE, online, broker: s.broker, connection, stale_ms: STALE_MS,
    temperature: online && s.sample.sensor_ok ? s.sample.temperature : null,
    filtered: online && s.sample.sensor_ok ? s.sample.filtered : null,
    control_source: online ? (s.sample.control_source || 'SENSOR') : '—',
    temperature_source: online ? (s.sample.temperature_source || 'DS18B20_WOKWI') : '—',
    ds18b20_temperature: online && (s.sample.ds18b20_ok ?? s.sample.sensor_ok) ? (s.sample.ds18b20_temperature ?? s.sample.temperature) : null,
    ds18b20_ok: online && (s.sample.ds18b20_ok ?? s.sample.sensor_ok),
    chip_temperature: online && number(s.sample.chip_temperature, -273.15, 2000) ? s.sample.chip_temperature : null,
    cnc_load: online ? (s.sample.cnc_load || '—') : '—',
    heat_watts: online && number(s.sample.heat_watts, 0, 500) ? s.sample.heat_watts : null,
    ambient_temperature: online && number(s.sample.ambient_temperature, -55, 125) ? s.sample.ambient_temperature : null,
    pwm: online ? s.sample.pwm : null, pwm_raw: online ? s.sample.pwm_raw : null,
    mode: online ? s.sample.mode : '—', state: online ? s.sample.state : '—',
    sensor: online ? ((s.sample.ds18b20_ok ?? s.sample.sensor_ok) ? 'OK' : 'FAULT') : 'UNKNOWN',
    control_sensor: online ? (s.sample.sensor_ok ? 'OK' : 'FAULT') : 'UNKNOWN',
    last_received: s.lastRx === null ? null : new Date(s.lastRx).toISOString(),
    last_valid: s.lastValid === null ? null : new Date(s.lastValid).toISOString(),
    age_ms: s.lastValid === null ? null : now - s.lastValid,
    alarm_latched: s.latch, commands: s.commands.slice(0, 25), history: s.history };
context.set('cncState', s);
return [{ payload: view }, outgoing.length ? outgoing : null, records.length ? records : null];
