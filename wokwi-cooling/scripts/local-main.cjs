'use strict';
// One Local entry point. Existing launchers own credentials, firmware and bridge logic.
const fs = require('node:fs');
const path = require('node:path');
const {randomBytes} = require('node:crypto');
const {tmpdir} = require('node:os');
const {fork, spawn, spawnSync, execFile} = require('node:child_process');
const {loadMqttProfile} = require('./mqtt-profile.cjs');
const {verifyBuild} = require('./read-vscode-serial.cjs');
const {acquire, assertPortFree} = require('./ownership.cjs');
const root = path.resolve(__dirname, '../..');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

// The dialog performs a real MQTT CONNECT. Only its per-launch approval and exit
// permits startup; credentials stay in the dialog's existing private pipe.
// Chỉ cho mở hệ thống sau một lần đăng nhập MQTT thật thành công.
function authorizeLocalStart({dialogPath, signal, cancelDirectory = tmpdir(), spawnDialog = spawn}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(Error('Login cancelled; system was not opened.')); return; }
    const executable = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
    // Mã xác nhận riêng cho lần mở này, không phải mật khẩu.
    const approvalToken = randomBytes(16).toString('hex');
    const cancelFile = path.join(cancelDirectory, 'login-cancel-' + approvalToken + '.signal');
    let dialog, cancelTimer, settled = false, approval = '', overflow = false, wroteCancel = false;
    const finish = (error) => {
      if (settled) return;
      settled = true; clearTimeout(cancelTimer);
      signal?.removeEventListener('abort', cancel);
      if (wroteCancel) { try { fs.unlinkSync(cancelFile); } catch (_) {} }
      if (error) reject(error); else resolve();
    };
    const cancel = () => {
      try { fs.writeFileSync(cancelFile, 'cancel', {flag: 'wx'}); wroteCancel = true; } catch (_) {}
      cancelTimer = setTimeout(() => {
        if (!settled) {
          // Only our own still-live login dialog and its temporary auth client.
          spawnSync('taskkill.exe', ['/PID', String(dialog.pid), '/T', '/F'], {windowsHide: true, stdio: 'ignore'});
        }
      }, 5000);
    };
    try {
      // Mở hộp đăng nhập; mật khẩu đi qua kênh private của hộp thoại.
      dialog = spawnDialog(executable, ['-NoLogo', '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass',
        '-File', dialogPath, '-AuthorizeLaunch', '-ApprovalToken', approvalToken, '-CancelFile', cancelFile], {
        windowsHide: false, stdio: ['ignore', 'pipe', 'ignore'], cwd: root
      });
      dialog.stdout.on('data', bytes => {
        if (overflow) return;
        if (approval.length + bytes.length > 128) { overflow = true; approval = ''; }
        else approval += bytes.toString('ascii');
      });
      dialog.once('error', () => finish(Error('Cannot open login window; system was not opened.')));
      dialog.once('close', (code, stoppedBy) => finish(
        !signal?.aborted && code === 0 && !stoppedBy && !overflow &&
          approval.trim() === 'CNC_LOCAL_AUTHORIZED:' + approvalToken
          ? null : Error('Login cancelled or unavailable; system was not opened.')));
      signal?.addEventListener('abort', cancel, {once: true});
      if (signal?.aborted) cancel();
    } catch (_) { finish(Error('Cannot open login window; system was not opened.')); }
  });
}

// Kiểm cổng IPv4/IPv6 đang nghe, không dừng tiến trình đang chiếm cổng.
async function portFree(port) {
  if (process.platform === 'win32') {
    // A bind probe can coexist with Wokwi's IPv6 listener on Windows. Query the
    // actual IPv4/IPv6 listener table; never attach a second RFC2217 reader.
    return new Promise((resolve, reject) => {
      const ps = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
      const command = '$ErrorActionPreference="Stop"; @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object LocalPort -eq ' + port + ').Count';
      execFile(ps, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', command],
        {windowsHide: true, timeout: 10000, encoding: 'utf8'}, (error, stdout) => {
          if (error || !/^\d+\s*$/.test(stdout)) reject(Error('Cannot verify listening ports; no other process was stopped.'));
          else resolve(Number(stdout.trim()) === 0);
        });
    });
  }
  try { await assertPortFree(port); return true; } catch { return false; }
}

