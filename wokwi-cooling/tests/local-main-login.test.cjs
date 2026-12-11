'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const test = require('node:test'); // Nạp node:test để sử dụng test.
const assert = require('node:assert/strict'); // Nạp node:assert/strict để sử dụng assert.
const {EventEmitter} = require('node:events'); // Nạp node:events để sử dụng EventEmitter.
const {PassThrough} = require('node:stream'); // Nạp node:stream để sử dụng PassThrough.
const fs = require('node:fs'); // Nạp node:fs để sử dụng fs.
const {authorizeLocalStart} = require('../scripts/local-main.cjs'); // Nạp ../scripts/local-main.cjs để sử dụng authorizeLocalStart.

function dialog() { // Hàm dialog: xử lý tiến trình hộp đăng nhập trong mô-đun hiện tại.
  const child = new EventEmitter(); // Khai báo tiến trình con để lưu kết quả EventEmitter.
  child.stdin = new PassThrough(); // Cập nhật stdin bằng kết quả PassThrough.
  child.stdout = new PassThrough(); // Cập nhật stdout bằng kết quả PassThrough.
  return child; // Trả về tiến trình con cho nơi gọi.
} // Kết thúc hàm dialog.

test('startup waits for explicit approval and does not pass credentials to the dialog', async () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const child = dialog(); // Khai báo tiến trình con để lưu kết quả dialog.
  let opened = false; // Khai báo opened để lưu sai.
  const pending = authorizeLocalStart({dialogPath: 'login.ps1', spawnDialog(executable, args, options) { // Khai báo các yêu cầu đang chờ để lưu kết quả .then.
    assert.ok(executable.endsWith('powershell.exe')); // Yêu cầu kết quả executable.endsWith.
    assert.deepEqual(args.slice(-7, -3), ['-File', 'login.ps1', '-AuthorizeLaunch', '-ApprovalToken']); // Đối chiếu toàn bộ cấu trúc kết quả args.slice với danh sách 4 mục.
    child.token = args[args.indexOf('-ApprovalToken') + 1]; // Cập nhật mã truy cập bằng [].
    assert.match(child.token, /^[a-f0-9]{32}$/); // Kiểm tra mã truy cập đúng mẫu quy định.
    assert.deepEqual(options.stdio, ['ignore', 'pipe', 'ignore']); // Đối chiếu toàn bộ cấu trúc stdio với danh sách 3 mục.
    assert.equal(options.windowsHide, false); // Xác nhận windowsHide bằng sai.
    assert.equal(options.env, undefined); // Xác nhận môi trường tiến trình bằng undefined.
    return child; // Trả về tiến trình con cho nơi gọi.
  }}).then(() => { opened = true; }); // Sử dụng then cho biểu thức đang xử lý.
  await new Promise(resolve => setImmediate(resolve)); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
  assert.equal(opened, false); // Xác nhận opened bằng sai.
  child.stdout.write('CNC_LOCAL_AUTHORIZED:' + child.token + '\n'); // Gọi child.stdout.write để tiếp tục bước xử lý.
  child.emit('close', 0, null); // Gọi child.emit để tiếp tục bước xử lý.
  await pending; // Chờ hoàn tất: Sử dụng các yêu cầu đang chờ cho biểu thức đang xử lý.
  assert.equal(opened, true); // Xác nhận opened bằng đúng.
}); // Kết thúc bài kiểm thử.

test('cancel, error exit and missing exit code never authorize startup', async () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  for (const [code, signal] of [[2, null], [1, null], [null, null], [0, 'SIGTERM']]) { // Duyệt từng mục trong danh sách 4 mục để xử lý độc lập.
    const child = dialog(); // Khai báo tiến trình con để lưu kết quả dialog.
    const pending = authorizeLocalStart({dialogPath: 'login.ps1', spawnDialog: (executable, args) => { // Khai báo các yêu cầu đang chờ để lưu kết quả xác thực đăng nhập MQTT thật trước khi mở hệ thống.
      child.token = args[args.indexOf('-ApprovalToken') + 1]; return child; // Cập nhật mã truy cập bằng [].
    }}); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    const rejected = assert.rejects(pending, /system was not opened/); // Khai báo rejected để lưu kết quả assert.rejects.
    child.stdout.write('CNC_LOCAL_AUTHORIZED:' + child.token + '\n'); // Gọi child.stdout.write để tiếp tục bước xử lý.
    child.emit('close', code, signal); // Gọi child.emit để tiếp tục bước xử lý.
    await rejected; // Chờ hoàn tất: Sử dụng rejected cho biểu thức đang xử lý.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
}); // Kết thúc bài kiểm thử.

