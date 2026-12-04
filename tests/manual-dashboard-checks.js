// Integration test against the user's real running Wokwi. No synthetic MQTT.
// Only clicks the existing dashboard BOOST/AUTO buttons. Does not start/reset Wokwi.
const fs = require('fs'), path = require('path'), assert = require('assert/strict');
const { chromium } = require('playwright');
const project = path.resolve(__dirname, '..');
const session = fs.readFileSync(path.join(project, 'evidence/manual-current.txt'), 'utf8').trim();
const reportFile = path.join(session, 'dashboard-buttons-' + Date.now() + '.json');
const ROOT = 'n14/cnc/476196575269685249';
const report = { started: new Date().toISOString(), source: 'REAL user-operated Wokwi, public HiveMQ, actual browser clicks', cases: [] };
const delay = ms => new Promise(r => setTimeout(r, ms));
function readRows(file) {
  return fs.readFileSync(path.join(session, file), 'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
}
function messages() { return readRows('mqtt.jsonl'); }
function save() { fs.writeFileSync(reportFile, JSON.stringify(report, null, 2)); }
async function until(fn, label, ms = 15000) {
  const end = Date.now() + ms; let notice = Date.now() + 5000;
  while (Date.now() < end) {
    const value = await fn(); if (value) return value;
    if (Date.now() >= notice) { console.log('Waiting:', label); notice = Date.now() + 5000; }
    await delay(200);
  }
  throw Error('INCOMPLETE: ' + label + ' not observed before timeout; inspect Serial before retrying.');
}
let browser, page, boot;
function latestTelemetry() {
  return messages().filter(r => r.topic === ROOT + '/telemetry' && !r.retain && r.payload?.device_id === 'n14-cnc-01').at(-1);
}
function telemetrySince(time) {
  const rows = messages().filter(r => r.topic === ROOT + '/telemetry' && !r.retain && r.time >= time);
  if (rows.some(r => r.payload?.boot_id !== boot)) throw Error('INCOMPLETE: boot changed during test; expiry/cancellation cannot be inferred from restart.');
  return rows;
}
async function click(action) {
  const last = latestTelemetry();
  assert.equal(last.payload.boot_id, boot);
  assert.ok(Date.now() - Date.parse(last.time) < 4000, 'Need fresh live telemetry before control');
  const before = messages().length;
  await page.getByTestId(action === 'BOOST' ? 'boost' : 'auto').click({ timeout: 5000 });
  const row = await until(() => messages().slice(before).find(r => r.topic === ROOT + (action === 'BOOST' ? '/cmd/boost' : '/cmd/mode')), action + ' command');
  assert.equal(row.retain, false);
  const p = row.payload;
  assert.deepEqual(p, action === 'BOOST' ? { id: p.id, device_id: 'n14-cnc-01', command: 'BOOST', duration: 10 } : { id: p.id, device_id: 'n14-cnc-01', mode: 'AUTO' });
  const ack = await until(() => messages().slice(before).find(r => r.topic === ROOT + '/ack' && r.payload?.id === p.id), action + ' matching ACK', 12000);
  assert.equal(ack.retain, false); assert.equal(ack.payload.device_id, 'n14-cnc-01');
  assert.equal(ack.payload.boot_id, boot); assert.equal(ack.payload.accepted, true); assert.equal(ack.payload.duplicate, false);
  await until(async () => (await page.locator('tr').filter({ hasText: p.id }).first().innerText()).includes('ĐƯỢC CHẤP NHẬN'), action + ' ACK shown by dashboard', 3000);
  console.log(action, p.id, 'ACK accepted');
  return { command: row, ack, ackLatencyMs: Date.parse(ack.time) - Date.parse(row.time) };
}
(async () => {
  try {
    const start = latestTelemetry();
    assert.ok(start && Date.now() - Date.parse(start.time) < 4000, 'Start only when real telemetry is fresh');
    assert.equal(start.payload.temperature, 45); assert.equal(start.payload.filtered, 45);
    assert.equal(start.payload.mode, 'AUTO'); assert.equal(start.payload.pwm_raw, 128);
    boot = start.payload.boot_id; report.boot_id = boot; report.baseline = start;
    browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
    page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
    await page.goto('http://127.0.0.1:1880/dashboard/cnc'); await page.getByTestId('boost').waitFor();
    await until(async () => !(await page.getByTestId('boost').isDisabled()), 'dashboard ONLINE', 5000);
    const first = await click('BOOST');
    const end = await until(() => {
      const t = telemetrySince(first.command.time);
      const bs = t.filter(r => r.payload.mode === 'BOOST' && r.payload.boost_remaining_ms > 0);
      if (messages().some(r => r.topic.includes('/cmd/') && r.time > first.command.time && r.payload?.id !== first.command.payload.id)) throw Error('Additional command interfered with natural expiry test');
      if (!bs.length) return null;
      const expiry = bs[0].payload.uptime_ms + bs[0].payload.boost_remaining_ms;
      const auto = t.find(r => r.payload.mode === 'AUTO' && r.payload.boost_remaining_ms === 0 && r.payload.uptime_ms >= expiry);
      return auto ? { bs, auto, expiry } : null;
    }, 'natural BOOST expiry in same boot', 45000);
    assert.ok(end.bs.length >= 2);
    for (const r of end.bs) { assert.equal(r.payload.pwm_raw, 255); assert.equal(r.payload.pwm, 100); assert.equal(r.payload.uptime_ms + r.payload.boost_remaining_ms, end.expiry); }
    assert.ok(end.bs[0].payload.boost_remaining_ms > end.bs.at(-1).payload.boost_remaining_ms);
    assert.equal(end.auto.payload.pwm_raw, 128); assert.equal(end.auto.payload.pwm, 50.2);
    await until(async () => (await page.getByTestId('pwm').innerText()).startsWith('50.2'), 'AUTO PWM on dashboard', 3000);
    await page.screenshot({ path: path.join(session, 'boost-natural-expiry-dashboard.png'), fullPage: true });
    report.cases.push({ name: 'BOOST natural expiry', result: 'PASS', ...first,
      boostTelemetry: end.bs, expiryTelemetry: end.auto, expectedExpiryUptimeMs: end.expiry,
      deviceBoostStartedUptimeMs: end.expiry - 10000,
      wallTimeCommandToAutoMs: Date.parse(end.auto.time) - Date.parse(first.command.time),
      note: 'Duration is 10000ms in device uptime; wall time can differ if Wokwi simulation slows.' }); save();
    console.log('PASS natural BOOST expiry. Starting AUTO cancellation test.');
    const second = await click('BOOST');
    assert.notEqual(second.command.payload.id, first.command.payload.id);
    const active = await until(() => telemetrySince(second.command.time).find(r => r.payload.mode === 'BOOST' && r.payload.boost_remaining_ms > 4000 && r.payload.pwm_raw === 255), 'second BOOST active with time remaining');
    const secondExpiry = active.payload.uptime_ms + active.payload.boost_remaining_ms;
    const cancel = await click('AUTO');
    assert.notEqual(cancel.command.payload.id, second.command.payload.id);
    const cancelled = await until(() => telemetrySince(cancel.command.time).find(r => r.payload.mode === 'AUTO' && r.payload.boost_remaining_ms === 0 && r.payload.uptime_ms < secondExpiry), 'AUTO cancels before BOOST deadline');
    assert.equal(cancelled.payload.pwm_raw, 128); assert.equal(cancelled.payload.pwm, 50.2);
    await until(async () => (await page.getByTestId('pwm').innerText()).startsWith('50.2'), 'cancelled BOOST dashboard PWM', 3000);
    await page.screenshot({ path: path.join(session, 'auto-cancels-boost-dashboard.png'), fullPage: true });
    report.cases.push({ name: 'AUTO cancels active BOOST', result: 'PASS', boost: second, activeTelemetry: active,
      auto: cancel, cancelledTelemetry: cancelled, originalBoostExpiryUptimeMs: secondExpiry });
    report.result = 'PASS'; save(); console.log('PASS AUTO cancels active BOOST.');
  } catch (e) { report.result = 'INCOMPLETE'; report.error = e.stack; console.error(e.stack); process.exitCode = 1; }
  finally { report.ended = new Date().toISOString(); save(); if (browser) await browser.close(); console.log('Evidence:', reportFile); }
})();
