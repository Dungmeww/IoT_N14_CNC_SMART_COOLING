'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const path = require('node:path'); // Nạp node:path để sử dụng path.
const {spawn} = require('node:child_process'); // Nạp node:child_process để sử dụng spawn.
const {loadMqttProfile} = require('./mqtt-profile.cjs'); // Nạp ./mqtt-profile.cjs để sử dụng loadMqttProfile.
const inspect = Symbol.for('nodejs.util.inspect.custom'); // Khai báo inspect để lưu kết quả Symbol.for.
const failure = () => Error('MQTT credential operation failed (details redacted)'); // Hàm failure: tạo lỗi đã giới hạn thông tin để không lộ dữ liệu riêng.

// Gọi provider DPAPI qua pipe private, không truyền secret trong tham số hay môi trường.
function readPrivatePipe(profile, role) { // Hàm readPrivatePipe: xử lý readPrivatePipe trong mô-đun hiện tại.
  return new Promise((resolve, reject) => { // Trả về kết quả Promise cho nơi gọi.
    if (process.platform !== 'win32') return reject(failure()); // Chỉ xử lý nhánh này khi platform khác chuỗi "win32".
    const executable = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'); // Khai báo đường dẫn chương trình thực thi để lưu kết quả path.join.
    let child; // Khai báo tiến trình con cho bước xử lý sau.
    try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
      child = spawn(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', // Cập nhật tiến trình con bằng kết quả spawn.
        '-File', path.join(__dirname, 'read-mqtt-dpapi.ps1')], {windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']}); // Cung cấp chuỗi "-File" cho cấu hình hoặc phép kiểm.
    } catch { return reject(failure()); } // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
    const chunks = [], errors = []; // Khai báo chunks để lưu danh sách 0 mục; Khai báo errors để lưu danh sách 0 mục.
    let length = 0, errorLength = 0, failed = false; // Khai báo độ dài dữ liệu để lưu 0; Khai báo errorLength để lưu 0; Khai báo failed để lưu sai.
    const stop = () => { failed = true; child.kill(); }; // Khai báo stop để lưu hàm xử lý.
    const timer = setTimeout(stop, 20000); // Khai báo bộ hẹn giờ để lưu kết quả setTimeout.
    // Giới hạn lượng dữ liệu mật khẩu nhận vào bộ nhớ.
    child.stdout.on('data', chunk => { // Đăng ký xử lý sự kiện data.
      length += chunk.length; // Cập nhật độ dài dữ liệu bằng độ dài dữ liệu.
      if (failed || length > 64) { chunk.fill(0); stop(); } // Chỉ xử lý nhánh này khi failed hoặc độ dài dữ liệu lớn hơn 64.
      else chunks.push(chunk); // Lưu mục mới vào chunks.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    child.stderr.on('data', chunk => { // Đăng ký xử lý sự kiện data.
      errorLength += chunk.length; // Cập nhật errorLength bằng độ dài dữ liệu.
      if (failed || errorLength > 128) { chunk.fill(0); stop(); } // Chỉ xử lý nhánh này khi failed hoặc errorLength lớn hơn 128.
      else errors.push(chunk); // Lưu mục mới vào errors.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    child.on('error', () => { failed = true; }); // Đăng ký xử lý sự kiện error.
    child.stdin.on('error', stop); // Đăng ký xử lý sự kiện error.
    child.on('close', code => { // Đăng ký xử lý sự kiện close.
      clearTimeout(timer); // Hủy bộ hẹn giờ không còn cần dùng.
      let password; // Khai báo mật khẩu cho bước xử lý sau.
      try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
        // Chỉ nhận kết quả đúng độ dài và provider thoát sạch.
        if (failed || code !== 0 || errorLength !== 0 || length !== 44) throw failure(); // Chỉ xử lý nhánh này khi failed hoặc mã kết quả hoặc mã nguồn khác 0 hoặc errorLength khác 0 hoặc độ dài dữ liệu khác 44.
        password = Buffer.concat(chunks); // Cập nhật mật khẩu bằng kết quả Buffer.concat.
        // Byte validation avoids immutable plaintext strings in this provider.
        if (password[43] !== 61 || password.subarray(0, 43).some(b => // Chỉ xử lý nhánh này khi 43 khác 61 hoặc kết quả .some.
          !((b >= 65 && b <= 90) || (b >= 97 && b <= 122) || (b >= 48 && b <= 57) || b === 43 || b === 47))) throw failure(); // Kiểm tra không có hoặc không đúng b ít nhất bằng 65 và b không vượt quá 90 hoặc b ít nhất bằng 97 và b không vượt quá 122 hoặc b ít nhất bằng 48 và b không vượt quá 57 hoặc b bằng 43 hoặc b bằng 47.
        resolve(password); // Gọi resolve để tiếp tục bước xử lý.
      } catch { // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
        password?.fill(0); // Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
        reject(failure()); // Gọi reject để tiếp tục bước xử lý.
      } finally { // Tiếp tục: Đăng ký xử lý sự kiện close.
        chunks.forEach(chunk => chunk.fill(0)); // Gọi chunks.forEach để tiếp tục bước xử lý.
        errors.forEach(chunk => chunk.fill(0)); // Gọi errors.forEach để tiếp tục bước xử lý.
      } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    // No secret in arguments/environment/request; helper independently pins
    // this path to the Windows known folder and the requested role.
    // Chỉ gửi role và đường dẫn dự kiến; provider tự kiểm đường dẫn và DACL.
    child.stdin.end(JSON.stringify({schemaVersion: 1, role, path: profile.credentialFiles[role]})); // Kết thúc hoặc giải phóng stdin theo vòng đời phiên.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc hàm readPrivatePipe.

// Use password (Buffer) only within consume; do not log/copy/cache it. The
// provider wipes its buffers after completion/rejection, not copies a consumer
// may create. No global cache and no direct read/CLI export.
// Chỉ cấp credential trong callback; không lưu mật khẩu vào log/cache.
async function withMqttCredential(profileName, role, consume) { // Hàm withMqttCredential: cấp thông tin đăng nhập trong phạm vi callback rồi xóa bộ đệm.
  let password; // Khai báo mật khẩu cho bước xử lý sau.
  try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    const profile = loadMqttProfile(profileName); // Khai báo hồ sơ cấu hình để lưu kết quả nạp cấu hình broker, thiết bị và thư mục theo profile.
    if (!['esp32', 'server'].includes(role) || typeof consume !== 'function') throw failure(); // Chỉ xử lý nhánh này khi không có hoặc không đúng danh sách có role hoặc kiểu dữ liệu của consume khác chuỗi "function".
    if (profile.name === 'hivemq') return await consume(null); // Chỉ xử lý nhánh này khi tên mục bằng chuỗi "hivemq".
    password = await readPrivatePipe(profile, role); // Cập nhật mật khẩu bằng kết quả readPrivatePipe.
    // ESP32 dùng cnc_esp32; server/runner dùng cnc_server.
    const username = role === 'esp32' ? profile.broker.esp32Username : profile.broker.serverUsername; // Khai báo tên tài khoản để lưu giá trị tùy điều kiện.
    const safe = () => ({username, has_password: true}); // Khai báo safe để lưu hàm xử lý.
    // Che mật khẩu khi đối tượng được in log hoặc đổi sang JSON.
    const credential = Object.freeze(Object.defineProperties({}, { // Khai báo thông tin đăng nhập để lưu kết quả Object.freeze.
      username: {value: username, enumerable: true}, // Đặt trường tên tài khoản của đối tượng dữ liệu hoặc cấu hình.
      password: {value: password}, toJSON: {value: safe}, [inspect]: {value: safe} // Đặt trường mật khẩu của đối tượng dữ liệu hoặc cấu hình.
    })); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    return await consume(credential); // Trả về kết quả consume cho nơi gọi.
  } catch { throw failure(); } // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  // Xóa buffer mật khẩu do provider giữ khi callback kết thúc.
  finally { password?.fill(0); } // Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
} // Kết thúc hàm withMqttCredential.

module.exports = {withMqttCredential}; // Cập nhật exports bằng đối tượng dữ liệu.