test('exit zero without the current dialog approval, stale approval and excessive output fail closed', async () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  for (const output of ['', 'CNC_LOCAL_AUTHORIZED:stale\n', 'x'.repeat(129)]) { // Duyệt từng mục trong danh sách 3 mục để xử lý độc lập.
    const child = dialog(); // Khai báo tiến trình con để lưu kết quả dialog.
    const pending = authorizeLocalStart({dialogPath: 'login.ps1', spawnDialog: () => child}); // Khai báo các yêu cầu đang chờ để lưu kết quả xác thực đăng nhập MQTT thật trước khi mở hệ thống.
    const rejected = assert.rejects(pending, /system was not opened/); // Khai báo rejected để lưu kết quả assert.rejects.
    child.stdout.write(output); // Gọi child.stdout.write để tiếp tục bước xử lý.
    child.emit('close', 0, null); // Gọi child.emit để tiếp tục bước xử lý.
    await rejected; // Chờ hoàn tất: Sử dụng rejected cho biểu thức đang xử lý.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
}); // Kết thúc bài kiểm thử.

test('dialog spawn errors fail closed', async () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const child = dialog(); // Khai báo tiến trình con để lưu kết quả dialog.
  const pending = authorizeLocalStart({dialogPath: 'login.ps1', spawnDialog: () => child}); // Khai báo các yêu cầu đang chờ để lưu kết quả xác thực đăng nhập MQTT thật trước khi mở hệ thống.
  const rejected = assert.rejects(pending, /Cannot open login/); // Khai báo rejected để lưu kết quả assert.rejects.
  child.emit('error', Error('private error details')); // Gọi child.emit để tiếp tục bước xử lý.
  await rejected; // Chờ hoàn tất: Sử dụng rejected cho biểu thức đang xử lý.
}); // Kết thúc bài kiểm thử.

test('shutdown signals only its own dialog, removes its marker and cannot accept a late approval', async () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const child = dialog(); // Khai báo tiến trình con để lưu kết quả dialog.
  const abort = new AbortController(); // Khai báo abort để lưu kết quả AbortController.
  const pending = authorizeLocalStart({dialogPath: 'login.ps1', signal: abort.signal, spawnDialog: (executable, args) => { // Khai báo các yêu cầu đang chờ để lưu kết quả xác thực đăng nhập MQTT thật trước khi mở hệ thống.
    child.token = args[args.indexOf('-ApprovalToken') + 1]; // Cập nhật mã truy cập bằng [].
    child.cancelFile = args[args.indexOf('-CancelFile') + 1]; // Cập nhật tệp báo hủy đăng nhập bằng [].
    return child; // Trả về tiến trình con cho nơi gọi.
  }}); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  const rejected = assert.rejects(pending, /system was not opened/); // Khai báo rejected để lưu kết quả assert.rejects.
  abort.abort(); // Gọi abort.abort để tiếp tục bước xử lý.
  assert.equal(fs.readFileSync(child.cancelFile, 'utf8'), 'cancel'); // Xác nhận kết quả fs.readFileSync bằng chuỗi "cancel".
  child.stdout.write('CNC_LOCAL_AUTHORIZED:' + child.token + '\n'); // Gọi child.stdout.write để tiếp tục bước xử lý.
  child.emit('close', 0, null); // Gọi child.emit để tiếp tục bước xử lý.
  await rejected; // Chờ hoàn tất: Sử dụng rejected cho biểu thức đang xử lý.
  assert.equal(fs.existsSync(child.cancelFile), false); // Xác nhận đường dẫn đã tồn tại bằng sai.
}); // Kết thúc bài kiểm thử.

test('already-cancelled startup creates no dialog', async () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const abort = new AbortController(); // Khai báo abort để lưu kết quả AbortController.
  abort.abort(); // Gọi abort.abort để tiếp tục bước xử lý.
  await assert.rejects(authorizeLocalStart({dialogPath: 'login.ps1', signal: abort.signal, // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
    spawnDialog: () => { assert.fail('must not spawn'); }}), /system was not opened/); // Đặt trường spawnDialog của đối tượng dữ liệu hoặc cấu hình.
}); // Kết thúc bài kiểm thử.
