'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const test = require('node:test'); // Nạp node:test để sử dụng test.
const assert = require('node:assert/strict'); // Nạp node:assert/strict để sử dụng assert.
const fs = require('node:fs'); // Nạp node:fs để sử dụng fs.
const path = require('node:path'); // Nạp node:path để sử dụng path.
const vm = require('node:vm'); // Nạp node:vm để sử dụng vm.
const {EventEmitter} = require('node:events'); // Nạp node:events để sử dụng EventEmitter.
const {PassThrough, Writable} = require('node:stream'); // Nạp node:stream để sử dụng PassThrough, Writable.
const {execFile, spawn} = require('node:child_process'); // Nạp node:child_process để sử dụng execFile, spawn.
const {promisify, inspect} = require('node:util'); // Nạp node:util để sử dụng promisify, inspect.
const {timingSafeEqual} = require('node:crypto'); // Nạp node:crypto để sử dụng timingSafeEqual.
const {withMqttCredential} = require('../scripts/mqtt-credentials.cjs'); // Nạp ../scripts/mqtt-credentials.cjs để sử dụng withMqttCredential.
const script = fs.readFileSync(path.join(__dirname, '../scripts/mqtt-credentials.cjs'), 'utf8'); // Khai báo script để lưu kết quả fs.readFileSync.
const redacted = 'MQTT credential operation failed (details redacted)'; // Khai báo redacted để lưu chuỗi "MQTT credential operation failed (d".
// Synthetic non-secret protocol bytes, never used for MQTT/account creation.
const sample = Buffer.from('A'.repeat(43) + '='); // Khai báo số đo cảm biến để lưu kết quả Buffer.from.

