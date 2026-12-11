'use strict'; // Kiểm tra chặt mã quản lý cửa sổ log tùy chọn.
const fs = require('node:fs'); // Tạo tệp báo sẵn sàng và tín hiệu đóng trong log riêng.
const path = require('node:path'); // Ghép đường dẫn công cụ Windows.
const {spawn} = require('node:child_process'); // Mở cửa sổ riêng, không khởi chạy thêm broker.
const cho = ms => new Promise(resolve => setTimeout(resolve, ms)); // Chờ ngắn để không khóa tiến trình chính.

async function moLogMosquitto({sessionDirectory, ownerPid = process.pid, nodeExecutable = process.execPath, spawnWindow = spawn, timeoutMs = 12000}) { // Mở một cửa sổ quan sát thuộc đúng phiên launcher.
  const directory = path.join(sessionDirectory, 'mosquitto-log'); // Giữ log quan sát trong phiên hiện tại.
  fs.mkdirSync(directory, {recursive: true}); // Kế thừa quyền thư mục log riêng hiện có.
  const readyFile = path.join(directory, 'ready.json'), stopFile = path.join(directory, 'stop.signal'); // Dùng hai tín hiệu riêng, không chứa mật khẩu.
  if (fs.existsSync(readyFile) || fs.existsSync(stopFile)) throw Error('Cửa sổ log đã được mở trong phiên này.'); // Ngăn tạo trùng hoặc tái dùng marker của cửa sổ cũ.
  const executable = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'); // Dùng Windows PowerShell có hỗ trợ Windows Forms.
  const args = ['-NoLogo', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-STA', '-File', path.join(__dirname, 'mosquitto-log-window.ps1'), '-NodeExecutable', nodeExecutable, '-SessionDirectory', sessionDirectory, '-OwnerPid', String(ownerPid)]; // Chỉ ẩn console PowerShell bằng tùy chọn của host, không ẩn biểu mẫu Windows Forms.
  const out = fs.openSync(path.join(directory, 'window.stdout.log'), 'wx'), err = fs.openSync(path.join(directory, 'window.stderr.log'), 'wx'); // Giữ lỗi cửa sổ trong thư mục riêng.
  let child; // Lưu đúng tiến trình cửa sổ để quản lý vòng đời.
  try { child = spawnWindow(executable, args, {windowsHide: false, stdio: ['ignore', out, err]}); } finally { fs.closeSync(out); fs.closeSync(err); } // Không truyền SW_HIDE của CreateProcess vì cờ đó có thể ẩn cả form đầu tiên.
  let daDong = false, loi; // Theo dõi thoát độc lập với các dịch vụ quan trọng.
  const closed = new Promise(resolve => { // Cho phép chờ cửa sổ đóng mà không dừng hệ thống.
    child.once('error', error => { loi = error; daDong = true; resolve(); }); // Ghi nhận lỗi mở cửa sổ thay vì để unhandled error.
    child.once('close', () => { daDong = true; resolve(); }); // Người dùng đóng log không phải lỗi của demo.
  }); // Kết thúc lời hứa báo đóng.
  async function dung() { // Chỉ đóng cửa sổ log thuộc phiên này.
    if (daDong) return; // Không gửi tín hiệu tới PID có thể đã được tái sử dụng.
    fs.writeFileSync(stopFile, 'stop\n'); // Cho form đóng và dọn bộ đọc MQTT trước.
    const han = Date.now() + 4000; // Giới hạn thời gian chờ dọn riêng cửa sổ.
    while (!daDong && Date.now() < han) await cho(50); // Chờ form xử lý yêu cầu đóng.
    if (!daDong) { child.kill(); await Promise.race([closed, cho(1000)]); } // Chỉ kết thúc tiến trình con do chính lần gọi này tạo khi form bị treo.
  } // Kết thúc hàm đóng riêng cửa sổ.
  try { // Chờ tín hiệu form thật sự hiển thị.
    const han = Date.now() + timeoutMs; // Giới hạn thời gian mở để không giữ demo mãi.
    while (!fs.existsSync(readyFile)) { // Chưa coi spawn thành công là form đã mở.
      if (daDong) throw Error(loi ? 'Không khởi chạy được cửa sổ log.' : 'Cửa sổ log đóng trước khi sẵn sàng.'); // Báo lỗi tùy chọn cho launcher.
      if (Date.now() >= han) throw Error('Cửa sổ log không báo sẵn sàng.'); // Cho hệ thống chính tiếp tục nếu giao diện lỗi.
      await cho(50); // Cho phép các sự kiện tiến trình con được xử lý.
    } // Kết thúc chờ form.
    return {pid: child.pid, directory, closed, stop: dung}; // Không gắn cửa sổ vào danh sách dịch vụ bắt buộc.
  } catch (error) { await dung(); throw error; } // Dọn cửa sổ mở dở trước khi báo lỗi.
} // Kết thúc mở log.
module.exports = {moLogMosquitto}; // Dùng cùng hàm trong launcher và kiểm thử vòng đời.
