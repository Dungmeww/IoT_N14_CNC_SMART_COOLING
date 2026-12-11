'use strict'; // Kiểm thử log tùy chọn mà không phát lệnh thật.
const test = require('node:test'); // Nạp bộ chạy kiểm thử của Node.
const assert = require('node:assert/strict'); // Đối chiếu điều kiện bắt buộc.
const fs = require('node:fs'); // Tạo marker sẵn sàng trong thư mục tạm của kiểm thử.
const path = require('node:path'); // Ghép đường dẫn đa nền tảng.
const os = require('node:os'); // Lấy thư mục tạm hệ điều hành.
const {EventEmitter} = require('node:events'); // Mô phỏng đúng sự kiện tiến trình con.
const {taoBoDocDong, dinhDangBanTin} = require('../scripts/mosquitto-log.cjs'); // Nạp bộ đọc không tự kết nối broker khi require.
const {moLogMosquitto} = require('../scripts/mosquitto-log-window.cjs'); // Kiểm tra vòng đời cửa sổ được launcher sử dụng thật.

test('ghép dòng và ký tự UTF-8 qua nhiều lần đọc, không in mảnh dòng', () => { // Mô phỏng broker flush ở giữa chữ tiếng Việt.
  const doc = taoBoDocDong(), bytes = Buffer.from('BOOST nhiệt độ\nACK ok\r\n'); // Chuẩn bị dữ liệu nhiều byte và hai kiểu xuống dòng.
  const a = bytes.indexOf(Buffer.from('ệ')) + 1; // Cắt giữa ký tự UTF-8 thay vì chỉ giữa hai từ.
  assert.deepEqual(doc(bytes.subarray(0, a)), []); // Chưa có dòng hoàn tất nên chưa được in.
  assert.deepEqual(doc(bytes.subarray(a)), ['BOOST nhiệt độ', 'ACK ok']); // Ghép đúng cả ký tự và dòng ACK.
}); // Kết thúc kiểm tra khối log.

test('lệnh, ACK từ chối và telemetry giữ mã thật và cờ retained', () => { // Không biến lệnh gửi hoặc ACK từ chối thành thành công giả.
  const tin = (suffix, d, retain) => dinhDangBanTin('cnc/x/' + suffix, Buffer.from(JSON.stringify(d)), retain); // Tạo payload giả chỉ trong bộ định dạng thuần.
  assert.match(tin('cmd/boost', {id: 'a', duration: 10, boot_id: 'b'}).text, /LỆNH NHẬN.*id=a/); // Chỉ nói broker nhận lệnh.
  assert.match(tin('ack', {id: 'a', accepted: false}).text, /id=a.*accepted=false/); // Giữ nguyên kết quả từ chối.
  assert.match(tin('telemetry', {last_command_id: 'a'}, true).text, /last_command_id=a.*retained/); // Không lẫn dữ liệu cũ với dữ liệu mới.
  assert.equal(dinhDangBanTin('x/ack', Buffer.from('null')), null); // Payload null không làm tiến trình lỗi.
  assert.equal(dinhDangBanTin('x/ack', Buffer.alloc(9000)), null); // Payload quá lớn được loại bỏ.
}); // Kết thúc kiểm tra diễn giải bản tin.

function taoPhien(t) { // Cấp thư mục riêng cho từng kiểm thử vòng đời.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cnc-mqtt-log-test-')); // Không chạm thư mục runtime thật.
  t.after(() => fs.rmSync(dir, {recursive: true, force: true})); // Chỉ xóa thư mục tạm được tạo ngay trong bài kiểm thử.
  return dir; // Trả đường dẫn cho mô phỏng cửa sổ.
} // Kết thúc cấp thư mục.

