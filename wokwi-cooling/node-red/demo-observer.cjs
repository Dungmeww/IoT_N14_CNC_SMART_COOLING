'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
// Local presentation only. Read the same cached view as CNC Monitor; never
// publish, dispatch a dashboard action, or change the Dashboard datastore.
const fs = require('node:fs'); // Nạp node:fs để sử dụng fs.
const path = require('node:path'); // Nạp node:path để sử dụng path.
const assets = path.join(__dirname, 'demo'); // Khai báo assets để lưu kết quả path.join.
// Chỉ phục vụ các file giao diện đã cho phép.
const files = new Map([ // Khai báo danh sách tệp để lưu kết quả Map.
  ['/cnc-demo', ['index.html', 'text/html; charset=utf-8']], // Khai báo các mục dữ liệu dùng trong bước xử lý.
  ['/cnc-demo/', ['index.html', 'text/html; charset=utf-8']], // Khai báo các mục dữ liệu dùng trong bước xử lý.
  ['/cnc-demo/app.js', ['app.js', 'text/javascript; charset=utf-8']], // Khai báo các mục dữ liệu dùng trong bước xử lý.
  ['/cnc-demo/model.js', ['model.js', 'text/javascript; charset=utf-8']], // Khai báo các mục dữ liệu dùng trong bước xử lý.
  ['/cnc-demo/machine.js', ['machine.js', 'text/javascript; charset=utf-8']], // Khai báo các mục dữ liệu dùng trong bước xử lý.
  ['/cnc-demo/style.css', ['style.css', 'text/css; charset=utf-8']] // Khai báo các mục dữ liệu dùng trong bước xử lý.
]); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
// Đọc cùng dữ liệu đang hiển thị trên CNC Monitor, không tạo số đo.
function readDashboardView() { // Hàm readDashboardView: xử lý readDashboardView trong mô-đun hiện tại.
  const dashboard = path.dirname(require.resolve('@flowfuse/node-red-dashboard/package.json')); // Khai báo dashboard để lưu kết quả path.dirname.
  const store = require(path.join(dashboard, 'nodes/store/data.js')); // Nạp mô-đun để sử dụng store.
  return store.has('wokwi_n14_dashboard') ? store.get('wokwi_n14_dashboard')?.payload : null; // Trả về giá trị tùy điều kiện cho nơi gọi.
} // Kết thúc hàm readDashboardView.
// Cấp trang demo và API xem dữ liệu, không có đường gửi lệnh.
function createDemoMiddleware(readView = readDashboardView) { // Hàm createDemoMiddleware: xử lý createDemoMiddleware trong mô-đun hiện tại.
  return function demoObserver(req, res, next) { // Trả về hàm xử lý cho nơi gọi.
    const route = new URL(req.url, 'http://127.0.0.1').pathname; // Khai báo route để lưu pathname.
    if (route !== '/cnc-demo' && !route.startsWith('/cnc-demo/')) return next(); // Chỉ xử lý nhánh này khi route khác chuỗi "/cnc-demo" và không có hoặc không đúng kết quả route.startsWith.
    res.setHeader('Cache-Control', 'no-store'); // Gọi res.setHeader để tiếp tục bước xử lý.
    res.setHeader('X-Content-Type-Options', 'nosniff'); // Gọi res.setHeader để tiếp tục bước xử lý.
    res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'"); // Gọi res.setHeader để tiếp tục bước xử lý.
    // Chỉ cho xem; từ chối yêu cầu thay đổi dữ liệu.
    if (!['GET', 'HEAD'].includes(req.method)) { // Chỉ xử lý nhánh này khi không có hoặc không đúng danh sách có method.
      res.setHeader('Allow', 'GET, HEAD'); // Gọi res.setHeader để tiếp tục bước xử lý.
      res.writeHead(405); return res.end(); // Gọi res.writeHead để tiếp tục bước xử lý.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    // Trả view hiện tại cùng thời gian máy chủ để giao diện kiểm độ mới.
    if (route === '/cnc-demo/state.json') { // Chỉ xử lý nhánh này khi route bằng chuỗi "/cnc-demo/state.json".
      try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
        const view = readView(); // Khai báo dữ liệu Monitor để lưu kết quả readView.
        // A missing/old cached view is never replaced by generated telemetry.
        const body = JSON.stringify({schema: 1, source: 'CNC_MONITOR', server_at: Date.now(), view: view || null}); // Khai báo body để lưu kết quả JSON.stringify.
        res.setHeader('Content-Type', 'application/json; charset=utf-8'); // Gọi res.setHeader để tiếp tục bước xử lý.
        res.writeHead(200); return res.end(req.method === 'HEAD' ? undefined : body); // Gọi res.writeHead để tiếp tục bước xử lý.
      } catch { // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
        res.writeHead(503); return res.end(); // Gọi res.writeHead để tiếp tục bước xử lý.
      } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    // Không đọc tệp tùy ý theo đường dẫn người dùng gửi.
    const file = files.get(route); // Khai báo đường dẫn tệp để lưu kết quả files.get.
    if (!file) { res.writeHead(404); return res.end(); } // Chỉ xử lý nhánh này khi không có hoặc không đúng đường dẫn tệp.
    fs.readFile(path.join(assets, file[0]), (error, data) => { // Đọc nội dung tệp từ đường dẫn đã chọn.
      if (error) { res.writeHead(503); return res.end(); } // Chỉ xử lý nhánh này khi thông tin lỗi.
      res.setHeader('Content-Type', file[1]); // Gọi res.setHeader để tiếp tục bước xử lý.
      res.writeHead(200); res.end(req.method === 'HEAD' ? undefined : data); // Gọi res.writeHead để tiếp tục bước xử lý.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc hàm createDemoMiddleware.
module.exports = {createDemoMiddleware, middleware: createDemoMiddleware()}; // Cập nhật exports bằng đối tượng dữ liệu.
