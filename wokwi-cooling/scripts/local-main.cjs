'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
// One Local entry point. Existing launchers own credentials, firmware and bridge logic.
const fs = require('node:fs'); // Nạp node:fs để sử dụng fs.
const path = require('node:path'); // Nạp node:path để sử dụng path.
const {randomBytes} = require('node:crypto'); // Nạp node:crypto để sử dụng randomBytes.
const {tmpdir} = require('node:os'); // Nạp node:os để sử dụng tmpdir.
const {fork, spawn, spawnSync, execFile} = require('node:child_process'); // Nạp node:child_process để sử dụng fork, spawn, spawnSync, execFile.
const {loadMqttProfile} = require('./mqtt-profile.cjs'); // Nạp ./mqtt-profile.cjs để sử dụng loadMqttProfile.
const {verifyBuild} = require('./read-vscode-serial.cjs'); // Nạp ./read-vscode-serial.cjs để sử dụng verifyBuild.
const {acquire, assertPortFree} = require('./ownership.cjs'); // Nạp ./ownership.cjs để sử dụng acquire, assertPortFree.
const {moLogMosquitto} = require('./mosquitto-log-window.cjs'); // Mở cửa sổ log riêng sau khi đăng nhập, không tạo thêm broker.
const root = path.resolve(__dirname, '../..'); // Khai báo thư mục gốc để lưu kết quả path.resolve.
const delay = ms => new Promise(resolve => setTimeout(resolve, ms)); // Hàm delay: chờ trong khoảng mili giây yêu cầu trước khi tiếp tục.

