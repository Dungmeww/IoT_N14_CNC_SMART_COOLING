// Real Chrome regression check: load every editor node, not only the dashboard.
const fs = require('node:fs'); // Nạp node:fs để sử dụng fs.
const path = require('node:path'); // Nạp node:path để sử dụng path.
const assert = require('node:assert/strict'); // Nạp node:assert/strict để sử dụng assert.
const { chromium } = require('playwright'); // Nạp playwright để sử dụng chromium.
const cfg = require('../config.json'); // Nạp ../config.json để sử dụng cfg.
const diagnose = process.argv.includes('--diagnose'); // Khai báo diagnose để lưu danh sách có chuỗi "--diagnose".
const url = process.env.NODE_RED_URL || `http://127.0.0.1:${cfg.nodeRedPort}`; // Khai báo url để lưu NODE_RED_URL hoặc chuỗi có ghép dữ liệu.
const dir = path.resolve(__dirname, '../evidence', `editor-${Date.now()}`); // Khai báo thư mục để lưu kết quả path.resolve.
fs.mkdirSync(dir, { recursive: true }); // Tạo thư mục đầu ra cần dùng.
const report = { started: new Date().toISOString(), url, diagnose, errors: [], failures: [], tslibRequests: [], checks: [] }; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
(async () => { // Gọi callback để tiếp tục bước xử lý.
  let browser; // Khai báo browser cho bước xử lý sau.
  try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true }); // Cập nhật browser bằng kết quả chromium.launch.
    const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } }); // Khai báo page để lưu kết quả browser.newPage.
    page.on('pageerror', e => report.errors.push(e.message)); // Đăng ký xử lý sự kiện pageerror.
    page.on('response', r => { if (r.status() >= 400) report.failures.push({ url: r.url(), status: r.status(), contentType: r.headers()['content-type'] }); }); // Đăng ký xử lý sự kiện response.
    const cdp = await page.context().newCDPSession(page); // Khai báo cdp để lưu kết quả .newCDPSession.
    await cdp.send('Network.enable'); // Chờ hoàn tất: Gọi cdp.send để tiếp tục bước xử lý.
    cdp.on('Network.requestWillBeSent', e => { // Đăng ký xử lý sự kiện Network.requestWillBeSent.
      if (/\/tslib(?:\.es6)?\.js(?:\?|$)/.test(e.request.url)) report.tslibRequests.push({ url: e.request.url, initiator: { type: e.initiator.type, callFrames: e.initiator.stack?.callFrames.slice(0, 8) } }); // Chỉ xử lý nhánh này khi kết quả /\/tslib(?:\.es6)?\.js(?:\?|$)/.test.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    await page.goto(url, { waitUntil: 'domcontentloaded' }); // Chờ hoàn tất: Gọi page.goto để tiếp tục bước xử lý.
    if (diagnose) await page.waitForTimeout(12000); // Chỉ xử lý nhánh này khi diagnose.
    else await page.waitForFunction(() => { // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
      return window.RED?.nodes?.getType('mqtt in') && window.RED?.nodes?.getType('ui-template') && // Trả về kết quả window.RED.nodes.getType và kết quả window.RED.nodes.getType và độ dài dữ liệu lớn hơn 10 và không có hoặc không đúng kết quả .some cho nơi gọi.
        document.querySelectorAll('.red-ui-palette-node').length > 10 && // Tiếp tục đối chiếu độ dài dữ liệu lớn hơn 10.
        ![...document.querySelectorAll('body *')].some(e => e.children.length === 0 && /Loading Nodes\s*\d+\//.test(e.textContent) && e.getClientRects().length); // Kiểm tra không có hoặc không đúng kết quả .some.
    }, null, { timeout: 45000 }); // Cung cấp null cho cấu hình hoặc phép kiểm.
    report.editor = await page.evaluate(() => ({ // Cập nhật editor bằng kết quả page.evaluate.
      title: document.title, // Đặt trường title của đối tượng dữ liệu hoặc cấu hình.
      paletteNodes: document.querySelectorAll('.red-ui-palette-node').length, // Đặt trường paletteNodes của đối tượng dữ liệu hoặc cấu hình.
      mqttRegistered: !!window.RED?.nodes?.getType('mqtt in'), // Đặt trường mqttRegistered của đối tượng dữ liệu hoặc cấu hình.
      dashboardRegistered: !!window.RED?.nodes?.getType('ui-template'), // Đặt trường dashboardRegistered của đối tượng dữ liệu hoặc cấu hình.
      body: document.body.innerText.slice(0, 1600) // Đặt trường body của đối tượng dữ liệu hoặc cấu hình.
    })); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    report.nodeDefinitions = await page.request.get(`${url}/nodes`, { headers: { Accept: 'text/html' } }).then(r => r.text()).then(t => ({ bytes: Buffer.byteLength(t), hasTslibScript: /<script[^>]+src=["'](?:\.?\/)?tslib(?:\.es6)?\.js["']/i.test(t) })); // Cập nhật nodeDefinitions bằng kết quả .then.
    await page.screenshot({ path: path.join(dir, 'editor.png'), fullPage: true }); // Chờ hoàn tất: Gọi page.screenshot để tiếp tục bước xử lý.
    if (!diagnose) { // Chỉ xử lý nhánh này khi không có hoặc không đúng diagnose.
      assert.equal(report.nodeDefinitions.hasTslibScript, false); // Xác nhận hasTslibScript bằng sai.
      assert.deepEqual(report.tslibRequests, []); // Đối chiếu toàn bộ cấu trúc tslibRequests với danh sách 0 mục.
      assert.deepEqual(report.failures, []); // Đối chiếu toàn bộ cấu trúc failures với danh sách 0 mục.
      assert.deepEqual(report.errors, []); // Đối chiếu toàn bộ cấu trúc errors với danh sách 0 mục.
      assert.ok(report.editor.mqttRegistered && report.editor.dashboardRegistered); // Yêu cầu mqttRegistered và dashboardRegistered.
      report.checks.push('PASS actual Editor loads MQTT and FlowFuse node definitions and palette without Loading Nodes stall, failed HTTP resources or JavaScript errors'); // Lưu mục mới vào checks.
      report.checks.push('PASS /nodes contains no spurious tslib script and Chrome makes no tslib request'); // Lưu mục mới vào checks.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    report.result = diagnose ? 'DIAGNOSTIC_ONLY' : 'PASS'; // Cập nhật kết quả xử lý bằng giá trị tùy điều kiện.
  } catch (e) { report.result = 'FAIL'; report.error = e.stack; process.exitCode = 1; } // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  finally { // Tiếp tục: Gọi callback để tiếp tục bước xử lý.
    if (browser) await browser.close(); // Chỉ xử lý nhánh này khi browser.
    report.ended = new Date().toISOString(); // Cập nhật ended bằng kết quả .toISOString.
    fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2)); // Ghi dữ liệu vào tệp đã chọn.
    console.log(JSON.stringify({ directory: dir, ...report }, null, 2)); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
})(); // Hoàn tất các tham số của bước xử lý hiện tại.