function prepareLocalEditor(runtimeDir, firmware) {
  const workspaceFile = path.join(runtimeDir, 'firmware.code-workspace');
  fs.writeFileSync(workspaceFile, JSON.stringify({
    // Wokwi finds the pinned Local configuration at the first folder root.
    folders: [{name: 'Wokwi Local', path: firmware}, {name: 'IoT-CNC', path: root}],
    settings: {
      // Keep the native helper's title check and full wokwi.toml path check.
      'window.title': '${activeEditorShort} - IoT-CNC Local - firmware - ${appName}'
    }
  }, null, 2) + '\n');
  const files = [path.join(root, 'wokwi-cooling', 'firmware', 'sketch.ino'), path.join(firmware, 'wokwi.toml')];
  return {workspaceFile, files};
}

// Điểm khởi động chung cho broker, Node-RED và bridge Wokwi.
async function main(args = process.argv.slice(2)) {
  if (process.platform !== 'win32') throw Error('Local demo requires Windows.');
  if (args.some(arg => !['--no-open', '--login'].includes(arg))) throw Error('Usage: local-main.cjs [--no-open] [--login]');
  // Đọc profile Local; giữ đường dẫn private ngoài repository.
  const profile = loadMqttProfile('local');
  const selection = require('../profiles/local-main.json');
  if (selection.schemaVersion !== 1 || selection.profile !== 'local') throw Error('Invalid Local main selection.');
  if (!fs.existsSync(profile.paths.logsDir)) throw Error('Prepare the existing Local profile first.');
  // Tạo thư mục log riêng cho lần chạy này.
  const directory = path.join(profile.paths.logsDir, 'local-main', new Date().toISOString().replace(/[-:.]/g, ''));
  fs.mkdirSync(directory, {recursive: true}); // Inherits the existing private user+SYSTEM ACL.
  const report = {started: new Date().toISOString(), pid: process.pid, profile: 'local',
    status: 'STARTING', directory, children: [], forcedKill: false};
  const save = () => fs.writeFileSync(path.join(directory, 'session.json'), JSON.stringify(report, null, 2) + '\n');
  const event = (type, extra = {}) => fs.appendFileSync(path.join(directory, 'lifecycle.jsonl'),
    JSON.stringify({at: new Date().toISOString(), type, ...extra}) + '\n');
  let release, broker, red, runner, closing = false, stopping, fatal, ready = false;
  const loginAbort = new AbortController();
  let loginPending;
  let endSession;
  const ended = new Promise(resolve => { endSession = resolve; });
  const wait = async (predicate, timeout, label) => {
    const deadline = Date.now() + timeout;
    while (!await predicate()) {
      if (closing) throw Error('Startup cancelled.');
      if (fatal) throw fatal;
      if (Date.now() >= deadline) throw Error('Timed out: ' + label);
      await delay(250);
    }
    if (closing) throw Error('Startup cancelled.');
    if (fatal) throw fatal;
  };
  // Theo dõi PID, mã thoát và log private của từng tiến trình con.
  function track(child, name) {
    const entry = {name, pid: child.pid};
    report.children.push(entry);
    child.entry = entry;
    const stdout = path.join(directory, name + '.stdout.log');
    const stderr = path.join(directory, name + '.stderr.log');
    fs.writeFileSync(stdout, '', {flag: 'wx'}); fs.writeFileSync(stderr, '', {flag: 'wx'});
    child.stdout?.on('data', bytes => fs.appendFileSync(stdout, bytes));
    child.stderr?.on('data', bytes => fs.appendFileSync(stderr, bytes));
    child.closed = new Promise(resolve => child.once('close', (code, signal) => {
      Object.assign(entry, {exitCode: code, signal, finished: new Date().toISOString()});
      save(); event('child.closed', {name, code, signal}); resolve(code);
      if (!closing) {
        fatal = Error(name + ' exited; inspect private logs.');
        if (ready) { process.exitCode = 1; void stop('child exited'); }
      }
    }));
    child.once('error', () => {
      fatal = Error(name + ' could not start; inspect private logs.');
      if (ready && !closing) { process.exitCode = 1; void stop('child error'); }
    });
    save(); return child;
  }
  // Chạy launcher con qua Node và trao đổi trạng thái bằng IPC.
  function service(script, name, scriptArgs = []) {
    const env = {...process.env};
    // Bỏ tùy chọn debug có thể làm thay đổi tiến trình hoặc lộ thông tin.
    for (const key of Object.keys(env)) if (/^(DEBUG|NODE_DEBUG|NODE_OPTIONS)$/i.test(key)) delete env[key];
    const child = track(fork(path.join(__dirname, script), scriptArgs, {
      cwd: root, env, silent: true, windowsHide: true, detached: true
    }), name);
    child.on('message', message => {
      if (name === 'node-red' && message.type === 'ready') {
        entryReady(child, message); report.nodeRedPid = message.nodeRedPid;
      }
      if (name === 'runner' && message.type === 'vscode-waiting') {
        child.entry.waiting = true; report.runnerDirectory = message.directory;
      }
      if (name === 'runner' && message.type === 'vscode-ready') {
        entryReady(child, message); report.boot = message.boot;
      }
      save();
    });
    return child;
  }
  function entryReady(child) { child.entry.ready = true; }
  // Yêu cầu tiến trình con dừng và chờ kết thúc trong thời hạn có sẵn.
  async function stopChild(child) {
    if (!child || child.entry.exitCode !== undefined) return;
    if (child.connected) child.send('shutdown', () => {});
    let timer;
    const result = await Promise.race([child.closed, new Promise(resolve => { timer = setTimeout(() => resolve('timeout'), 22000); })]);
    clearTimeout(timer);
    if (result === 'timeout') {
      report.forcedKill = true; process.exitCode = 1;
      event('child.shutdown.timeout', {name: child.entry.name, pid: child.pid});
      // Only this launcher's still-live child tree, never unrelated Node/VS Code/Chrome.
      spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {windowsHide: true, stdio: 'ignore'});
      await child.closed;
    }
  }
  // Chỉ thực hiện một lần chuỗi shutdown dù có nhiều tín hiệu dừng.
  async function stop(reason) {
    if (stopping) return stopping;
    closing = true;
    stopping = (async () => {
      report.status = 'STOPPING'; report.stopReason = reason; save(); event('stop.begin', {reason});
      try {
        loginAbort.abort();
        await loginPending?.catch(() => {});
        // Dừng bridge trước để thu hồi quyền ghi ds1.
        await stopChild(runner); event('runner.stopped');
        // Chờ người dùng Stop/đóng Wokwi và cổng Serial 4000 được giải phóng.
        if (runner && !await portFree(profile.serial.port)) {
          console.log('Runner da dung. Hay Stop simulation va dong rieng tab Wokwi trong VS Code.');
          console.log('Dang cho cong Serial 4000 dong; chua dung Node-RED/broker.');
          const deadline = Date.now() + 300000;
          while (!await portFree(profile.serial.port) && Date.now() < deadline) await delay(500);
          report.wokwiStopped = await portFree(profile.serial.port);
          if (!report.wokwiStopped) { process.exitCode = 1; report.wokwiStopTimeout = true; }
        } else report.wokwiStopped = true;
        event('wokwi.stop.checked', {stopped: report.wokwiStopped});
      } finally {
        // Sau Wokwi mới dừng Node-RED, rồi đến broker của phiên.
        try { await stopChild(red); event('node-red.stopped'); }
        finally {
          if (broker && broker.entry.exitCode === undefined) {
            // Gửi yêu cầu shutdown đến đúng PID Mosquitto do launcher tạo.
            const signal = spawnSync(path.join(path.dirname(report.brokerExecutable), 'mosquitto_signal.exe'),
              ['-p', String(broker.pid), 'shutdown'], {windowsHide: true, stdio: 'ignore', timeout: 10000});
            report.brokerSignalExitCode = signal.status;
            let timer;
            const exited = await Promise.race([broker.closed, new Promise(resolve => { timer = setTimeout(() => resolve('timeout'), 10000); })]);
            clearTimeout(timer);
            if (exited === 'timeout') { report.forcedKill = true; process.exitCode = 1; broker.kill(); await broker.closed; }
          }
          event('broker.stopped');
          // Kiểm lại ba cổng sau dừng; không coi dừng sạch khi còn cổng bận.
          report.portsReleased = report.children.length ? await Promise.all([profile.nodeRed.port, profile.broker.port, profile.serial.port].map(portFree)) : null;
          if (report.portsReleased?.some(value => !value)) process.exitCode = 1;
          if (report.children.some(child => child.exitCode !== 0)) process.exitCode = 1;
          release?.();
          report.finished = new Date().toISOString();
          report.status = process.exitCode ? 'FAILED' : 'STOPPED'; save();
          event('stop.done', {status: report.status});
          console.log(report.status === 'STOPPED' ? 'LOCAL_MAIN_STOPPED: da dung sach cac dich vu cua phien.' : 'LOCAL_MAIN_FAILED: xem log private ' + directory);
          if (process.connected) process.disconnect(); endSession(report);
        }
      }
    })().catch(error => {
      process.exitCode = 1; report.status = 'FAILED'; report.error = error.message; report.finished = new Date().toISOString();
      save(); release?.(); console.error('Cleanup chua hoan tat; xem log private: ' + directory);
      if (process.connected) process.disconnect(); endSession(report);
    });
    return stopping;
  }
  // Ctrl+C đi vào chuỗi dừng có thứ tự thay vì thoát ngay.
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { void stop(signal); });
  process.on('message', message => { if (message === 'shutdown') void stop('parent shutdown'); });
  // Supervisor vẫn sống khi cửa sổ terminal đóng; tiếp tục cleanup đúng phiên.
  process.on('disconnect', () => { void stop('console disconnected'); });
  try {
    // Khóa ngăn mở trùng launcher; không chiếm tài nguyên của phiên khác.
    release = acquire('local-main');
    for (const port of [profile.nodeRed.port, profile.broker.port, profile.serial.port]) {
      if (!await portFree(port)) throw Error('Port ' + port + ' is already in use; stop its own session first. No process was stopped.');
      if (closing) throw Error('Startup cancelled.');
    }
    // Xác minh hash firmware Local đã ghim, không biên dịch lại.
    report.verifiedBuild = verifyBuild({profile: 'local', buildId: selection.buildId});
    const loginDialog = path.join(process.env.LOCALAPPDATA, 'IoT-CNC/demo-tools/mqtt-auth/Auth-Login-Form.ps1');
    if (args.includes('--login') && !fs.existsSync(loginDialog)) throw Error('Prepare the private MQTT login window first.');
    report.brokerExecutable = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'mosquitto', 'mosquitto.exe');
    for (const file of [report.brokerExecutable, ...Object.values(profile.brokerFiles)]) if (!fs.existsSync(file)) throw Error('Missing Local broker file: ' + file);
    report.status = 'STARTING_BROKER'; save();
    console.log('CNC Local: dung build da ghim, khong rebuild. Log private: ' + directory);
    // Khởi chạy Mosquitto bằng config và ACL private hiện có.
    broker = track(spawn(report.brokerExecutable, ['-c', profile.brokerFiles.config, '-v'], {
      cwd: path.dirname(profile.brokerFiles.config), windowsHide: true, detached: true, stdio: ['ignore', 'pipe', 'pipe']
    }), 'broker');
    await wait(async () => !await portFree(profile.broker.port), 10000, 'Mosquitto listener');
    if (args.includes('--login')) {
      report.status = 'WAITING_LOGIN'; save(); event('login.waiting');
      console.log('Dang nhap trong cua so CNC Smart Cooling. Chua mo Node-RED/Wokwi/Monitor.');
      loginPending = authorizeLocalStart({dialogPath: loginDialog, signal: loginAbort.signal, cancelDirectory: directory});
      // Chờ đăng nhập được chấp nhận rồi mới mở Node-RED/Wokwi/Monitor.
      await loginPending;
      if (closing || fatal) throw fatal || Error('Startup cancelled.');
      report.authentication = {account: 'cnc_server', accepted: true, at: new Date().toISOString()};
      save(); event('login.accepted');
    }
    // Chạy Node-RED Local với tài khoản cnc_server.
    red = service('start-node-red-local.cjs', 'node-red');
    await wait(() => red.entry.ready, 150000, 'Node-RED Local');
    // Mở Node-RED và CNC Monitor tại cổng cố định 1882.
    const urls = ['http://127.0.0.1:' + profile.nodeRed.port + '/', 'http://127.0.0.1:' + profile.nodeRed.port + '/dashboard/cnc'];
    if (!args.includes('--no-open')) {
      const chrome = path.join(process.env.ProgramFiles, 'Google/Chrome/Application/chrome.exe');
      if (fs.existsSync(chrome)) spawn(chrome, ['--new-window', '--window-position=800,0', '--window-size=1110,1000', ...urls],
        {windowsHide: false, detached: true, stdio: 'ignore'}).on('error', () => console.log('Mo giao dien bang URL o duoi.')).unref();
      else for (const url of urls) spawn('explorer.exe', [url], {windowsHide: true, stdio: 'ignore'}).on('error', () => {});
      report.interfaceUrls = urls; save(); event('interfaces.open.requested', {urls});
      console.log('Da yeu cau mo Node-RED va CNC Monitor; du lieu se co sau khi Start Wokwi va mo ds1.');
      for (const url of urls) console.log(url);
    }
    // Chạy Serial/helper bridge với đúng build Local vừa kiểm hash.
    runner = service('open-vscode.cjs', 'runner', ['--profile', 'local', '--build-id', report.verifiedBuild.buildId]);
    await wait(() => runner.entry.waiting, 30000, 'Serial runner');
    report.status = 'WAITING_WOKWI'; save(); event('waiting.wokwi');
    console.log('1. Trong VS Code: F1 -> Wokwi: Start Simulator.');
    console.log('2. Bam DS18B20 ds1 de mo popup, giu Wokwi va popup hien thi.');
    console.log('Workspace: ' + report.verifiedBuild.workspace);
    if (!args.includes('--no-open')) {
      const code = [process.env.CNC_VSCODE_EXE, 'C:/VisualStudio/Microsoft VS Code/Code.exe',
        path.join(process.env.LOCALAPPDATA, 'Programs/Microsoft VS Code/Code.exe'),
        path.join(process.env.ProgramFiles, 'Microsoft VS Code/Code.exe')].find(file => file && fs.existsSync(file));
      const {workspaceFile, files} = prepareLocalEditor(profile.paths.runtimeDir, report.verifiedBuild.workspace);
      console.log('Mo workspace VS Code: ' + workspaceFile);
      if (code) spawn(code, [workspaceFile, ...files], {windowsHide: false, detached: true, stdio: 'ignore'})
        .on('error', () => console.log('Mo thu cong workspace VS Code o tren.')).unref();
      else console.log('Mo thu cong workspace VS Code o tren.');
    }
    // Chờ Start Wokwi và popup ds1 do người dùng mở.
    await wait(() => runner.entry.ready, 300000, 'Start Wokwi and open ds1');
    await wait(() => {
      try {
        const state = JSON.parse(fs.readFileSync(profile.paths.bridgeStateFile));
        // Đọc log bridge để yêu cầu ít nhất ba lần DS18B20 readback cùng Boot.
        const core = fs.readFileSync(path.join(report.runnerDirectory, 'core-bridge.jsonl'), 'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
        return state.boot === report.boot && !state.fault && Date.now() - state.at < 1500 &&
          core.filter(row => row.type === 'readback' && row.boot === report.boot).length >= 3;
      } catch { return false; }
    }, 30000, 'same-Boot DS18B20 readback');
    // Chỉ báo READY sau khi startup và readback thật đều đạt.
    ready = true; report.status = 'READY'; save(); event('ready', {boot: report.boot});
    console.log('LOCAL_MAIN_READY: Boot ' + report.boot + ', MODEL/AUTO va ds1 da doc lai that.');
    for (const url of urls) console.log(url);
    console.log('Dung: Ctrl+C mot lan -> Stop/dong tab Wokwi khi duoc nhac -> launcher tu dung Node-RED va broker.');
    fs.writeFileSync(path.join(profile.paths.runtimeDir, 'local-main-latest.json'), JSON.stringify({pid: process.pid, directory, boot: report.boot}, null, 2) + '\n');
  } catch (error) {
    if (!closing) {
      process.exitCode = 1; report.error = error.message; event('error', {message: error.message});
      console.error('Chua khoi dong duoc: ' + error.message);
      await stop('startup failed');
    }
  }
  return ended;
}

