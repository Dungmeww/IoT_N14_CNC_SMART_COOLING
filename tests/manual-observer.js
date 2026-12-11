// Read-only evidence recorder for the user's manually operated Wokwi.
// No MQTT publish, no browser clicks, no flow/settings changes.
const fs = require('fs'), path = require('path'), crypto = require('crypto'); // Nạp fs để sử dụng fs; Nạp path để sử dụng path; Nạp crypto để sử dụng crypto.
const mqtt = require('mqtt'); // Nạp mqtt để sử dụng mqtt.
const { chromium } = require('playwright'); // Nạp playwright để sử dụng chromium.
const ROOT = 'n14/cnc/476196575269685249', DEVICE = 'n14-cnc-01'; // Khai báo ROOT để lưu chuỗi "n14/cnc/476196575269685249"; Khai báo DEVICE để lưu chuỗi "n14-cnc-01".
const project = path.resolve(__dirname, '..'); // Khai báo project để lưu kết quả path.resolve.
const session = path.join(project, 'evidence', 'manual-' + new Date().toISOString().replace(/[:.]/g, '-')); // Khai báo phiên cảm biến để lưu kết quả path.join.
fs.mkdirSync(session, { recursive: true }); // Tạo thư mục đầu ra cần dùng.
fs.writeFileSync(path.join(project, 'evidence', 'manual-current.txt'), session); // Ghi dữ liệu vào tệp đã chọn.
const append = (name, value) => fs.appendFileSync(path.join(session, name), JSON.stringify(value) + '\n'); // Khai báo append để lưu hàm xử lý.
const stamp = () => new Date().toISOString(); // Khai báo stamp để lưu hàm xử lý.
const hash = b => crypto.createHash('sha256').update(b).digest('hex'); // Hàm hash: tính SHA-256 của tệp để đối chiếu tính toàn vẹn.
let client, browser, page, busy = false, stopped = false, lastSignature = '', screenshot = 0; // Khai báo MQTT client cho bước xử lý sau; Khai báo browser cho bước xử lý sau; Khai báo page cho bước xử lý sau; Khai báo busy để lưu sai; Khai báo stopped để lưu sai; Khai báo lastSignature để lưu chuỗi ""; Khai báo screenshot để…
const summary = { started: stamp(), pid: process.pid, session, mode: 'READ_ONLY', // Khai báo summary để lưu đối tượng dữ liệu.
  broker: 'mqtt://broker.hivemq.com:1883', root: ROOT, device_id: DEVICE, // Đặt trường broker MQTT của đối tượng dữ liệu hoặc cấu hình.
  syntheticSources: 'No running synthetic test found in the preflight process inventory.', // Đặt trường syntheticSources của đối tượng dữ liệu hoặc cấu hình.
  connected: false, subscribed: false, counts: {}, lastLiveTelemetry: null, lastStatus: null, lastAck: null, // Đặt trường cờ đã kết nối của đối tượng dữ liệu hoặc cấu hình.
  cases: { auto45: 'PENDING', boostExpiry: 'PENDING', autoCancelsBoost: 'PENDING', hysteresis: 'PENDING', stopStale: 'PENDING' }, // Đặt trường cases của đối tượng dữ liệu hoặc cấu hình.
  note: 'Capture only. Test PASS requires manual review and correlation with the user-operated Wokwi/Serial.' }; // Đặt trường note của đối tượng dữ liệu hoặc cấu hình.
