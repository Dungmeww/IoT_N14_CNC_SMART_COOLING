// Integration test against the user's real running Wokwi. No synthetic MQTT.
// Only clicks the existing dashboard BOOST/AUTO buttons. Does not start/reset Wokwi.
const fs = require('fs'), path = require('path'), assert = require('assert/strict'); // Nạp fs để sử dụng fs; Nạp path để sử dụng path; Nạp assert/strict để sử dụng assert.
const { chromium } = require('playwright'); // Nạp playwright để sử dụng chromium.
const project = path.resolve(__dirname, '..'); // Khai báo project để lưu kết quả path.resolve.
const session = fs.readFileSync(path.join(project, 'evidence/manual-current.txt'), 'utf8').trim(); // Khai báo phiên cảm biến để lưu kết quả .trim.
const reportFile = path.join(session, 'dashboard-buttons-' + Date.now() + '.json'); // Khai báo reportFile để lưu kết quả path.join.
const ROOT = 'n14/cnc/476196575269685249'; // Khai báo ROOT để lưu chuỗi "n14/cnc/476196575269685249".
const report = { started: new Date().toISOString(), source: 'REAL user-operated Wokwi, public HiveMQ, actual browser clicks', cases: [] }; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
const delay = ms => new Promise(r => setTimeout(r, ms)); // Hàm delay: chờ trong khoảng mili giây yêu cầu trước khi tiếp tục.
function readRows(file) { // Hàm readRows: xử lý readRows trong mô-đun hiện tại.
  return fs.readFileSync(path.join(session, file), 'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse); // Trả về kết quả .map cho nơi gọi.
} // Kết thúc hàm readRows.
function messages() { return readRows('mqtt.jsonl'); } // Hàm messages: xử lý messages trong mô-đun hiện tại.
function save() { fs.writeFileSync(reportFile, JSON.stringify(report, null, 2)); } // Hàm save: xử lý save trong mô-đun hiện tại.
async function until(fn, label, ms = 15000) { // Hàm until: chờ điều kiện đạt trong giới hạn thời gian.
  const end = Date.now() + ms; let notice = Date.now() + 5000; // Khai báo end để lưu kết quả Date.now cộng ms.
  while (Date.now() < end) { // Tiếp tục vòng lặp khi kết quả Date.now nhỏ hơn end.
    const value = await fn(); if (value) return value; // Khai báo value để lưu kết quả fn.
    if (Date.now() >= notice) { console.log('Waiting:', label); notice = Date.now() + 5000; } // Chỉ xử lý nhánh này khi kết quả Date.now ít nhất bằng notice.
    await delay(200); // Chờ hoàn tất: Chờ theo khoảng thời gian đã chỉ định.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  throw Error('INCOMPLETE: ' + label + ' not observed before timeout; inspect Serial before retrying.'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
} // Kết thúc hàm until.
let browser, page, boot; // Khai báo browser cho bước xử lý sau; Khai báo page cho bước xử lý sau; Khai báo phiên khởi động cho bước xử lý sau.
function latestTelemetry() { // Hàm latestTelemetry: xử lý latestTelemetry trong mô-đun hiện tại.
  return messages().filter(r => r.topic === ROOT + '/telemetry' && !r.retain && r.payload?.device_id === 'n14-cnc-01').at(-1); // Trả về kết quả .at cho nơi gọi.
} // Kết thúc hàm latestTelemetry.
function telemetrySince(time) { // Hàm telemetrySince: xử lý telemetrySince trong mô-đun hiện tại.
  const rows = messages().filter(r => r.topic === ROOT + '/telemetry' && !r.retain && r.time >= time); // Khai báo các mục dữ liệu để lưu kết quả .filter.
  if (rows.some(r => r.payload?.boot_id !== boot)) throw Error('INCOMPLETE: boot changed during test; expiry/cancellation cannot be inferred from restart.'); // Chỉ xử lý nhánh này khi kết quả rows.some.
  return rows; // Trả về các mục dữ liệu cho nơi gọi.
} // Kết thúc hàm telemetrySince.
async function click(action) { // Hàm click: xử lý click trong mô-đun hiện tại.
  const last = latestTelemetry(); // Khai báo last để lưu kết quả latestTelemetry.
  assert.equal(last.payload.boot_id, boot); // Xác nhận mã Boot bằng phiên khởi động.
  assert.ok(Date.now() - Date.parse(last.time) < 4000, 'Need fresh live telemetry before control'); // Yêu cầu kết quả Date.now trừ kết quả Date.parse nhỏ hơn 4000.
  const before = messages().length; // Khai báo dữ liệu trước thao tác để lưu độ dài dữ liệu.
  await page.getByTestId(action === 'BOOST' ? 'boost' : 'auto').click({ timeout: 5000 }); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  const row = await until(() => messages().slice(before).find(r => r.topic === ROOT + (action === 'BOOST' ? '/cmd/boost' : '/cmd/mode')), action + ' command'); // Khai báo row để lưu kết quả chờ điều kiện đạt trong giới hạn thời gian.
  assert.equal(row.retain, false); // Xác nhận cờ lưu bản tin retained bằng sai.
  const p = row.payload; // Khai báo p để lưu nội dung bản tin.
  assert.deepEqual(p, action === 'BOOST' ? { id: p.id, device_id: 'n14-cnc-01', command: 'BOOST', duration: 10 } : { id: p.id, device_id: 'n14-cnc-01', mode: 'AUTO' }); // Đối chiếu toàn bộ cấu trúc p với giá trị tùy điều kiện.
  const ack = await until(() => messages().slice(before).find(r => r.topic === ROOT + '/ack' && r.payload?.id === p.id), action + ' matching ACK', 12000); // Khai báo ack để lưu kết quả chờ điều kiện đạt trong giới hạn thời gian.
  assert.equal(ack.retain, false); assert.equal(ack.payload.device_id, 'n14-cnc-01'); // Xác nhận cờ lưu bản tin retained bằng sai.
  assert.equal(ack.payload.boot_id, boot); assert.equal(ack.payload.accepted, true); assert.equal(ack.payload.duplicate, false); // Xác nhận mã Boot bằng phiên khởi động.
  await until(async () => (await page.locator('tr').filter({ hasText: p.id }).first().innerText()).includes('ĐƯỢC CHẤP NHẬN'), action + ' ACK shown by dashboard', 3000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  console.log(action, p.id, 'ACK accepted'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
  return { command: row, ack, ackLatencyMs: Date.parse(ack.time) - Date.parse(row.time) }; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm click.
(async () => { // Gọi callback để tiếp tục bước xử lý.
  try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    const start = latestTelemetry(); // Khai báo start để lưu kết quả latestTelemetry.
    assert.ok(start && Date.now() - Date.parse(start.time) < 4000, 'Start only when real telemetry is fresh'); // Yêu cầu start và kết quả Date.now trừ kết quả Date.parse nhỏ hơn 4000.
    assert.equal(start.payload.temperature, 45); assert.equal(start.payload.filtered, 45); // Xác nhận nhiệt độ bằng 45.
    assert.equal(start.payload.mode, 'AUTO'); assert.equal(start.payload.pwm_raw, 128); // Xác nhận mode bằng chuỗi "AUTO".
    boot = start.payload.boot_id; report.boot_id = boot; report.baseline = start; // Cập nhật phiên khởi động bằng mã Boot.
    browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true }); // Cập nhật browser bằng kết quả chromium.launch.
    page = await browser.newPage({ viewport: { width: 1400, height: 1100 } }); // Cập nhật page bằng kết quả browser.newPage.
    await page.goto('http://127.0.0.1:1880/dashboard/cnc'); await page.getByTestId('boost').waitFor(); // Chờ hoàn tất: Gọi page.goto để tiếp tục bước xử lý.
    await until(async () => !(await page.getByTestId('boost').isDisabled()), 'dashboard ONLINE', 5000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
    const first = await click('BOOST'); // Khai báo first để lưu kết quả click.
    const end = await until(() => { // Khai báo end để lưu kết quả chờ điều kiện đạt trong giới hạn thời gian.
      const t = telemetrySince(first.command.time); // Khai báo t để lưu kết quả telemetrySince.
      const bs = t.filter(r => r.payload.mode === 'BOOST' && r.payload.boost_remaining_ms > 0); // Khai báo bs để lưu kết quả t.filter.
      if (messages().some(r => r.topic.includes('/cmd/') && r.time > first.command.time && r.payload?.id !== first.command.payload.id)) throw Error('Additional command interfered with natural expiry test'); // Chỉ xử lý nhánh này khi kết quả .some.
      if (!bs.length) return null; // Chỉ xử lý nhánh này khi không có hoặc không đúng độ dài dữ liệu.
      const expiry = bs[0].payload.uptime_ms + bs[0].payload.boost_remaining_ms; // Khai báo expiry để lưu thời gian ESP32 đã chạy cộng boost_remaining_ms.
      const auto = t.find(r => r.payload.mode === 'AUTO' && r.payload.boost_remaining_ms === 0 && r.payload.uptime_ms >= expiry); // Khai báo auto để lưu kết quả t.find.
      return auto ? { bs, auto, expiry } : null; // Trả về giá trị tùy điều kiện cho nơi gọi.
    }, 'natural BOOST expiry in same boot', 45000); // Cung cấp chuỗi "natural BOOST expiry in same boot" cho cấu hình hoặc phép kiểm.
    assert.ok(end.bs.length >= 2); // Yêu cầu độ dài dữ liệu ít nhất bằng 2.
    for (const r of end.bs) { assert.equal(r.payload.pwm_raw, 255); assert.equal(r.payload.pwm, 100); assert.equal(r.payload.uptime_ms + r.payload.boost_remaining_ms, end.expiry); } // Duyệt từng mục trong bs để xử lý độc lập.
    assert.ok(end.bs[0].payload.boost_remaining_ms > end.bs.at(-1).payload.boost_remaining_ms); // Yêu cầu boost_remaining_ms lớn hơn boost_remaining_ms.
    assert.equal(end.auto.payload.pwm_raw, 128); assert.equal(end.auto.payload.pwm, 50.2); // Xác nhận PWM thô 0–255 bằng 128.
    await until(async () => (await page.getByTestId('pwm').innerText()).startsWith('50.2'), 'AUTO PWM on dashboard', 3000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
    await page.screenshot({ path: path.join(session, 'boost-natural-expiry-dashboard.png'), fullPage: true }); // Chờ hoàn tất: Gọi page.screenshot để tiếp tục bước xử lý.
    report.cases.push({ name: 'BOOST natural expiry', result: 'PASS', ...first, // Lưu mục mới vào cases.
      boostTelemetry: end.bs, expiryTelemetry: end.auto, expectedExpiryUptimeMs: end.expiry, // Đặt trường boostTelemetry của đối tượng dữ liệu hoặc cấu hình.
      deviceBoostStartedUptimeMs: end.expiry - 10000, // Đặt trường deviceBoostStartedUptimeMs của đối tượng dữ liệu hoặc cấu hình.
      wallTimeCommandToAutoMs: Date.parse(end.auto.time) - Date.parse(first.command.time), // Đặt trường wallTimeCommandToAutoMs của đối tượng dữ liệu hoặc cấu hình.
      note: 'Duration is 10000ms in device uptime; wall time can differ if Wokwi simulation slows.' }); save(); // Đặt trường note của đối tượng dữ liệu hoặc cấu hình.
    console.log('PASS natural BOOST expiry. Starting AUTO cancellation test.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
    const second = await click('BOOST'); // Khai báo second để lưu kết quả click.
    assert.notEqual(second.command.payload.id, first.command.payload.id); // Xác nhận hai giá trị khác nhau.
    const active = await until(() => telemetrySince(second.command.time).find(r => r.payload.mode === 'BOOST' && r.payload.boost_remaining_ms > 4000 && r.payload.pwm_raw === 255), 'second BOOST active with time remaining'); // Khai báo active để lưu kết quả chờ điều kiện đạt trong giới hạn thời gian.
    const secondExpiry = active.payload.uptime_ms + active.payload.boost_remaining_ms; // Khai báo secondExpiry để lưu thời gian ESP32 đã chạy cộng boost_remaining_ms.
    const cancel = await click('AUTO'); // Khai báo cancel để lưu kết quả click.
    assert.notEqual(cancel.command.payload.id, second.command.payload.id); // Xác nhận hai giá trị khác nhau.
    const cancelled = await until(() => telemetrySince(cancel.command.time).find(r => r.payload.mode === 'AUTO' && r.payload.boost_remaining_ms === 0 && r.payload.uptime_ms < secondExpiry), 'AUTO cancels before BOOST deadline'); // Khai báo cancelled để lưu kết quả chờ điều kiện đạt trong giới hạn thời gian.
    assert.equal(cancelled.payload.pwm_raw, 128); assert.equal(cancelled.payload.pwm, 50.2); // Xác nhận PWM thô 0–255 bằng 128.
    await until(async () => (await page.getByTestId('pwm').innerText()).startsWith('50.2'), 'cancelled BOOST dashboard PWM', 3000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
    await page.screenshot({ path: path.join(session, 'auto-cancels-boost-dashboard.png'), fullPage: true }); // Chờ hoàn tất: Gọi page.screenshot để tiếp tục bước xử lý.
    report.cases.push({ name: 'AUTO cancels active BOOST', result: 'PASS', boost: second, activeTelemetry: active, // Lưu mục mới vào cases.
      auto: cancel, cancelledTelemetry: cancelled, originalBoostExpiryUptimeMs: secondExpiry }); // Đặt trường auto của đối tượng dữ liệu hoặc cấu hình.
    report.result = 'PASS'; save(); console.log('PASS AUTO cancels active BOOST.'); // Cập nhật kết quả xử lý bằng chuỗi "PASS".
  } catch (e) { report.result = 'INCOMPLETE'; report.error = e.stack; console.error(e.stack); process.exitCode = 1; } // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  finally { report.ended = new Date().toISOString(); save(); if (browser) await browser.close(); console.log('Evidence:', reportFile); } // Cập nhật ended bằng kết quả .toISOString.
})(); // Hoàn tất các tham số của bước xử lý hiện tại.
