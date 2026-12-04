// Read-only evidence recorder for the user's manually operated Wokwi.
// No MQTT publish, no browser clicks, no flow/settings changes.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const mqtt = require('mqtt');
const { chromium } = require('playwright');
const ROOT = 'n14/cnc/476196575269685249', DEVICE = 'n14-cnc-01';
const project = path.resolve(__dirname, '..');
const session = path.join(project, 'evidence', 'manual-' + new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(session, { recursive: true });
fs.writeFileSync(path.join(project, 'evidence', 'manual-current.txt'), session);
const append = (name, value) => fs.appendFileSync(path.join(session, name), JSON.stringify(value) + '\n');
const stamp = () => new Date().toISOString();
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
let client, browser, page, busy = false, stopped = false, lastSignature = '', screenshot = 0;
const summary = { started: stamp(), pid: process.pid, session, mode: 'READ_ONLY',
  broker: 'mqtt://broker.hivemq.com:1883', root: ROOT, device_id: DEVICE,
  syntheticSources: 'No running synthetic test found in the preflight process inventory.',
  connected: false, subscribed: false, counts: {}, lastLiveTelemetry: null, lastStatus: null, lastAck: null,
  cases: { auto45: 'PENDING', boostExpiry: 'PENDING', autoCancelsBoost: 'PENDING', hysteresis: 'PENDING', stopStale: 'PENDING' },
  note: 'Capture only. Test PASS requires manual review and correlation with the user-operated Wokwi/Serial.' };
const save = () => fs.writeFileSync(path.join(session, 'summary.json'), JSON.stringify(summary, null, 2));
save();
async function snapshot() {
  if (busy || stopped || !page) return;
  busy = true;
  try {
    const ui = await page.evaluate(() => {
      const p = document.querySelector('.cnc-panel');
      const t = id => document.querySelector('[data-testid="' + id + '"]')?.innerText;
      return { title: document.title, temperature: t('temperature'), pwm: t('pwm'), sensor: t('sensor'),
        state: t('state'), mode: document.querySelector('.cnc-mode')?.innerText,
        badge: document.querySelector('.cnc-badge')?.innerText,
        boostDisabled: document.querySelector('[data-testid="boost"]')?.disabled,
        autoDisabled: document.querySelector('[data-testid="auto"]')?.disabled,
        text: p?.innerText || document.body.innerText.slice(0, 1000) };
    });
    const signature = JSON.stringify([ui.temperature, ui.pwm, ui.sensor, ui.state, ui.mode, ui.badge, ui.boostDisabled]);
    const entry = { time: stamp(), ...ui };
    append('dashboard.jsonl', { ...entry, text: undefined });
    fs.writeFileSync(path.join(session, 'dashboard-latest.json'), JSON.stringify(entry, null, 2));
    if (signature !== lastSignature) {
      lastSignature = signature;
      const file = String(++screenshot).padStart(3, '0') + '-dashboard.png';
      await page.screenshot({ path: path.join(session, file), fullPage: true });
      append('dashboard-events.jsonl', { ...entry, screenshot: file });
      console.log('DASHBOARD', ui.badge, ui.temperature, ui.pwm, ui.mode, ui.state);
    }
  } catch (e) { append('events.jsonl', { time: stamp(), event: 'dashboard_error', error: e.message }); }
  finally { busy = false; }
}
async function stop(reason) {
  if (stopped) return;
  stopped = true; summary.ended = stamp(); summary.endReason = reason; save();
  if (client) await new Promise(r => client.end(true, r));
  if (browser) await browser.close();
  console.log('Observer stopped:', reason); process.exit(0);
}
(async () => {
  const response = await fetch('http://127.0.0.1:1880/flows');
  const body = await response.json(); const flows = Array.isArray(body) ? body : body.flows;
  const broker = flows.find(n => n.id === 'n14_broker');
  const fn = flows.find(n => n.id === 'n14_engine');
  const inputTopics = flows.filter(n => n.type === 'mqtt in' && n.z === 'n14_cnc_week56').map(n => n.topic);
  const expected = ['telemetry', 'status', 'ack'].map(t => ROOT + '/' + t);
  if (broker.broker !== 'broker.hivemq.com' || String(broker.port) !== '1883' || broker.usetls ||
      !fn.func.includes("const ROOT = '" + ROOT + "'") || !fn.func.includes("const DEVICE = '" + DEVICE + "'") ||
      !expected.every(t => inputTopics.includes(t)) || inputTopics.some(t => !expected.includes(t))) throw Error('Deployed configuration differs from expected MQTT/device');
  summary.preflight = { http: response.status, broker, inputTopics,
    commandTopics: [ROOT + '/cmd/boost', ROOT + '/cmd/mode'],
    flowFileSha256: hash(fs.readFileSync(path.join(project, 'runtime', 'flows.json'))),
    engineSha256: hash(fn.func), checked: stamp() };
  fs.writeFileSync(path.join(session, 'deployed-flows-before.json'), JSON.stringify(flows, null, 2)); save();
  client = mqtt.connect(summary.broker, { clientId: 'n14-manual-observer-' + crypto.randomBytes(6).toString('hex'),
    clean: true, reconnectPeriod: 5000, connectTimeout: 10000 });
  client.on('connect', () => {
    summary.connected = true; append('events.jsonl', { time: stamp(), event: 'mqtt_connected' });
    client.subscribe(ROOT + '/#', { qos: 1 }, (e, granted) => {
      summary.subscribed = !e && granted.every(g => g.qos !== 128); save();
      append('events.jsonl', { time: stamp(), event: 'mqtt_subscribed', error: e?.message, granted });
      console.log('MQTT connected/subscribed:', ROOT + '/#', 'READ ONLY');
    });
  });
  client.on('message', (topic, bytes, packet) => {
    let payload = null; try { payload = JSON.parse(bytes.toString('utf8')); } catch {}
    const row = { time: stamp(), topic, qos: packet.qos, retain: packet.retain, dup: packet.dup,
      raw: bytes.toString('utf8'), payload, expectedDevice: payload?.device_id === DEVICE };
    append('mqtt.jsonl', row); summary.counts[topic] = (summary.counts[topic] || 0) + 1;
    if (payload?.device_id === DEVICE) {
      if (topic === ROOT + '/telemetry' && !packet.retain) {
        summary.lastLiveTelemetry = row;
        if (summary.counts[topic] === 1) console.log('FIRST LIVE TELEMETRY', JSON.stringify(payload));
      }
      if (topic === ROOT + '/status') { summary.lastStatus = row; console.log('STATUS', JSON.stringify(row)); }
      if (topic === ROOT + '/ack') { summary.lastAck = row; console.log('ACK', JSON.stringify(row)); }
      if (topic.includes('/cmd/')) console.log('COMMAND', JSON.stringify(row));
    }
    save();
  });
  client.on('error', e => { append('events.jsonl', { time: stamp(), event: 'mqtt_error', error: e.message }); console.error('MQTT error:', e.message); });
  client.on('close', () => { summary.connected = false; save(); append('events.jsonl', { time: stamp(), event: 'mqtt_closed' }); });
  browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
  page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
  page.on('pageerror', e => append('events.jsonl', { time: stamp(), event: 'browser_error', error: e.message }));
  await page.goto('http://127.0.0.1:1880/dashboard/cnc'); await page.getByTestId('boost').waitFor();
  await snapshot();
  setInterval(snapshot, 1000);
  setInterval(() => { if (fs.existsSync(path.join(session, 'STOP'))) stop('requested by task'); }, 1000);
  setTimeout(() => stop('90 minute capture limit'), 90 * 60 * 1000);
  console.log('SESSION', session);
})().catch(e => { append('events.jsonl', { time: stamp(), event: 'fatal', error: e.stack }); summary.error = e.stack; save(); console.error(e); stop('fatal'); });
process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