const save = () => fs.writeFileSync(path.join(session, 'summary.json'), JSON.stringify(summary, null, 2)); // Khai báo save để lưu hàm xử lý.
save(); // Gọi save để tiếp tục bước xử lý.
async function snapshot() { // Hàm snapshot: xử lý snapshot trong mô-đun hiện tại.
  if (busy || stopped || !page) return; // Chỉ xử lý nhánh này khi busy hoặc stopped hoặc không có hoặc không đúng page.
  busy = true; // Cập nhật busy bằng đúng.
  try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    const ui = await page.evaluate(() => { // Khai báo ui để lưu kết quả page.evaluate.
      const p = document.querySelector('.cnc-panel'); // Khai báo p để lưu kết quả document.querySelector.
      const t = id => document.querySelector('[data-testid="' + id + '"]')?.innerText; // Khai báo t để lưu hàm xử lý.
      return { title: document.title, temperature: t('temperature'), pwm: t('pwm'), sensor: t('sensor'), // Trả về đối tượng dữ liệu cho nơi gọi.
        state: t('state'), mode: document.querySelector('.cnc-mode')?.innerText, // Đặt trường trạng thái của đối tượng dữ liệu hoặc cấu hình.
        badge: document.querySelector('.cnc-badge')?.innerText, // Đặt trường badge của đối tượng dữ liệu hoặc cấu hình.
        boostDisabled: document.querySelector('[data-testid="boost"]')?.disabled, // Đặt trường boostDisabled của đối tượng dữ liệu hoặc cấu hình.
        autoDisabled: document.querySelector('[data-testid="auto"]')?.disabled, // Đặt trường autoDisabled của đối tượng dữ liệu hoặc cấu hình.
        text: p?.innerText || document.body.innerText.slice(0, 1000) }; // Đặt trường nội dung văn bản của đối tượng dữ liệu hoặc cấu hình.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    const signature = JSON.stringify([ui.temperature, ui.pwm, ui.sensor, ui.state, ui.mode, ui.badge, ui.boostDisabled]); // Khai báo signature để lưu kết quả JSON.stringify.
    const entry = { time: stamp(), ...ui }; // Khai báo entry để lưu đối tượng dữ liệu.
    append('dashboard.jsonl', { ...entry, text: undefined }); // Gọi append để tiếp tục bước xử lý.
    fs.writeFileSync(path.join(session, 'dashboard-latest.json'), JSON.stringify(entry, null, 2)); // Ghi dữ liệu vào tệp đã chọn.
    if (signature !== lastSignature) { // Chỉ xử lý nhánh này khi signature khác lastSignature.
      lastSignature = signature; // Cập nhật lastSignature bằng signature.
      const file = String(++screenshot).padStart(3, '0') + '-dashboard.png'; // Khai báo đường dẫn tệp để lưu kết quả .padStart cộng chuỗi "-dashboard.png".
      await page.screenshot({ path: path.join(session, file), fullPage: true }); // Chờ hoàn tất: Gọi page.screenshot để tiếp tục bước xử lý.
      append('dashboard-events.jsonl', { ...entry, screenshot: file }); // Gọi append để tiếp tục bước xử lý.
      console.log('DASHBOARD', ui.badge, ui.temperature, ui.pwm, ui.mode, ui.state); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  } catch (e) { append('events.jsonl', { time: stamp(), event: 'dashboard_error', error: e.message }); } // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  finally { busy = false; } // Cập nhật busy bằng sai.
} // Kết thúc hàm snapshot.
async function stop(reason) { // Hàm stop: dừng đúng các tiến trình thuộc phiên hiện tại.
  if (stopped) return; // Chỉ xử lý nhánh này khi stopped.
  stopped = true; summary.ended = stamp(); summary.endReason = reason; save(); // Cập nhật stopped bằng đúng.
  if (client) await new Promise(r => client.end(true, r)); // Chỉ xử lý nhánh này khi MQTT client.
  if (browser) await browser.close(); // Chỉ xử lý nhánh này khi browser.
  console.log('Observer stopped:', reason); process.exit(0); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
} // Kết thúc hàm stop.
(async () => { // Gọi .catch để tiếp tục bước xử lý.
  const response = await fetch('http://127.0.0.1:1880/flows'); // Khai báo phản hồi để lưu kết quả fetch.
  const body = await response.json(); const flows = Array.isArray(body) ? body : body.flows; // Khai báo body để lưu kết quả response.json.
  const broker = flows.find(n => n.id === 'n14_broker'); // Khai báo broker MQTT để lưu kết quả flows.find.
  const fn = flows.find(n => n.id === 'n14_engine'); // Khai báo fn để lưu kết quả flows.find.
  const inputTopics = flows.filter(n => n.type === 'mqtt in' && n.z === 'n14_cnc_week56').map(n => n.topic); // Khai báo inputTopics để lưu kết quả .map.
  const expected = ['telemetry', 'status', 'ack'].map(t => ROOT + '/' + t); // Khai báo kết quả mong đợi để lưu kết quả .map.
  if (broker.broker !== 'broker.hivemq.com' || String(broker.port) !== '1883' || broker.usetls || // Kiểm nhóm điều kiện về broker MQTT, cổng mạng, usetls, includes, func; chỉ chạy nhánh khi biểu thức đúng.
      !fn.func.includes("const ROOT = '" + ROOT + "'") || !fn.func.includes("const DEVICE = '" + DEVICE + "'") || // Kiểm tra không có hoặc không đúng danh sách có chuỗi "const ROOT = '" cộng ROOT cộng chuỗi "'".
      !expected.every(t => inputTopics.includes(t)) || inputTopics.some(t => !expected.includes(t))) throw Error('Deployed configuration differs from expected MQTT/device'); // Kiểm tra không có hoặc không đúng kết quả expected.every.
  summary.preflight = { http: response.status, broker, inputTopics, // Cập nhật preflight bằng đối tượng dữ liệu.
    commandTopics: [ROOT + '/cmd/boost', ROOT + '/cmd/mode'], // Đặt trường commandTopics của đối tượng dữ liệu hoặc cấu hình.
    flowFileSha256: hash(fs.readFileSync(path.join(project, 'runtime', 'flows.json'))), // Đặt trường flowFileSha256 của đối tượng dữ liệu hoặc cấu hình.
    engineSha256: hash(fn.func), checked: stamp() }; // Đặt trường engineSha256 của đối tượng dữ liệu hoặc cấu hình.
  fs.writeFileSync(path.join(session, 'deployed-flows-before.json'), JSON.stringify(flows, null, 2)); save(); // Ghi dữ liệu vào tệp đã chọn.
  client = mqtt.connect(summary.broker, { clientId: 'n14-manual-observer-' + crypto.randomBytes(6).toString('hex'), // Cập nhật MQTT client bằng kết quả mqtt.connect.
    clean: true, reconnectPeriod: 5000, connectTimeout: 10000 }); // Đặt trường clean của đối tượng dữ liệu hoặc cấu hình.
  client.on('connect', () => { // Đăng ký xử lý sự kiện connect.
    summary.connected = true; append('events.jsonl', { time: stamp(), event: 'mqtt_connected' }); // Cập nhật cờ đã kết nối bằng đúng.
    client.subscribe(ROOT + '/#', { qos: 1 }, (e, granted) => { // Đăng ký nhận dữ liệu trên các topic được chọn.
      summary.subscribed = !e && granted.every(g => g.qos !== 128); save(); // Cập nhật subscribed bằng không có hoặc không đúng e và kết quả granted.every.
      append('events.jsonl', { time: stamp(), event: 'mqtt_subscribed', error: e?.message, granted }); // Gọi append để tiếp tục bước xử lý.
      console.log('MQTT connected/subscribed:', ROOT + '/#', 'READ ONLY'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  client.on('message', (topic, bytes, packet) => { // Đăng ký xử lý sự kiện message.
    let payload = null; try { payload = JSON.parse(bytes.toString('utf8')); } catch {} // Khai báo nội dung bản tin để lưu null.
    const row = { time: stamp(), topic, qos: packet.qos, retain: packet.retain, dup: packet.dup, // Khai báo row để lưu đối tượng dữ liệu.
      raw: bytes.toString('utf8'), payload, expectedDevice: payload?.device_id === DEVICE }; // Đặt trường raw của đối tượng dữ liệu hoặc cấu hình.
    append('mqtt.jsonl', row); summary.counts[topic] = (summary.counts[topic] || 0) + 1; // Gọi append để tiếp tục bước xử lý.
    if (payload?.device_id === DEVICE) { // Chỉ xử lý nhánh này khi mã thiết bị bằng DEVICE.
      if (topic === ROOT + '/telemetry' && !packet.retain) { // Chỉ xử lý nhánh này khi topic MQTT bằng ROOT cộng chuỗi "/telemetry" và không có hoặc không đúng cờ lưu bản tin retained.
        summary.lastLiveTelemetry = row; // Cập nhật lastLiveTelemetry bằng row.
        if (summary.counts[topic] === 1) console.log('FIRST LIVE TELEMETRY', JSON.stringify(payload)); // Chỉ xử lý nhánh này khi [topic] bằng 1.
      } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      if (topic === ROOT + '/status') { summary.lastStatus = row; console.log('STATUS', JSON.stringify(row)); } // Chỉ xử lý nhánh này khi topic MQTT bằng ROOT cộng chuỗi "/status".
      if (topic === ROOT + '/ack') { summary.lastAck = row; console.log('ACK', JSON.stringify(row)); } // Chỉ xử lý nhánh này khi topic MQTT bằng ROOT cộng chuỗi "/ack".
      if (topic.includes('/cmd/')) console.log('COMMAND', JSON.stringify(row)); // Chỉ xử lý nhánh này khi danh sách có chuỗi "/cmd/".
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    save(); // Gọi save để tiếp tục bước xử lý.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  client.on('error', e => { append('events.jsonl', { time: stamp(), event: 'mqtt_error', error: e.message }); console.error('MQTT error:', e.message); }); // Đăng ký xử lý sự kiện error.
  client.on('close', () => { summary.connected = false; save(); append('events.jsonl', { time: stamp(), event: 'mqtt_closed' }); }); // Đăng ký xử lý sự kiện close.
  browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true }); // Cập nhật browser bằng kết quả chromium.launch.
  page = await browser.newPage({ viewport: { width: 1400, height: 1100 } }); // Cập nhật page bằng kết quả browser.newPage.
  page.on('pageerror', e => append('events.jsonl', { time: stamp(), event: 'browser_error', error: e.message })); // Đăng ký xử lý sự kiện pageerror.
  await page.goto('http://127.0.0.1:1880/dashboard/cnc'); await page.getByTestId('boost').waitFor(); // Chờ hoàn tất: Gọi page.goto để tiếp tục bước xử lý.
  await snapshot(); // Chờ hoàn tất: Gọi snapshot để tiếp tục bước xử lý.
  setInterval(snapshot, 1000); // Hẹn chạy callback theo thời gian quy định.
  setInterval(() => { if (fs.existsSync(path.join(session, 'STOP'))) stop('requested by task'); }, 1000); // Hẹn chạy callback theo thời gian quy định.
  setTimeout(() => stop('90 minute capture limit'), 90 * 60 * 1000); // Hẹn chạy callback theo thời gian quy định.
  console.log('SESSION', session); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
})().catch(e => { append('events.jsonl', { time: stamp(), event: 'fatal', error: e.stack }); summary.error = e.stack; save(); console.error(e); stop('fatal'); }); // Sử dụng catch cho biểu thức đang xử lý.
process.on('SIGINT', () => stop('SIGINT')); // Đăng ký xử lý sự kiện SIGINT.
process.on('SIGTERM', () => stop('SIGTERM')); // Đăng ký xử lý sự kiện SIGTERM.