function isolated(mode = 'ok') { // Hàm isolated: xử lý isolated trong mô-đun hiện tại.
  const module = {exports: {}}, calls = []; // Khai báo mô-đun để lưu đối tượng dữ liệu; Khai báo calls để lưu danh sách 0 mục.
  vm.runInNewContext(script, { // Gọi vm.runInNewContext để tiếp tục bước xử lý.
    module, Buffer, __dirname: path.resolve(__dirname, '../scripts'), setTimeout, clearTimeout, // Đặt trường mô-đun của đối tượng dữ liệu hoặc cấu hình.
    process: {platform: 'win32', env: {SystemRoot: 'C:\\Windows'}}, // Đặt trường process của đối tượng dữ liệu hoặc cấu hình.
    require(id) { // Đặt trường require của đối tượng dữ liệu hoặc cấu hình.
      if (id === 'node:path') return path; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:path".
      if (id === './mqtt-profile.cjs') return {loadMqttProfile(name) { // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./mqtt-profile.cjs".
        if (!['hivemq', 'local'].includes(name)) throw Error('unsafe input'); // Chỉ xử lý nhánh này khi không có hoặc không đúng danh sách có tên mục.
        return {name, broker: {esp32Username: 'cnc_esp32', serverUsername: 'cnc_server'}, // Trả về đối tượng dữ liệu cho nơi gọi.
          credentialFiles: {esp32: 'C:\\private\\cnc_esp32.dpapi', server: 'C:\\private\\cnc_server.dpapi'}}; // Đặt trường credentialFiles của đối tượng dữ liệu hoặc cấu hình.
      }}; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      if (id === 'node:child_process') return {spawn(executable, args, options) { // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:child_process".
        const child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); // Khai báo tiến trình con để lưu kết quả EventEmitter.
        const call = {executable, args, options, input: '', killed: false}; calls.push(call); // Khai báo call để lưu đối tượng dữ liệu.
        child.kill = () => {call.killed = true;}; // Cập nhật kill bằng hàm xử lý.
        child.stdin = new Writable({write(chunk, encoding, next) {call.input += chunk.toString(); next();}}); // Cập nhật stdin bằng kết quả Writable.
        child.stdin.on('finish', () => queueMicrotask(() => { // Đăng ký xử lý sự kiện finish.
          if (mode === 'spawnError') child.emit('error', Error('sensitive native error')); // Chỉ xử lý nhánh này khi mode bằng chuỗi "spawnError".
          else if (mode === 'stderr') child.stderr.write(Buffer.from('sensitive native error')); // Chỉ xử lý nhánh này khi mode bằng chuỗi "stderr".
          else if (mode === 'badFormat') child.stdout.write(Buffer.alloc(44)); // Chỉ xử lý nhánh này khi mode bằng chuỗi "badFormat".
          else if (mode === 'overflow') child.stdout.write(Buffer.alloc(100)); // Chỉ xử lý nhánh này khi mode bằng chuỗi "overflow".
          else child.stdout.write(Buffer.from(sample)); // Gọi child.stdout.write để tiếp tục bước xử lý.
          child.emit('close', mode === 'stderr' ? 1 : 0); // Gọi child.emit để tiếp tục bước xử lý.
        })); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        return child; // Trả về tiến trình con cho nơi gọi.
      }}; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      throw Error('Unexpected dependency'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }, {filename: 'mqtt-credentials.cjs'}); // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
  return {api: module.exports, calls}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm isolated.

test('HiveMQ requests no credential or subprocess; unsupported profile/role fails closed', async () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const {api, calls} = isolated(); // Khai báo api, calls để lưu kết quả isolated.
  assert.equal(await api.withMqttCredential('hivemq', 'server', credential => credential === null), true); // Xác nhận kết quả api.withMqttCredential bằng đúng.
  for (const [name, role] of [['other', 'server'], ['local', 'admin'], ['local', 'nodeRedKey']]) { // Duyệt từng mục trong danh sách 3 mục để xử lý độc lập.
    await assert.rejects(api.withMqttCredential(name, role, () => {throw Error('must not call');}), {message: redacted}); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  assert.equal(calls.length, 0); // Xác nhận độ dài dữ liệu bằng 0.
}); // Kết thúc bài kiểm thử.

test('private transport carries only role/path in stdin and wipes after async consumption', async () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const {api, calls} = isolated(); let reference; // Khai báo api, calls để lưu kết quả isolated.
  await api.withMqttCredential('local', 'server', async credential => { // Chờ hoàn tất: Gọi api.withMqttCredential để tiếp tục bước xử lý.
    reference = credential.password; // Cập nhật reference bằng mật khẩu.
    await Promise.resolve(); // Chờ hoàn tất: Gọi Promise.resolve để tiếp tục bước xử lý.
    assert.ok(Buffer.isBuffer(reference) && reference.length === 44 && reference.some(b => b !== 0)); // Yêu cầu kết quả Buffer.isBuffer và độ dài dữ liệu bằng 44 và kết quả reference.some.
    assert.equal(credential.username, 'cnc_server'); // Xác nhận tên tài khoản bằng chuỗi "cnc_server".
    assert.equal(JSON.stringify(credential), '{"username":"cnc_server","has_password":true}'); // Xác nhận kết quả JSON.stringify bằng chuỗi "{\"username\":\"cnc_server\",\"has_passw".
    assert.ok(!inspect(credential).includes('AAAA')); // Yêu cầu không có hoặc không đúng danh sách có chuỗi "AAAA".
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  assert.ok(reference.every(b => b === 0)); // Yêu cầu kết quả reference.every.
  const call = calls[0]; // Khai báo call để lưu 0.
  assert.equal(call.options.windowsHide, true); // Xác nhận windowsHide bằng đúng.
  assert.equal(JSON.stringify(call.options.stdio), '["pipe","pipe","pipe"]'); // Xác nhận kết quả JSON.stringify bằng chuỗi "[\"pipe\",\"pipe\",\"pipe\"]".
  assert.ok(!JSON.stringify(call.args).includes('cnc_server.dpapi')); // Yêu cầu không có hoặc không đúng danh sách có chuỗi "cnc_server.dpapi".
  assert.equal(call.input, '{"schemaVersion":1,"role":"server","path":"C:\\\\private\\\\cnc_server.dpapi"}'); // Xác nhận input bằng chuỗi "{\"schemaVersion\":1,\"role\":\"server\",".
  assert.ok(!JSON.stringify(call).includes(sample.toString())); // Yêu cầu không có hoặc không đúng danh sách có kết quả sample.toString.
}); // Kết thúc bài kiểm thử.

test('consumer failure is redacted and its scoped buffer is wiped', async () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const {api} = isolated(); let reference; // Khai báo api để lưu kết quả isolated.
  await assert.rejects(api.withMqttCredential('local', 'esp32', credential => { // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
    reference = credential.password; // Cập nhật reference bằng mật khẩu.
    throw Error('consumer error with sensitive data'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
  }), {message: redacted}); // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
  assert.ok(reference.every(b => b === 0)); // Yêu cầu kết quả reference.every.
}); // Kết thúc bài kiểm thử.

test('native errors, unexpected stderr, malformed or excess output never reach consumer', async () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  for (const mode of ['spawnError', 'stderr', 'badFormat', 'overflow']) { // Duyệt từng mục trong danh sách 4 mục để xử lý độc lập.
    const {api, calls} = isolated(mode); let consumed = false; // Khai báo api, calls để lưu kết quả isolated.
    await assert.rejects(api.withMqttCredential('local', 'server', () => {consumed = true;}), {message: redacted}); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
    assert.equal(consumed, false); // Xác nhận consumed bằng sai.
    if (mode === 'overflow') assert.equal(calls[0].killed, true); // Chỉ xử lý nhánh này khi mode bằng chuỗi "overflow".
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
}); // Kết thúc bài kiểm thử.

test('Windows path/DACL gates reject wrong owner, broad rights, missing files and junctions; fixture cleaned', {skip: process.platform !== 'win32'}, async () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const executable = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'); // Khai báo đường dẫn chương trình thực thi để lưu kết quả path.join.
  // This script prints only counts/fixed diagnostics. No credential read here.
  let result; // Khai báo kết quả xử lý cho bước xử lý sau.
  try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    result = await promisify(execFile)(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', // Cập nhật kết quả xử lý bằng kết quả hàm xử lý.
      '-File', path.join(__dirname, 'mqtt-dpapi-checks.ps1')], {windowsHide: true, timeout: 20000}); // Cung cấp chuỗi "-File" cho cấu hình hoặc phép kiểm.
  } catch { assert.fail('Windows metadata checks failed (details redacted)'); } // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  assert.equal(result.stderr, ''); // Xác nhận stderr bằng chuỗi "".
  assert.equal(result.stdout.trim(), 'CHECKS_PASS:14;FIXTURE_REMOVED:True'); // Xác nhận kết quả result.stdout.trim bằng chuỗi "CHECKS_PASS:14;FIXTURE_REMOVED:True".
}); // Kết thúc bài kiểm thử.

