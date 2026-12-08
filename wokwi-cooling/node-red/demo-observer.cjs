'use strict';
// Local presentation only. Read the same cached view as CNC Monitor; never
// publish, dispatch a dashboard action, or change the Dashboard datastore.
const fs = require('node:fs');
const path = require('node:path');
const assets = path.join(__dirname, 'demo');
// Chỉ phục vụ các file giao diện đã cho phép.
const files = new Map([
  ['/cnc-demo', ['index.html', 'text/html; charset=utf-8']],
  ['/cnc-demo/', ['index.html', 'text/html; charset=utf-8']],
  ['/cnc-demo/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/cnc-demo/model.js', ['model.js', 'text/javascript; charset=utf-8']],
  ['/cnc-demo/machine.js', ['machine.js', 'text/javascript; charset=utf-8']],
  ['/cnc-demo/style.css', ['style.css', 'text/css; charset=utf-8']]
]);
// Đọc cùng dữ liệu đang hiển thị trên CNC Monitor, không tạo số đo.
function readDashboardView() {
  const dashboard = path.dirname(require.resolve('@flowfuse/node-red-dashboard/package.json'));
  const store = require(path.join(dashboard, 'nodes/store/data.js'));
  return store.has('wokwi_n14_dashboard') ? store.get('wokwi_n14_dashboard')?.payload : null;
}
// Cấp trang demo và API xem dữ liệu, không có đường gửi lệnh.
function createDemoMiddleware(readView = readDashboardView) {
  return function demoObserver(req, res, next) {
    const route = new URL(req.url, 'http://127.0.0.1').pathname;
    if (route !== '/cnc-demo' && !route.startsWith('/cnc-demo/')) return next();
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'");
    // Chỉ cho xem; từ chối yêu cầu thay đổi dữ liệu.
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.setHeader('Allow', 'GET, HEAD');
      res.writeHead(405); return res.end();
    }
    // Trả view hiện tại cùng thời gian máy chủ để giao diện kiểm độ mới.
    if (route === '/cnc-demo/state.json') {
      try {
        const view = readView();
        // A missing/old cached view is never replaced by generated telemetry.
        const body = JSON.stringify({schema: 1, source: 'CNC_MONITOR', server_at: Date.now(), view: view || null});
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.writeHead(200); return res.end(req.method === 'HEAD' ? undefined : body);
      } catch {
        res.writeHead(503); return res.end();
      }
    }
    // Không đọc tệp tùy ý theo đường dẫn người dùng gửi.
    const file = files.get(route);
    if (!file) { res.writeHead(404); return res.end(); }
    fs.readFile(path.join(assets, file[0]), (error, data) => {
      if (error) { res.writeHead(503); return res.end(); }
      res.setHeader('Content-Type', file[1]);
      res.writeHead(200); res.end(req.method === 'HEAD' ? undefined : data);
    });
  };
}
module.exports = {createDemoMiddleware, middleware: createDemoMiddleware()};
