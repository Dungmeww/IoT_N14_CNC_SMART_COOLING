// Real Chrome regression check: load every editor node, not only the dashboard.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const cfg = require('../config.json');
const diagnose = process.argv.includes('--diagnose');
const url = process.env.NODE_RED_URL || `http://127.0.0.1:${cfg.nodeRedPort}`;
const dir = path.resolve(__dirname, '../evidence', `editor-${Date.now()}`);
fs.mkdirSync(dir, { recursive: true });
const report = { started: new Date().toISOString(), url, diagnose, errors: [], failures: [], tslibRequests: [], checks: [] };
(async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
    const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
    page.on('pageerror', e => report.errors.push(e.message));
    page.on('response', r => { if (r.status() >= 400) report.failures.push({ url: r.url(), status: r.status(), contentType: r.headers()['content-type'] }); });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    cdp.on('Network.requestWillBeSent', e => {
      if (/\/tslib(?:\.es6)?\.js(?:\?|$)/.test(e.request.url)) report.tslibRequests.push({ url: e.request.url, initiator: { type: e.initiator.type, callFrames: e.initiator.stack?.callFrames.slice(0, 8) } });
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    if (diagnose) await page.waitForTimeout(12000);
    else await page.waitForFunction(() => {
      return window.RED?.nodes?.getType('mqtt in') && window.RED?.nodes?.getType('ui-template') &&
        document.querySelectorAll('.red-ui-palette-node').length > 10 &&
        ![...document.querySelectorAll('body *')].some(e => e.children.length === 0 && /Loading Nodes\s*\d+\//.test(e.textContent) && e.getClientRects().length);
    }, null, { timeout: 45000 });
    report.editor = await page.evaluate(() => ({
      title: document.title,
      paletteNodes: document.querySelectorAll('.red-ui-palette-node').length,
      mqttRegistered: !!window.RED?.nodes?.getType('mqtt in'),
      dashboardRegistered: !!window.RED?.nodes?.getType('ui-template'),
      body: document.body.innerText.slice(0, 1600)
    }));
    report.nodeDefinitions = await page.request.get(`${url}/nodes`, { headers: { Accept: 'text/html' } }).then(r => r.text()).then(t => ({ bytes: Buffer.byteLength(t), hasTslibScript: /<script[^>]+src=["'](?:\.?\/)?tslib(?:\.es6)?\.js["']/i.test(t) }));
    await page.screenshot({ path: path.join(dir, 'editor.png'), fullPage: true });
    if (!diagnose) {
      assert.equal(report.nodeDefinitions.hasTslibScript, false);
      assert.deepEqual(report.tslibRequests, []);
      assert.deepEqual(report.failures, []);
      assert.deepEqual(report.errors, []);
      assert.ok(report.editor.mqttRegistered && report.editor.dashboardRegistered);
      report.checks.push('PASS actual Editor loads MQTT and FlowFuse node definitions and palette without Loading Nodes stall, failed HTTP resources or JavaScript errors');
      report.checks.push('PASS /nodes contains no spurious tslib script and Chrome makes no tslib request');
    }
    report.result = diagnose ? 'DIAGNOSTIC_ONLY' : 'PASS';
  } catch (e) { report.result = 'FAIL'; report.error = e.stack; process.exitCode = 1; }
  finally {
    if (browser) await browser.close();
    report.ended = new Date().toISOString();
    fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ directory: dir, ...report }, null, 2));
  }
})();
