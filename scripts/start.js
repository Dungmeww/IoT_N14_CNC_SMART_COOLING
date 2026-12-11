const fs = require('fs'); // Nạp fs để sử dụng fs.
const net = require('net'); // Nạp net để sử dụng net.
const path = require('path'); // Nạp path để sử dụng path.
const { spawn } = require('child_process'); // Nạp child_process để sử dụng spawn.
const root = path.resolve(__dirname,'..'); // Khai báo thư mục gốc để lưu kết quả path.resolve.
const port = Number(process.env.CNC_PORT || 1880); // Khai báo cổng mạng để lưu kết quả Number.
const userDir = path.join(root,'runtime'); // Khai báo userDir để lưu kết quả path.join.
// Never replace an existing runtime flow or settings file on restart.
const server = net.createServer(); // Khai báo máy chủ để lưu kết quả net.createServer.
server.once('error', e => { console.error(`Không khởi chạy: cổng ${port} đang bận (${e.code}). Không dừng tiến trình khác. Đặt CNC_PORT nếu cần.`); process.exitCode=1; }); // Đăng ký xử lý sự kiện error.
server.listen(port,'127.0.0.1',()=>server.close(()=>{ // Gọi server.listen để tiếp tục bước xử lý.
  fs.mkdirSync(userDir,{recursive:true}); fs.mkdirSync(path.join(root,'logs'),{recursive:true}); // Tạo thư mục đầu ra cần dùng.
  if(!fs.existsSync(path.join(userDir,'flows.json'))) fs.copyFileSync(path.join(root,'exports/cnc-flow.json'),path.join(userDir,'flows.json')); // Chỉ xử lý nhánh này khi không có hoặc không đúng đường dẫn đã tồn tại.
  const child=spawn(process.execPath,[path.join(root,'node_modules/node-red/red.js'),'--userDir',userDir,'--settings',path.join(root,'settings.cjs'),'--port',String(port)],{cwd:root,stdio:'inherit',windowsHide:true}); // Khai báo tiến trình con để lưu kết quả spawn.
  fs.writeFileSync(path.join(userDir,'server.pid'),String(child.pid)); // Ghi dữ liệu vào tệp đã chọn.
  child.on('exit',code=>{process.exitCode=code || 0;}); // Đăng ký xử lý sự kiện exit.
  process.on('SIGINT',()=>child.kill('SIGINT')); // Đăng ký xử lý sự kiện SIGINT.
  process.on('SIGTERM',()=>child.kill('SIGTERM')); // Đăng ký xử lý sự kiện SIGTERM.
})); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
