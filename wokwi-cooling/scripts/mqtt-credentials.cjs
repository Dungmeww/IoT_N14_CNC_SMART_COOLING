'use strict';
const path = require('node:path');
const {spawn} = require('node:child_process');
const {loadMqttProfile} = require('./mqtt-profile.cjs');
const inspect = Symbol.for('nodejs.util.inspect.custom');
const failure = () => Error('MQTT credential operation failed (details redacted)');

// Gọi provider DPAPI qua pipe private, không truyền secret trong tham số hay môi trường.
function readPrivatePipe(profile, role) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') return reject(failure());
    const executable = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    let child;
    try {
      child = spawn(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-File', path.join(__dirname, 'read-mqtt-dpapi.ps1')], {windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']});
    } catch { return reject(failure()); }
    const chunks = [], errors = [];
    let length = 0, errorLength = 0, failed = false;
    const stop = () => { failed = true; child.kill(); };
    const timer = setTimeout(stop, 20000);
    // Giới hạn lượng dữ liệu mật khẩu nhận vào bộ nhớ.
    child.stdout.on('data', chunk => {
      length += chunk.length;
      if (failed || length > 64) { chunk.fill(0); stop(); }
      else chunks.push(chunk);
    });
    child.stderr.on('data', chunk => {
      errorLength += chunk.length;
      if (failed || errorLength > 128) { chunk.fill(0); stop(); }
      else errors.push(chunk);
    });
    child.on('error', () => { failed = true; });
    child.stdin.on('error', stop);
    child.on('close', code => {
      clearTimeout(timer);
      let password;
      try {
        // Chỉ nhận kết quả đúng độ dài và provider thoát sạch.
        if (failed || code !== 0 || errorLength !== 0 || length !== 44) throw failure();
        password = Buffer.concat(chunks);
        // Byte validation avoids immutable plaintext strings in this provider.
        if (password[43] !== 61 || password.subarray(0, 43).some(b =>
          !((b >= 65 && b <= 90) || (b >= 97 && b <= 122) || (b >= 48 && b <= 57) || b === 43 || b === 47))) throw failure();
        resolve(password);
      } catch {
        password?.fill(0);
        reject(failure());
      } finally {
        chunks.forEach(chunk => chunk.fill(0));
        errors.forEach(chunk => chunk.fill(0));
      }
    });
    // No secret in arguments/environment/request; helper independently pins
    // this path to the Windows known folder and the requested role.
    // Chỉ gửi role và đường dẫn dự kiến; provider tự kiểm đường dẫn và DACL.
    child.stdin.end(JSON.stringify({schemaVersion: 1, role, path: profile.credentialFiles[role]}));
  });
}

// Use password (Buffer) only within consume; do not log/copy/cache it. The
// provider wipes its buffers after completion/rejection, not copies a consumer
// may create. No global cache and no direct read/CLI export.
// Chỉ cấp credential trong callback; không lưu mật khẩu vào log/cache.
async function withMqttCredential(profileName, role, consume) {
  let password;
  try {
    const profile = loadMqttProfile(profileName);
    if (!['esp32', 'server'].includes(role) || typeof consume !== 'function') throw failure();
    if (profile.name === 'hivemq') return await consume(null);
    password = await readPrivatePipe(profile, role);
    // ESP32 dùng cnc_esp32; server/runner dùng cnc_server.
    const username = role === 'esp32' ? profile.broker.esp32Username : profile.broker.serverUsername;
    const safe = () => ({username, has_password: true});
    // Che mật khẩu khi đối tượng được in log hoặc đổi sang JSON.
    const credential = Object.freeze(Object.defineProperties({}, {
      username: {value: username, enumerable: true},
      password: {value: password}, toJSON: {value: safe}, [inspect]: {value: safe}
    }));
    return await consume(credential);
  } catch { throw failure(); }
  // Xóa buffer mật khẩu do provider giữ khi callback kết thúc.
  finally { password?.fill(0); }
}

module.exports = {withMqttCredential};