test('real pipe entry rejects redirected paths, swapped roles and extra fields without secret output', {skip: process.platform !== 'win32'}, async () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const profile = require('../scripts/mqtt-profile.cjs').loadMqttProfile('local'); // Khai báo hồ sơ cấu hình để lưu kết quả .loadMqttProfile.
  const requests = [ // Khai báo requests để lưu danh sách 4 mục.
    [{schemaVersion: 1, role: 'server', path: profile.credentialFiles.esp32}, 'PATH_REJECTED'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
    [{schemaVersion: 1, role: 'esp32', path: path.join(__dirname, 'not-a-credential')}, 'PATH_REJECTED'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
    [{schemaVersion: 1, role: 'nodeRedKey', path: profile.credentialFiles.nodeRedKey}, 'INPUT_REJECTED'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
    [{schemaVersion: 1, role: 'server', path: profile.credentialFiles.server, password: 'test-only-marker'}, 'INPUT_REJECTED'] // Khai báo các mục dữ liệu dùng trong bước xử lý.
  ]; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  for (const [request, code] of requests) { // Duyệt từng mục trong requests để xử lý độc lập.
    const observed = await new Promise((resolve, reject) => { // Khai báo observed để lưu kết quả Promise.
      const executable = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'); // Khai báo đường dẫn chương trình thực thi để lưu kết quả path.join.
      const child = spawn(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', // Khai báo tiến trình con để lưu kết quả spawn.
        '-File', path.resolve(__dirname, '../scripts/read-mqtt-dpapi.ps1')], {windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']}); // Cung cấp chuỗi "-File" cho cấu hình hoặc phép kiểm.
      let stdoutBytes = 0, errorMatches = false; // Khai báo stdoutBytes để lưu 0; Khai báo errorMatches để lưu sai.
      const errors = []; // Khai báo errors để lưu danh sách 0 mục.
      const timer = setTimeout(() => child.kill(), 20000); // Khai báo bộ hẹn giờ để lưu kết quả setTimeout.
      child.stdout.on('data', chunk => {stdoutBytes += chunk.length; chunk.fill(0);}); // Đăng ký xử lý sự kiện data.
      child.stderr.on('data', chunk => errors.push(chunk)); // Đăng ký xử lý sự kiện data.
      child.on('error', () => {clearTimeout(timer); reject(Error('Pipe check failed (redacted)'));}); // Đăng ký xử lý sự kiện error.
      child.stdin.on('error', () => child.kill()); // Đăng ký xử lý sự kiện error.
      child.on('close', exitCode => { // Đăng ký xử lý sự kiện close.
        clearTimeout(timer); // Hủy bộ hẹn giờ không còn cần dùng.
        const joined = Buffer.concat(errors); // Khai báo joined để lưu kết quả Buffer.concat.
        errorMatches = joined.equals(Buffer.from('CNC_DPAPI_ERROR:' + code)); // Cập nhật errorMatches bằng kết quả joined.equals.
        joined.fill(0); errors.forEach(chunk => chunk.fill(0)); // Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
        resolve({exitCode, stdoutBytes, errorMatches}); // Gọi resolve để tiếp tục bước xử lý.
      }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      child.stdin.end(JSON.stringify(request)); // Kết thúc hoặc giải phóng stdin theo vòng đời phiên.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    assert.ok(observed.exitCode === 1 && observed.stdoutBytes === 0 && observed.errorMatches); // Yêu cầu exitCode bằng 1 và stdoutBytes bằng 0 và errorMatches.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
}); // Kết thúc bài kiểm thử.

// Opt in explicitly: ordinary HiveMQ tests must not require Local accounts.
test('existing ESP32/server DPAPI decrypt under current user, stay distinct and wipe on success/failure', {skip: process.platform !== 'win32' || process.env.CNC_DPAPI_LIVE_TEST !== '1'}, async () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const held = []; // Khai báo held để lưu danh sách 0 mục.
  await withMqttCredential('local', 'esp32', async esp32 => { // Chờ hoàn tất: Cấp thông tin đăng nhập trong phạm vi callback rồi xóa bộ đệm.
    held.push(esp32.password); // Lưu mục mới vào held.
    assert.equal(esp32.username, 'cnc_esp32'); // Xác nhận tên tài khoản bằng chuỗi "cnc_esp32".
    await withMqttCredential('local', 'server', server => { // Chờ hoàn tất: Cấp thông tin đăng nhập trong phạm vi callback rồi xóa bộ đệm.
      held.push(server.password); // Lưu mục mới vào held.
      assert.equal(server.username, 'cnc_server'); // Xác nhận tên tài khoản bằng chuỗi "cnc_server".
      assert.ok(esp32.password.length === 44 && server.password.length === 44); // Yêu cầu độ dài dữ liệu bằng 44 và độ dài dữ liệu bằng 44.
      assert.ok(!timingSafeEqual(esp32.password, server.password)); // Yêu cầu không có hoặc không đúng kết quả timingSafeEqual.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  assert.ok(held.length === 2 && held.every(buffer => buffer.every(b => b === 0))); // Yêu cầu độ dài dữ liệu bằng 2 và kết quả held.every.
  let failedBuffer; // Khai báo failedBuffer cho bước xử lý sau.
  await assert.rejects(withMqttCredential('local', 'server', credential => { // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
    failedBuffer = credential.password; // Cập nhật failedBuffer bằng mật khẩu.
    throw Error('test consumer rejection'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
  }), {message: redacted}); // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
  assert.ok(failedBuffer.every(b => b === 0)); // Yêu cầu kết quả failedBuffer.every.
}); // Kết thúc bài kiểm thử.