test('đóng log riêng không giết dịch vụ; stop gửi marker đúng phiên', async t => { // Mô phỏng form đóng theo tín hiệu riêng.
  const dir = taoPhien(t), child = new EventEmitter(); // Không tạo tiến trình Windows trong bài kiểm thử.
  child.pid = 12345; child.kill = () => assert.fail('Không được kill khi form đóng sạch'); // Dừng sạch phải dùng marker.
  let dong; // Giữ timer mô phỏng form.
  const handle = await moLogMosquitto({sessionDirectory: dir, spawnWindow(exe, args, options) { // Chạy cùng hàm thật với bộ spawn thay thế.
    assert.equal(options.windowsHide, false); // Không dùng SW_HIDE khiến Windows ẩn cả biểu mẫu đầu tiên.
    assert.equal(args[args.indexOf('-WindowStyle') + 1], 'Hidden'); // Ẩn riêng console bằng tùy chọn của PowerShell.
    assert.equal(args[args.indexOf('-SessionDirectory') + 1], dir); // Luôn dùng phiên đang khởi động, không lấy latest cũ.
    fs.writeFileSync(path.join(dir, 'mosquitto-log/ready.json'), '{}'); // Form mô phỏng báo đã hiển thị.
    dong = setInterval(() => { if (fs.existsSync(path.join(dir, 'mosquitto-log/stop.signal'))) { clearInterval(dong); child.emit('close', 0); } }, 5); // Form phản ứng với marker riêng.
    return child; // Trả đúng tiến trình sở hữu.
  }}); // Kết thúc mô phỏng spawn.
  t.after(() => clearInterval(dong)); // Không để timer kiểm thử tồn tại nếu đối chiếu thất bại.
  await handle.stop(); await handle.closed; // Chờ form đóng qua marker.
  assert.equal(handle.pid, 12345); // Giữ đúng PID con, không tìm hoặc giết broker theo tên.
  assert.ok(fs.existsSync(path.join(dir, 'mosquitto-log/stop.signal'))); // Đã yêu cầu đóng đúng phiên.
}); // Kết thúc kiểm tra đóng sạch.

test('người dùng đóng cửa sổ không phát tín hiệu dừng dịch vụ', async t => { // Đảm bảo cửa sổ chỉ là công cụ quan sát.
  const dir = taoPhien(t), child = new EventEmitter(); // Tạo tiến trình mô phỏng riêng.
  child.pid = 55; child.kill = () => assert.fail('Không kill tiến trình đã thoát'); // Bảo vệ PID có thể được tái sử dụng.
  const handle = await moLogMosquitto({sessionDirectory: dir, spawnWindow() { fs.writeFileSync(path.join(dir, 'mosquitto-log/ready.json'), '{}'); return child; }}); // Mô phỏng form sẵn sàng.
  child.emit('close', 0); await handle.closed; await handle.stop(); // Đóng bằng nút X trước khi launcher dừng.
  assert.equal(fs.existsSync(path.join(dir, 'mosquitto-log/stop.signal')), false); // Không cần gửi tín hiệu nào sau khi form đã đóng.
}); // Kết thúc kiểm tra nút đóng riêng.

test('cửa sổ không sẵn sàng được dọn và báo lỗi tùy chọn', async t => { // Ngăn cửa sổ treo giữ toàn bộ startup.
  const dir = taoPhien(t), child = new EventEmitter(); // Tạo form mô phỏng không báo ready.
  let timer; // Theo dõi yêu cầu đóng của helper.
  await assert.rejects(moLogMosquitto({sessionDirectory: dir, timeoutMs: 30, spawnWindow() { // Rút ngắn timeout chỉ cho kiểm thử.
    timer = setInterval(() => { if (fs.existsSync(path.join(dir, 'mosquitto-log/stop.signal'))) { clearInterval(timer); child.emit('close', 0); } }, 5); // Mô phỏng tiến trình đáp ứng yêu cầu dừng dù không hiển thị.
    return child; // Trả tiến trình được sở hữu.
  }}), /không báo sẵn sàng/); // Trả lỗi cho launcher tiếp tục các dịch vụ chính.
  clearInterval(timer); // Dọn timer mô phỏng.
}); // Kết thúc kiểm tra timeout.

test('startup chỉ mở log sau đăng nhập, hỗ trợ no-open và dọn log trước dịch vụ', () => { // Bảo vệ vị trí tích hợp trong supervisor thực tế.
  const ma = fs.readFileSync(path.join(__dirname, '../scripts/local-main.cjs'), 'utf8'); // Đọc mã launcher thật thay vì bản sao mô phỏng.
  const chapNhan = ma.indexOf("event('login.accepted')"), mo = ma.indexOf('dangMoLog = moLogMosquitto('), dichVu = ma.indexOf("red = service('start-node-red-local.cjs'"); // Lấy ba mốc của trình tự khởi động.
  assert.ok(chapNhan > 0 && chapNhan < mo && mo < dichVu); // Phải qua xác thực trước khi mở cửa sổ.
  assert.match(ma.slice(chapNhan, mo), /!args.includes\('--no-open'\)/); // Chế độ không giao diện không mở log.
  assert.ok(ma.indexOf('await cuaSoLog?.stop()') < ma.indexOf("await stopChild(runner)")); // Dọn cửa sổ trước khi dừng runner.
  assert.doesNotMatch(ma, /track\(.*moLogMosquitto/); // Không đưa cửa sổ vào nhóm dịch vụ lỗi là dừng máy.
}); // Kết thúc bảo vệ hợp đồng startup.