// Terminal chỉ chuyển Ctrl+C và hiển thị log; owner cleanup chạy tách console.
function consoleLauncher(args) {
  if (args.some(arg => !['--no-open', '--login'].includes(arg))) throw Error('Invalid Local launcher arguments.');
  const profile = loadMqttProfile('local');
  const directory = path.join(profile.paths.logsDir, 'console-host', new Date().toISOString().replace(/[-:.]/g, ''));
  fs.mkdirSync(directory, {recursive:true});
  const file = path.join(directory, 'console.log');
  const fd = fs.openSync(file, 'wx');
  let owner, offset = 0, timer, requested = false;
  const flush = () => {
    const bytes = fs.readFileSync(file);
    if (bytes.length > offset) { process.stdout.write(bytes.subarray(offset)); offset = bytes.length; }
  };
  const requestStop = () => {
    if (requested) return;
    requested = true;
    console.log('Dang dung runner. Giu cua so nay; Stop va dong tab Wokwi khi duoc nhac.');
    if (owner?.connected) owner.send('shutdown', () => {});
  };
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, requestStop);
  try {
    owner = fork(__filename, ['--supervisor', ...args], {
      cwd:root, detached:true, windowsHide:true, stdio:['ignore',fd,fd,'ipc']
    });
  } finally { fs.closeSync(fd); }
  fs.writeFileSync(path.join(directory, 'host.json'), JSON.stringify({hostPid:process.pid,ownerPid:owner.pid,log:file},null,2)+'\n');
  timer = setInterval(flush, 200);
  owner.once('error', () => { clearInterval(timer); flush(); process.exitCode=1; });
  owner.once('close', code => { clearInterval(timer); flush(); process.exitCode=code??1; });
}

if (require.main === module) {
  process.title = 'CNC Smart Cooling - Khoi dong va dung';
  if (process.argv[2] === '--supervisor' && process.connected) {
    main(process.argv.slice(3)).catch(error => { console.error(error.message); process.exitCode = 1; });
  } else {
    try { consoleLauncher(process.argv.slice(2)); }
    catch(error) { console.error(error.message); process.exitCode=1; }
  }
}
module.exports = {main, authorizeLocalStart, prepareLocalEditor};