// The dialog performs a real MQTT CONNECT. Only its per-launch approval and exit
// permits startup; credentials stay in the dialog's existing private pipe.
// Chỉ cho mở hệ thống sau một lần đăng nhập MQTT thật thành công.
function authorizeLocalStart({dialogPath, signal, cancelDirectory = tmpdir(), spawnDialog = spawn}) { // Hàm authorizeLocalStart: xác thực đăng nhập MQTT thật trước khi mở hệ thống.
  return new Promise((resolve, reject) => { // Trả về kết quả Promise cho nơi gọi.
    if (signal?.aborted) { reject(Error('Login cancelled; system was not opened.')); return; } // Chỉ xử lý nhánh này khi aborted.
    const executable = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'); // Khai báo đường dẫn chương trình thực thi để lưu kết quả path.join.
    // Mã xác nhận riêng cho lần mở này, không phải mật khẩu.
    const approvalToken = randomBytes(16).toString('hex'); // Khai báo mã xác nhận riêng của lần đăng nhập để lưu kết quả .toString.
    const cancelFile = path.join(cancelDirectory, 'login-cancel-' + approvalToken + '.signal'); // Khai báo tệp báo hủy đăng nhập để lưu kết quả path.join.
    let dialog, cancelTimer, settled = false, approval = '', overflow = false, wroteCancel = false; // Khai báo tiến trình hộp đăng nhập cho bước xử lý sau; Khai báo hẹn giờ kết thúc đăng nhập cho bước xử lý sau; Khai báo cờ yêu cầu đã kết thúc để lưu sai; Khai báo kết quả cho phép khởi động để lưu chuỗi ""; Khai báo cờ dữ liệu…
    const finish = (error) => { // Khai báo finish để lưu hàm xử lý.
      if (settled) return; // Chỉ xử lý nhánh này khi cờ yêu cầu đã kết thúc.
      settled = true; clearTimeout(cancelTimer); // Cập nhật cờ yêu cầu đã kết thúc bằng đúng.
      signal?.removeEventListener('abort', cancel); // Gọi signal.removeEventListener để tiếp tục bước xử lý.
      if (wroteCancel) { try { fs.unlinkSync(cancelFile); } catch (_) {} } // Chỉ xử lý nhánh này khi cờ đã gửi tín hiệu hủy.
      if (error) reject(error); else resolve(); // Chỉ xử lý nhánh này khi thông tin lỗi.
    }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    const cancel = () => { // Khai báo cancel để lưu hàm xử lý.
      try { fs.writeFileSync(cancelFile, 'cancel', {flag: 'wx'}); wroteCancel = true; } catch (_) {} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
      cancelTimer = setTimeout(() => { // Cập nhật hẹn giờ kết thúc đăng nhập bằng kết quả setTimeout.
        if (!settled) { // Chỉ xử lý nhánh này khi không có hoặc không đúng cờ yêu cầu đã kết thúc.
          // Only our own still-live login dialog and its temporary auth client.
          spawnSync('taskkill.exe', ['/PID', String(dialog.pid), '/T', '/F'], {windowsHide: true, stdio: 'ignore'}); // Chạy tiến trình con với tham số và giới hạn đã chọn.
        } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      }, 5000); // Cung cấp 5000 cho cấu hình hoặc phép kiểm.
    }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
      // Mở hộp đăng nhập; mật khẩu đi qua kênh private của hộp thoại.
      dialog = spawnDialog(executable, ['-NoLogo', '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', // Cập nhật tiến trình hộp đăng nhập bằng kết quả spawnDialog.
        '-File', dialogPath, '-AuthorizeLaunch', '-ApprovalToken', approvalToken, '-CancelFile', cancelFile], { // Cung cấp chuỗi "-File" cho cấu hình hoặc phép kiểm.
        windowsHide: false, stdio: ['ignore', 'pipe', 'ignore'], cwd: root // Đặt trường windowsHide của đối tượng dữ liệu hoặc cấu hình.
      }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      dialog.stdout.on('data', bytes => { // Đăng ký xử lý sự kiện data.
        if (overflow) return; // Chỉ xử lý nhánh này khi cờ dữ liệu phản hồi quá giới hạn.
        if (approval.length + bytes.length > 128) { overflow = true; approval = ''; } // Chỉ xử lý nhánh này khi độ dài dữ liệu cộng độ dài dữ liệu lớn hơn 128.
        else approval += bytes.toString('ascii'); // Cập nhật kết quả cho phép khởi động bằng kết quả bytes.toString.
      }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      dialog.once('error', () => finish(Error('Cannot open login window; system was not opened.'))); // Đăng ký xử lý sự kiện error.
      dialog.once('close', (code, stoppedBy) => finish( // Đăng ký xử lý sự kiện close.
        !signal?.aborted && code === 0 && !stoppedBy && !overflow && // Chọn giá trị theo điều kiện không có hoặc không đúng aborted và mã kết quả hoặc mã nguồn bằng 0 và không có hoặc không đúng stoppedBy và không có hoặc không đúng cờ dữ liệu phản hồi quá giới hạn và kết quả approval.trim bằng…
          approval.trim() === 'CNC_LOCAL_AUTHORIZED:' + approvalToken // Tiếp tục đối chiếu kết quả approval.trim bằng chuỗi "CNC_LOCAL_AUTHORIZED:" cộng mã xác nhận riêng của lần đăng nhập.
          ? null : Error('Login cancelled or unavailable; system was not opened.'))); // Cung cấp null cho cấu hình hoặc phép kiểm.
      signal?.addEventListener('abort', cancel, {once: true}); // Gọi signal.addEventListener để tiếp tục bước xử lý.
      if (signal?.aborted) cancel(); // Chỉ xử lý nhánh này khi aborted.
    } catch (_) { finish(Error('Cannot open login window; system was not opened.')); } // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc hàm authorizeLocalStart.

// Kiểm cổng IPv4/IPv6 đang nghe, không dừng tiến trình đang chiếm cổng.
async function portFree(port) { // Hàm portFree: xử lý portFree trong mô-đun hiện tại.
  if (process.platform === 'win32') { // Chỉ xử lý nhánh này khi platform bằng chuỗi "win32".
    // A bind probe can coexist with Wokwi's IPv6 listener on Windows. Query the
    // actual IPv4/IPv6 listener table; never attach a second RFC2217 reader.
    return new Promise((resolve, reject) => { // Trả về kết quả Promise cho nơi gọi.
      const ps = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'); // Khai báo ps để lưu kết quả path.join.
      const command = '$ErrorActionPreference="Stop"; @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object LocalPort -eq ' + port + ').Count'; // Khai báo command để lưu chuỗi "$ErrorActionPreference=\"Stop\"; @(Ge" cộng cổng mạng cộng chuỗi ").Count".
      execFile(ps, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', command], // Chạy tiến trình con với tham số và giới hạn đã chọn.
        {windowsHide: true, timeout: 10000, encoding: 'utf8'}, (error, stdout) => { // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
          if (error || !/^\d+\s*$/.test(stdout)) reject(Error('Cannot verify listening ports; no other process was stopped.')); // Chỉ xử lý nhánh này khi thông tin lỗi hoặc không có hoặc không đúng kết quả /^\d+\s*$/.test.
          else resolve(Number(stdout.trim()) === 0); // Gọi resolve để tiếp tục bước xử lý.
        }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  try { await assertPortFree(port); return true; } catch { return false; } // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
} // Kết thúc hàm portFree.

function prepareLocalEditor(runtimeDir, firmware) { // Hàm prepareLocalEditor: chuẩn bị workspace có firmware Local và đầy đủ thư mục IoT-CNC.
  const workspaceFile = path.join(runtimeDir, 'firmware.code-workspace'); // Khai báo workspaceFile để lưu kết quả path.join.
  fs.writeFileSync(workspaceFile, JSON.stringify({ // Ghi dữ liệu vào tệp đã chọn.
    // Wokwi finds the pinned Local configuration at the first folder root.
    folders: [{name: 'Wokwi Local', path: firmware}, {name: 'IoT-CNC', path: root}], // Đặt trường folders của đối tượng dữ liệu hoặc cấu hình.
    settings: { // Đặt trường settings của đối tượng dữ liệu hoặc cấu hình.
      // Keep the native helper's title check and full wokwi.toml path check.
      'window.title': '${activeEditorShort} - IoT-CNC Local - firmware - ${appName}' // Đặt trường window.title của đối tượng dữ liệu hoặc cấu hình.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }, null, 2) + '\n'); // Cung cấp null cho cấu hình hoặc phép kiểm.
  const files = [path.join(root, 'wokwi-cooling', 'firmware', 'sketch.ino'), path.join(firmware, 'wokwi.toml')]; // Khai báo danh sách tệp để lưu danh sách 2 mục.
  return {workspaceFile, files}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm prepareLocalEditor.

// Điểm khởi động chung cho broker, Node-RED và bridge Wokwi.
async function main(args = process.argv.slice(2)) { // Hàm main: điều phối quá trình khởi động, chạy và dừng hệ thống.
  if (process.platform !== 'win32') throw Error('Local demo requires Windows.'); // Chỉ xử lý nhánh này khi platform khác chuỗi "win32".
  if (args.some(arg => !['--no-open', '--login'].includes(arg))) throw Error('Usage: local-main.cjs [--no-open] [--login]'); // Chỉ xử lý nhánh này khi kết quả args.some.
  // Đọc profile Local; giữ đường dẫn private ngoài repository.
  const profile = loadMqttProfile('local'); // Khai báo hồ sơ cấu hình để lưu kết quả nạp cấu hình broker, thiết bị và thư mục theo profile.
  const selection = require('../profiles/local-main.json'); // Nạp ../profiles/local-main.json để sử dụng selection.
  if (selection.schemaVersion !== 1 || selection.profile !== 'local') throw Error('Invalid Local main selection.'); // Chỉ xử lý nhánh này khi phiên bản định dạng khác 1 hoặc hồ sơ cấu hình khác chuỗi "local".
  if (!fs.existsSync(profile.paths.logsDir)) throw Error('Prepare the existing Local profile first.'); // Chỉ xử lý nhánh này khi không có hoặc không đúng đường dẫn đã tồn tại.
  // Tạo thư mục log riêng cho lần chạy này.
  const directory = path.join(profile.paths.logsDir, 'local-main', new Date().toISOString().replace(/[-:.]/g, '')); // Khai báo thư mục để lưu kết quả path.join.
  fs.mkdirSync(directory, {recursive: true}); // Inherits the existing private user+SYSTEM ACL. | Tạo thư mục đầu ra cần dùng.
  const report = {started: new Date().toISOString(), pid: process.pid, profile: 'local', // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
    status: 'STARTING', directory, children: [], forcedKill: false}; // Đặt trường kết quả trạng thái của đối tượng dữ liệu hoặc cấu hình.
  const save = () => fs.writeFileSync(path.join(directory, 'session.json'), JSON.stringify(report, null, 2) + '\n'); // Khai báo save để lưu hàm xử lý.
  const event = (type, extra = {}) => fs.appendFileSync(path.join(directory, 'lifecycle.jsonl'), // Khai báo event để lưu hàm xử lý.
    JSON.stringify({at: new Date().toISOString(), type, ...extra}) + '\n'); // Tiếp tục đối chiếu kết quả JSON.stringify cộng chuỗi "\n".
  let release, broker, red, runner, closing = false, stopping, fatal, ready = false; // Khai báo hàm trả khóa sở hữu cho bước xử lý sau; Khai báo broker MQTT cho bước xử lý sau; Khai báo red cho bước xử lý sau; Khai báo runner cho bước xử lý sau; Khai báo cờ đang dừng để lưu sai; Khai báo stopping cho bước xử lý…
  const loginAbort = new AbortController(); // Khai báo loginAbort để lưu kết quả AbortController.
  let loginPending; // Khai báo loginPending cho bước xử lý sau.
  let cuaSoLog, dangMoLog; // Quản lý cửa sổ quan sát riêng, không coi việc đóng log là lỗi dịch vụ.
  let endSession; // Khai báo endSession cho bước xử lý sau.
  const ended = new Promise(resolve => { endSession = resolve; }); // Khai báo ended để lưu kết quả Promise.
  const wait = async (predicate, timeout, label) => { // Khai báo wait để lưu hàm xử lý.
    const deadline = Date.now() + timeout; // Khai báo hạn chờ để lưu kết quả Date.now cộng thời gian chờ tối đa.
    while (!await predicate()) { // Tiếp tục vòng lặp khi không có hoặc không đúng kết quả predicate.
      if (closing) throw Error('Startup cancelled.'); // Chỉ xử lý nhánh này khi cờ đang dừng.
      if (fatal) throw fatal; // Chỉ xử lý nhánh này khi fatal.
      if (Date.now() >= deadline) throw Error('Timed out: ' + label); // Chỉ xử lý nhánh này khi kết quả Date.now ít nhất bằng hạn chờ.
      await delay(250); // Chờ hoàn tất: Chờ theo khoảng thời gian đã chỉ định.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    if (closing) throw Error('Startup cancelled.'); // Chỉ xử lý nhánh này khi cờ đang dừng.
    if (fatal) throw fatal; // Chỉ xử lý nhánh này khi fatal.
  }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  // Theo dõi PID, mã thoát và log private của từng tiến trình con.
  function track(child, name) { // Hàm track: xử lý track trong mô-đun hiện tại.
    const entry = {name, pid: child.pid}; // Khai báo entry để lưu đối tượng dữ liệu.
    report.children.push(entry); // Lưu mục mới vào children.
    child.entry = entry; // Cập nhật entry bằng entry.
    const stdout = path.join(directory, name + '.stdout.log'); // Khai báo stdout để lưu kết quả path.join.
    const stderr = path.join(directory, name + '.stderr.log'); // Khai báo stderr để lưu kết quả path.join.
    fs.writeFileSync(stdout, '', {flag: 'wx'}); fs.writeFileSync(stderr, '', {flag: 'wx'}); // Ghi dữ liệu vào tệp đã chọn.
    child.stdout?.on('data', bytes => fs.appendFileSync(stdout, bytes)); // Đăng ký xử lý sự kiện data.
    child.stderr?.on('data', bytes => fs.appendFileSync(stderr, bytes)); // Đăng ký xử lý sự kiện data.
    child.closed = new Promise(resolve => child.once('close', (code, signal) => { // Cập nhật cờ đã đóng bằng kết quả Promise.
      Object.assign(entry, {exitCode: code, signal, finished: new Date().toISOString()}); // Gọi Object.assign để tiếp tục bước xử lý.
      save(); event('child.closed', {name, code, signal}); resolve(code); // Gọi save để tiếp tục bước xử lý.
      if (!closing) { // Chỉ xử lý nhánh này khi không có hoặc không đúng cờ đang dừng.
        fatal = Error(name + ' exited; inspect private logs.'); // Cập nhật fatal bằng kết quả Error.
        if (ready) { process.exitCode = 1; void stop('child exited'); } // Chỉ xử lý nhánh này khi tín hiệu đã sẵn sàng.
      } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    })); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    child.once('error', () => { // Đăng ký xử lý sự kiện error.
      fatal = Error(name + ' could not start; inspect private logs.'); // Cập nhật fatal bằng kết quả Error.
      if (ready && !closing) { process.exitCode = 1; void stop('child error'); } // Chỉ xử lý nhánh này khi tín hiệu đã sẵn sàng và không có hoặc không đúng cờ đang dừng.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    save(); return child; // Gọi save để tiếp tục bước xử lý.
  } // Kết thúc hàm track.
  // Chạy launcher con qua Node và trao đổi trạng thái bằng IPC.
  function service(script, name, scriptArgs = []) { // Hàm service: xử lý service trong mô-đun hiện tại.
    const env = {...process.env}; // Khai báo môi trường tiến trình để lưu đối tượng dữ liệu.
    // Bỏ tùy chọn debug có thể làm thay đổi tiến trình hoặc lộ thông tin.
    for (const key of Object.keys(env)) if (/^(DEBUG|NODE_DEBUG|NODE_OPTIONS)$/i.test(key)) delete env[key]; // Duyệt từng mục trong kết quả Object.keys để xử lý độc lập.
    const child = track(fork(path.join(__dirname, script), scriptArgs, { // Khai báo tiến trình con để lưu kết quả track.
      cwd: root, env, silent: true, windowsHide: true, detached: true // Đặt trường cwd của đối tượng dữ liệu hoặc cấu hình.
    }), name); // Sử dụng tên mục cho biểu thức đang xử lý.
    child.on('message', message => { // Đăng ký xử lý sự kiện message.
      if (name === 'node-red' && message.type === 'ready') { // Chỉ xử lý nhánh này khi tên mục bằng chuỗi "node-red" và type bằng chuỗi "ready".
        entryReady(child, message); report.nodeRedPid = message.nodeRedPid; // Gọi entryReady để tiếp tục bước xử lý.
      } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      if (name === 'runner' && message.type === 'vscode-waiting') { // Chỉ xử lý nhánh này khi tên mục bằng chuỗi "runner" và type bằng chuỗi "vscode-waiting".
        child.entry.waiting = true; report.runnerDirectory = message.directory; // Cập nhật waiting bằng đúng.
      } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      if (name === 'runner' && message.type === 'vscode-ready') { // Chỉ xử lý nhánh này khi tên mục bằng chuỗi "runner" và type bằng chuỗi "vscode-ready".
        entryReady(child, message); report.boot = message.boot; // Gọi entryReady để tiếp tục bước xử lý.
      } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      save(); // Gọi save để tiếp tục bước xử lý.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    return child; // Trả về tiến trình con cho nơi gọi.
  } // Kết thúc hàm service.
  function entryReady(child) { child.entry.ready = true; } // Hàm entryReady: xử lý entryReady trong mô-đun hiện tại.
  // Yêu cầu tiến trình con dừng và chờ kết thúc trong thời hạn có sẵn.
  async function stopChild(child) { // Hàm stopChild: xử lý stopChild trong mô-đun hiện tại.
    if (!child || child.entry.exitCode !== undefined) return; // Chỉ xử lý nhánh này khi không có hoặc không đúng tiến trình con hoặc exitCode khác undefined.
    if (child.connected) child.send('shutdown', () => {}); // Chỉ xử lý nhánh này khi cờ đã kết nối.
    let timer; // Khai báo bộ hẹn giờ cho bước xử lý sau.
    const result = await Promise.race([child.closed, new Promise(resolve => { timer = setTimeout(() => resolve('timeout'), 22000); })]); // Khai báo kết quả xử lý để lưu kết quả Promise.race.
    clearTimeout(timer); // Hủy bộ hẹn giờ không còn cần dùng.
    if (result === 'timeout') { // Chỉ xử lý nhánh này khi kết quả xử lý bằng chuỗi "timeout".
      report.forcedKill = true; process.exitCode = 1; // Cập nhật forcedKill bằng đúng.
      event('child.shutdown.timeout', {name: child.entry.name, pid: child.pid}); // Gọi event để tiếp tục bước xử lý.
      // Only this launcher's still-live child tree, never unrelated Node/VS Code/Chrome.
      spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {windowsHide: true, stdio: 'ignore'}); // Chạy tiến trình con với tham số và giới hạn đã chọn.
      await child.closed; // Chờ hoàn tất: Sử dụng cờ đã đóng cho biểu thức đang xử lý.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  } // Kết thúc hàm stopChild.
  // Chỉ thực hiện một lần chuỗi shutdown dù có nhiều tín hiệu dừng.
  async function stop(reason) { // Hàm stop: dừng đúng các tiến trình thuộc phiên hiện tại.
    if (stopping) return stopping; // Chỉ xử lý nhánh này khi stopping.
    closing = true; // Cập nhật cờ đang dừng bằng đúng.
    stopping = (async () => { // Cập nhật stopping bằng kết quả .catch.
      report.status = 'STOPPING'; report.stopReason = reason; save(); event('stop.begin', {reason}); // Cập nhật kết quả trạng thái bằng chuỗi "STOPPING".
      try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
        loginAbort.abort(); // Gọi loginAbort.abort để tiếp tục bước xử lý.
        await loginPending?.catch(() => {}); // Chờ hoàn tất: Chỉ gọi phương thức nếu đối tượng tùy chọn còn tồn tại.
        await dangMoLog?.catch(() => {}); await cuaSoLog?.stop(); // Đóng bộ quan sát của phiên trước khi dừng dịch vụ, không động tới cửa sổ khác.
        // Dừng bridge trước để thu hồi quyền ghi ds1.
        await stopChild(runner); event('runner.stopped'); // Chờ hoàn tất: Gọi stopChild để tiếp tục bước xử lý.
        // Chờ người dùng Stop/đóng Wokwi và cổng Serial 4000 được giải phóng.
        if (runner && !await portFree(profile.serial.port)) { // Chỉ xử lý nhánh này khi runner và không có hoặc không đúng kết quả portFree.
          console.log('Runner da dung. Hay Stop simulation va dong rieng tab Wokwi trong VS Code.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
          console.log('Dang cho cong Serial 4000 dong; chua dung Node-RED/broker.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
          const deadline = Date.now() + 300000; // Khai báo hạn chờ để lưu kết quả Date.now cộng 300000.
          while (!await portFree(profile.serial.port) && Date.now() < deadline) await delay(500); // Tiếp tục vòng lặp khi không có hoặc không đúng kết quả portFree và kết quả Date.now nhỏ hơn hạn chờ.
          report.wokwiStopped = await portFree(profile.serial.port); // Cập nhật wokwiStopped bằng kết quả portFree.
          if (!report.wokwiStopped) { process.exitCode = 1; report.wokwiStopTimeout = true; } // Chỉ xử lý nhánh này khi không có hoặc không đúng wokwiStopped.
        } else report.wokwiStopped = true; // Cập nhật wokwiStopped bằng đúng.
        event('wokwi.stop.checked', {stopped: report.wokwiStopped}); // Gọi event để tiếp tục bước xử lý.
      } finally { // Tiếp tục: Gọi callback để tiếp tục bước xử lý.
        // Sau Wokwi mới dừng Node-RED, rồi đến broker của phiên.
        try { await stopChild(red); event('node-red.stopped'); } // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
        finally { // Tiếp tục: Gọi callback để tiếp tục bước xử lý.
          if (broker && broker.entry.exitCode === undefined) { // Chỉ xử lý nhánh này khi broker MQTT và exitCode bằng undefined.
            // Gửi yêu cầu shutdown đến đúng PID Mosquitto do launcher tạo.
            const signal = spawnSync(path.join(path.dirname(report.brokerExecutable), 'mosquitto_signal.exe'), // Khai báo tín hiệu hủy để lưu kết quả spawnSync.
              ['-p', String(broker.pid), 'shutdown'], {windowsHide: true, stdio: 'ignore', timeout: 10000}); // Khai báo các mục dữ liệu dùng trong bước xử lý.
            report.brokerSignalExitCode = signal.status; // Cập nhật brokerSignalExitCode bằng kết quả trạng thái.
            let timer; // Khai báo bộ hẹn giờ cho bước xử lý sau.
            const exited = await Promise.race([broker.closed, new Promise(resolve => { timer = setTimeout(() => resolve('timeout'), 10000); })]); // Khai báo exited để lưu kết quả Promise.race.
            clearTimeout(timer); // Hủy bộ hẹn giờ không còn cần dùng.
            if (exited === 'timeout') { report.forcedKill = true; process.exitCode = 1; broker.kill(); await broker.closed; } // Chỉ xử lý nhánh này khi exited bằng chuỗi "timeout".
          } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
          event('broker.stopped'); // Gọi event để tiếp tục bước xử lý.
          // Kiểm lại ba cổng sau dừng; không coi dừng sạch khi còn cổng bận.
          report.portsReleased = report.children.length ? await Promise.all([profile.nodeRed.port, profile.broker.port, profile.serial.port].map(portFree)) : null; // Cập nhật portsReleased bằng giá trị tùy điều kiện.
          if (report.portsReleased?.some(value => !value)) process.exitCode = 1; // Chỉ xử lý nhánh này khi kết quả report.portsReleased.some.
          if (report.children.some(child => child.exitCode !== 0)) process.exitCode = 1; // Chỉ xử lý nhánh này khi kết quả report.children.some.
          release?.(); // Gọi release để tiếp tục bước xử lý.
          report.finished = new Date().toISOString(); // Cập nhật mốc kết thúc bằng kết quả .toISOString.
          report.status = process.exitCode ? 'FAILED' : 'STOPPED'; save(); // Cập nhật kết quả trạng thái bằng giá trị tùy điều kiện.
          event('stop.done', {status: report.status}); // Gọi event để tiếp tục bước xử lý.
          console.log(report.status === 'STOPPED' ? 'LOCAL_MAIN_STOPPED: da dung sach cac dich vu cua phien.' : 'LOCAL_MAIN_FAILED: xem log private ' + directory); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
          if (process.connected) process.disconnect(); endSession(report); // Chỉ xử lý nhánh này khi cờ đã kết nối.
        } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    })().catch(error => { // Sử dụng catch cho biểu thức đang xử lý.
      process.exitCode = 1; report.status = 'FAILED'; report.error = error.message; report.finished = new Date().toISOString(); // Cập nhật exitCode bằng 1.
      save(); release?.(); console.error('Cleanup chua hoan tat; xem log private: ' + directory); // Gọi save để tiếp tục bước xử lý.
      if (process.connected) process.disconnect(); endSession(report); // Chỉ xử lý nhánh này khi cờ đã kết nối.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    return stopping; // Trả về stopping cho nơi gọi.
  } // Kết thúc hàm stop.
  // Ctrl+C đi vào chuỗi dừng có thứ tự thay vì thoát ngay.
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { void stop(signal); }); // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
  process.on('message', message => { if (message === 'shutdown') void stop('parent shutdown'); }); // Đăng ký xử lý sự kiện message.
  // Supervisor vẫn sống khi cửa sổ terminal đóng; tiếp tục cleanup đúng phiên.
  process.on('disconnect', () => { void stop('console disconnected'); }); // Đăng ký xử lý sự kiện disconnect.
  try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    // Khóa ngăn mở trùng launcher; không chiếm tài nguyên của phiên khác.
    release = acquire('local-main'); // Cập nhật hàm trả khóa sở hữu bằng kết quả giữ khóa sở hữu để ngăn mở phiên trùng.
    for (const port of [profile.nodeRed.port, profile.broker.port, profile.serial.port]) { // Duyệt từng mục trong danh sách 3 mục để xử lý độc lập.
      if (!await portFree(port)) throw Error('Port ' + port + ' is already in use; stop its own session first. No process was stopped.'); // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả portFree.
      if (closing) throw Error('Startup cancelled.'); // Chỉ xử lý nhánh này khi cờ đang dừng.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    // Xác minh hash firmware Local đã ghim, không biên dịch lại.
    report.verifiedBuild = verifyBuild({profile: 'local', buildId: selection.buildId}); // Cập nhật verifiedBuild bằng kết quả đối chiếu hash mã nguồn, ELF và BIN với bản kê build.
    const loginDialog = path.join(process.env.LOCALAPPDATA, 'IoT-CNC/demo-tools/mqtt-auth/Auth-Login-Form.ps1'); // Khai báo loginDialog để lưu kết quả path.join.
    if (args.includes('--login') && !fs.existsSync(loginDialog)) throw Error('Prepare the private MQTT login window first.'); // Chỉ xử lý nhánh này khi danh sách có chuỗi "--login" và không có hoặc không đúng đường dẫn đã tồn tại.
    report.brokerExecutable = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'mosquitto', 'mosquitto.exe'); // Cập nhật brokerExecutable bằng kết quả path.join.
    for (const file of [report.brokerExecutable, ...Object.values(profile.brokerFiles)]) if (!fs.existsSync(file)) throw Error('Missing Local broker file: ' + file); // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
    report.status = 'STARTING_BROKER'; save(); // Cập nhật kết quả trạng thái bằng chuỗi "STARTING_BROKER".
    console.log('CNC Local: dung build da ghim, khong rebuild. Log private: ' + directory); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
    // Khởi chạy Mosquitto bằng config và ACL private hiện có.
    broker = track(spawn(report.brokerExecutable, ['-c', profile.brokerFiles.config, '-v'], { // Cập nhật broker MQTT bằng kết quả track.
      cwd: path.dirname(profile.brokerFiles.config), windowsHide: true, detached: true, stdio: ['ignore', 'pipe', 'pipe'] // Đặt trường cwd của đối tượng dữ liệu hoặc cấu hình.
    }), 'broker'); // Cung cấp chuỗi "broker" cho cấu hình hoặc phép kiểm.
    await wait(async () => !await portFree(profile.broker.port), 10000, 'Mosquitto listener'); // Chờ hoàn tất: Gọi wait để tiếp tục bước xử lý.
    if (args.includes('--login')) { // Chỉ xử lý nhánh này khi danh sách có chuỗi "--login".
      report.status = 'WAITING_LOGIN'; save(); event('login.waiting'); // Cập nhật kết quả trạng thái bằng chuỗi "WAITING_LOGIN".
      console.log('Dang nhap trong cua so CNC Smart Cooling. Chua mo Node-RED/Wokwi/Monitor.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
      loginPending = authorizeLocalStart({dialogPath: loginDialog, signal: loginAbort.signal, cancelDirectory: directory}); // Cập nhật loginPending bằng kết quả xác thực đăng nhập MQTT thật trước khi mở hệ thống.
      // Chờ đăng nhập được chấp nhận rồi mới mở Node-RED/Wokwi/Monitor.
      await loginPending; // Chờ hoàn tất: Sử dụng loginPending cho biểu thức đang xử lý.
      if (closing || fatal) throw fatal || Error('Startup cancelled.'); // Chỉ xử lý nhánh này khi cờ đang dừng hoặc fatal.
      report.authentication = {account: 'cnc_server', accepted: true, at: new Date().toISOString()}; // Cập nhật authentication bằng đối tượng dữ liệu.
      save(); event('login.accepted'); // Gọi save để tiếp tục bước xử lý.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    if (!args.includes('--no-open') && !closing) { // Chỉ mở log khi đã qua đăng nhập và đang chạy có giao diện.
      dangMoLog = moLogMosquitto({sessionDirectory: directory}).then(window => { cuaSoLog = window; return window; }); // Gắn cửa sổ vào đúng thư mục log phiên, không dùng con trỏ phiên trước.
      try { // Lỗi cửa sổ xem log không được làm dừng điều khiển máy.
        await dangMoLog; // Chờ xác nhận form đã hiện, không chỉ dựa vào spawn.
        report.mosquittoLog = {pid: cuaSoLog.pid, directory: cuaSoLog.directory, opened: true}; save(); event('mosquitto.log.opened', report.mosquittoLog); // Ghi bằng chứng mở log sau đăng nhập.
        cuaSoLog.closed.then(() => { report.mosquittoLog.closed = new Date().toISOString(); save(); event('mosquitto.log.closed'); }); // Đóng log riêng vẫn giữ broker, Node-RED và runner hoạt động.
      } catch { report.mosquittoLog = {opened: false}; save(); event('mosquitto.log.unavailable'); console.log('Khong mo duoc cua so log; demo van tiep tuc. Xem log trong thu muc phien.'); } // Ghi thông báo chung, không in thông tin tài khoản.
    } // Kết thúc mở cửa sổ quan sát tùy chọn.
    if (closing || fatal) throw fatal || Error('Startup cancelled.'); // Không khởi chạy Node-RED khi có yêu cầu dừng trong lúc mở log.
    // Chạy Node-RED Local với tài khoản cnc_server.
    red = service('start-node-red-local.cjs', 'node-red'); // Cập nhật red bằng kết quả service.
    await wait(() => red.entry.ready, 150000, 'Node-RED Local'); // Chờ hoàn tất: Gọi wait để tiếp tục bước xử lý.
    // Mở Node-RED và CNC Monitor tại cổng cố định 1882.
    const urls = ['http://127.0.0.1:' + profile.nodeRed.port + '/', 'http://127.0.0.1:' + profile.nodeRed.port + '/dashboard/cnc']; // Khai báo urls để lưu danh sách 2 mục.
    if (!args.includes('--no-open')) { // Chỉ xử lý nhánh này khi không có hoặc không đúng danh sách có chuỗi "--no-open".
      const chrome = path.join(process.env.ProgramFiles, 'Google/Chrome/Application/chrome.exe'); // Khai báo chrome để lưu kết quả path.join.
      if (fs.existsSync(chrome)) spawn(chrome, ['--new-window', '--window-position=800,0', '--window-size=1110,1000', ...urls], // Chỉ xử lý nhánh này khi đường dẫn đã tồn tại.
        {windowsHide: false, detached: true, stdio: 'ignore'}).on('error', () => console.log('Mo giao dien bang URL o duoi.')).unref(); // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
      else for (const url of urls) spawn('explorer.exe', [url], {windowsHide: true, stdio: 'ignore'}).on('error', () => {}); // Duyệt từng mục trong urls để xử lý độc lập.
      report.interfaceUrls = urls; save(); event('interfaces.open.requested', {urls}); // Cập nhật interfaceUrls bằng urls.
      console.log('Da yeu cau mo Node-RED va CNC Monitor; du lieu se co sau khi Start Wokwi va mo ds1.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
      for (const url of urls) console.log(url); // Duyệt từng mục trong urls để xử lý độc lập.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    // Chạy Serial/helper bridge với đúng build Local vừa kiểm hash.
    runner = service('open-vscode.cjs', 'runner', ['--profile', 'local', '--build-id', report.verifiedBuild.buildId]); // Cập nhật runner bằng kết quả service.
    await wait(() => runner.entry.waiting, 30000, 'Serial runner'); // Chờ hoàn tất: Gọi wait để tiếp tục bước xử lý.
    report.status = 'WAITING_WOKWI'; save(); event('waiting.wokwi'); // Cập nhật kết quả trạng thái bằng chuỗi "WAITING_WOKWI".
    console.log('1. Trong VS Code: F1 -> Wokwi: Start Simulator.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
    console.log('2. Bam DS18B20 ds1 de mo popup, giu Wokwi va popup hien thi.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
    console.log('Workspace: ' + report.verifiedBuild.workspace); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
    if (!args.includes('--no-open')) { // Chỉ xử lý nhánh này khi không có hoặc không đúng danh sách có chuỗi "--no-open".
      const code = [process.env.CNC_VSCODE_EXE, 'C:/VisualStudio/Microsoft VS Code/Code.exe', // Khai báo mã kết quả hoặc mã nguồn để lưu kết quả .find.
        path.join(process.env.LOCALAPPDATA, 'Programs/Microsoft VS Code/Code.exe'), // Gọi path.join để tiếp tục bước xử lý.
        path.join(process.env.ProgramFiles, 'Microsoft VS Code/Code.exe')].find(file => file && fs.existsSync(file)); // Gọi path.join để tiếp tục bước xử lý.
      const {workspaceFile, files} = prepareLocalEditor(profile.paths.runtimeDir, report.verifiedBuild.workspace); // Khai báo workspaceFile, danh sách tệp để lưu kết quả chuẩn bị workspace có firmware Local và đầy đủ thư mục IoT-CNC.
      console.log('Mo workspace VS Code: ' + workspaceFile); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
      if (code) spawn(code, [workspaceFile, ...files], {windowsHide: false, detached: true, stdio: 'ignore'}) // Chỉ xử lý nhánh này khi mã kết quả hoặc mã nguồn.
        .on('error', () => console.log('Mo thu cong workspace VS Code o tren.')).unref(); // Sử dụng on cho biểu thức đang xử lý.
      else console.log('Mo thu cong workspace VS Code o tren.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    // Chờ Start Wokwi và popup ds1 do người dùng mở.
    await wait(() => runner.entry.ready, 300000, 'Start Wokwi and open ds1'); // Chờ hoàn tất: Gọi wait để tiếp tục bước xử lý.
    await wait(() => { // Chờ hoàn tất: Gọi wait để tiếp tục bước xử lý.
      try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
        const state = JSON.parse(fs.readFileSync(profile.paths.bridgeStateFile)); // Khai báo trạng thái để lưu kết quả JSON.parse.
        // Đọc log bridge để yêu cầu ít nhất ba lần DS18B20 readback cùng Boot.
        const core = fs.readFileSync(path.join(report.runnerDirectory, 'core-bridge.jsonl'), 'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse); // Khai báo core để lưu kết quả .map.
        return state.boot === report.boot && !state.fault && Date.now() - state.at < 1500 && // Trả về phiên khởi động bằng phiên khởi động và không có hoặc không đúng fault và kết quả Date.now trừ at nhỏ hơn 1500 và độ dài dữ liệu ít nhất bằng 3 cho nơi gọi.
          core.filter(row => row.type === 'readback' && row.boot === report.boot).length >= 3; // Tiếp tục đối chiếu độ dài dữ liệu ít nhất bằng 3.
      } catch { return false; } // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
    }, 30000, 'same-Boot DS18B20 readback'); // Cung cấp 30000 cho cấu hình hoặc phép kiểm.
    // Chỉ báo READY sau khi startup và readback thật đều đạt.
    ready = true; report.status = 'READY'; save(); event('ready', {boot: report.boot}); // Cập nhật tín hiệu đã sẵn sàng bằng đúng.
    console.log('LOCAL_MAIN_READY: Boot ' + report.boot + ', MODEL/AUTO va ds1 da doc lai that.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
    for (const url of urls) console.log(url); // Duyệt từng mục trong urls để xử lý độc lập.
    console.log('Dung: Ctrl+C mot lan -> Stop/dong tab Wokwi khi duoc nhac -> launcher tu dung Node-RED va broker.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
    fs.writeFileSync(path.join(profile.paths.runtimeDir, 'local-main-latest.json'), JSON.stringify({pid: process.pid, directory, boot: report.boot}, null, 2) + '\n'); // Ghi dữ liệu vào tệp đã chọn.
  } catch (error) { // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
    if (!closing) { // Chỉ xử lý nhánh này khi không có hoặc không đúng cờ đang dừng.
      process.exitCode = 1; report.error = error.message; event('error', {message: error.message}); // Cập nhật exitCode bằng 1.
      console.error('Chua khoi dong duoc: ' + error.message); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
      await stop('startup failed'); // Chờ hoàn tất: Dừng đúng các tiến trình thuộc phiên hiện tại.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  return ended; // Trả về ended cho nơi gọi.
} // Kết thúc hàm main.

// Terminal chỉ chuyển Ctrl+C và hiển thị log; owner cleanup chạy tách console.
function consoleLauncher(args) { // Hàm consoleLauncher: xử lý consoleLauncher trong mô-đun hiện tại.
  if (args.some(arg => !['--no-open', '--login'].includes(arg))) throw Error('Invalid Local launcher arguments.'); // Chỉ xử lý nhánh này khi kết quả args.some.
  const profile = loadMqttProfile('local'); // Khai báo hồ sơ cấu hình để lưu kết quả nạp cấu hình broker, thiết bị và thư mục theo profile.
  const directory = path.join(profile.paths.logsDir, 'console-host', new Date().toISOString().replace(/[-:.]/g, '')); // Khai báo thư mục để lưu kết quả path.join.
  fs.mkdirSync(directory, {recursive:true}); // Tạo thư mục đầu ra cần dùng.
  const file = path.join(directory, 'console.log'); // Khai báo đường dẫn tệp để lưu kết quả path.join.
  const fd = fs.openSync(file, 'wx'); // Khai báo fd để lưu kết quả fs.openSync.
  let owner, offset = 0, timer, requested = false; // Khai báo chủ sở hữu cho bước xử lý sau; Khai báo vị trí đã xử lý để lưu 0; Khai báo bộ hẹn giờ cho bước xử lý sau; Khai báo requested để lưu sai.
  const flush = () => { // Khai báo flush để lưu hàm xử lý.
    const bytes = fs.readFileSync(file); // Khai báo dữ liệu byte để lưu kết quả fs.readFileSync.
    if (bytes.length > offset) { process.stdout.write(bytes.subarray(offset)); offset = bytes.length; } // Chỉ xử lý nhánh này khi độ dài dữ liệu lớn hơn vị trí đã xử lý.
  }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  const requestStop = () => { // Khai báo requestStop để lưu hàm xử lý.
    if (requested) return; // Chỉ xử lý nhánh này khi requested.
    requested = true; // Cập nhật requested bằng đúng.
    console.log('Dang dung runner. Giu cua so nay; Stop va dong tab Wokwi khi duoc nhac.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
    if (owner?.connected) owner.send('shutdown', () => {}); // Chỉ xử lý nhánh này khi cờ đã kết nối.
  }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, requestStop); // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
  try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    owner = fork(__filename, ['--supervisor', ...args], { // Cập nhật chủ sở hữu bằng kết quả fork.
      cwd:root, detached:true, windowsHide:true, stdio:['ignore',fd,fd,'ipc'] // Đặt trường cwd của đối tượng dữ liệu hoặc cấu hình.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  } finally { fs.closeSync(fd); } // Gọi fs.closeSync để tiếp tục bước xử lý.
  fs.writeFileSync(path.join(directory, 'host.json'), JSON.stringify({hostPid:process.pid,ownerPid:owner.pid,log:file},null,2)+'\n'); // Ghi dữ liệu vào tệp đã chọn.
  timer = setInterval(flush, 200); // Cập nhật bộ hẹn giờ bằng kết quả setInterval.
  owner.once('error', () => { clearInterval(timer); flush(); process.exitCode=1; }); // Đăng ký xử lý sự kiện error.
  owner.once('close', code => { clearInterval(timer); flush(); process.exitCode=code??1; }); // Đăng ký xử lý sự kiện close.
} // Kết thúc hàm consoleLauncher.

if (require.main === module) { // Chỉ xử lý nhánh này khi main bằng mô-đun.
  process.title = 'CNC Smart Cooling - Khoi dong va dung'; // Cập nhật title bằng chuỗi "CNC Smart Cooling - Khoi dong va du".
  if (process.argv[2] === '--supervisor' && process.connected) { // Chỉ xử lý nhánh này khi 2 bằng chuỗi "--supervisor" và cờ đã kết nối.
    main(process.argv.slice(3)).catch(error => { console.error(error.message); process.exitCode = 1; }); // Gọi .catch để tiếp tục bước xử lý.
  } else { // Tiếp tục: Chỉ xử lý nhánh này khi 2 bằng chuỗi "--supervisor" và cờ đã kết nối.
    try { consoleLauncher(process.argv.slice(2)); } // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    catch(error) { console.error(error.message); process.exitCode=1; } // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
module.exports = {main, authorizeLocalStart, prepareLocalEditor}; // Cập nhật exports bằng đối tượng dữ liệu.
