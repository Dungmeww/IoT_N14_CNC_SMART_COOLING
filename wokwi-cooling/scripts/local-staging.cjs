'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const path = require('node:path'); // Nạp node:path để sử dụng path.
const {spawnSync} = require('node:child_process'); // Nạp node:child_process để sử dụng spawnSync.
const {loadMqttProfile, resolveLocalFirmwarePaths} = require('./mqtt-profile.cjs'); // Nạp ./mqtt-profile.cjs để sử dụng loadMqttProfile, resolveLocalFirmwarePaths.

function stagingOperation(operation, buildId) { // Hàm stagingOperation: gửi thao tác tạo hoặc kiểm thư mục Local qua helper.
  // Local generator and standalone checks share this directory-only API.
  const profile = loadMqttProfile('local'); // Khai báo hồ sơ cấu hình để lưu kết quả nạp cấu hình broker, thiết bị và thư mục theo profile.
  const selected = buildId === undefined ? null : resolveLocalFirmwarePaths(buildId); // Khai báo lựa chọn build để lưu giá trị tùy điều kiện.
  if (operation === 'create' && !selected) throw Error('Local staging requires a build ID'); // Chỉ xử lý nhánh này khi loại thao tác bằng chuỗi "create" và không có hoặc không đúng lựa chọn build.
  if (process.platform !== 'win32') throw Error('Local staging requires Windows'); // Chỉ xử lý nhánh này khi platform khác chuỗi "win32".
  const executable = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'); // Khai báo đường dẫn chương trình thực thi để lưu kết quả path.join.
  const result = spawnSync(executable, ['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass', // Khai báo kết quả xử lý để lưu kết quả spawnSync.
    '-File',path.join(__dirname,'local-staging.ps1')], { // Cung cấp chuỗi "-File" cho cấu hình hoặc phép kiểm.
    windowsHide: true, stdio: ['pipe','pipe','pipe'], timeout: 15000, maxBuffer: 65536, // Đặt trường windowsHide của đối tượng dữ liệu hoặc cấu hình.
    input: JSON.stringify({schemaVersion: 1, operation, buildId: buildId === undefined ? null : buildId, // Đặt trường input của đối tượng dữ liệu hoặc cấu hình.
      expectedRoot: profile.paths.privateRoot}) // Đặt trường thư mục gốc bắt buộc của đối tượng dữ liệu hoặc cấu hình.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if (result.error || result.status !== 0 || result.stderr.length) { // Chỉ xử lý nhánh này khi thông tin lỗi hoặc kết quả trạng thái khác 0 hoặc độ dài dữ liệu.
    const error = Error('Local staging operation failed; no raw diagnostics exposed'); // Khai báo thông tin lỗi để lưu kết quả Error.
    const code = result.stderr?.toString('utf8'); // Khai báo mã kết quả hoặc mã nguồn để lưu kết quả result.stderr.toString.
    const allowed = ['INPUT_REJECTED','PATH_REJECTED','ACL_REJECTED','STAGING_EXISTS']; // Khai báo danh sách giá trị cho phép để lưu danh sách 4 mục.
    error.code = allowed.find(value => code === 'CNC_STAGING_ERROR:' + value) || 'STAGING_FAILED'; // Cập nhật mã kết quả hoặc mã nguồn bằng kết quả allowed.find hoặc chuỗi "STAGING_FAILED".
    throw error; // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  let report; // Khai báo báo cáo kiểm tra cho bước xử lý sau.
  try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    report = JSON.parse(result.stdout.toString('utf8')); // Cập nhật báo cáo kiểm tra bằng kết quả JSON.parse.
    const expected = [profile.paths.privateRoot, profile.paths.buildsDir]; // Khai báo kết quả mong đợi để lưu danh sách 2 mục.
    if (selected) expected.push(selected.buildDir, selected.firmwareWorkspace); // Chỉ xử lý nhánh này khi lựa chọn build.
    if (report.schemaVersion !== 1 || report.operation !== operation || report.verified !== true || // Kiểm nhóm điều kiện về phiên bản định dạng, loại thao tác, cờ đã xác minh, isArray, danh sách thư mục; chỉ chạy nhánh khi biểu thức đúng.
        !Array.isArray(report.directories) || report.directories.length !== expected.length || // Kiểm tra không có hoặc không đúng danh sách thư mục là mảng.
        report.directories.some((directory, i) => directory.verified !== true || directory.path.toLowerCase() !== expected[i].toLowerCase())) throw Error(); // Gọi report.directories.some để tiếp tục bước xử lý.
  } catch { throw Error('Invalid Local staging metadata response'); } // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  return report; // Metadata only: no secret/header/source/firmware file contents. | Trả về báo cáo kiểm tra cho nơi gọi.
} // Kết thúc hàm stagingOperation.

module.exports = { // Cập nhật exports bằng đối tượng dữ liệu.
  prepareLocalStaging: buildId => stagingOperation('create', buildId), // Đặt trường prepareLocalStaging của đối tượng dữ liệu hoặc cấu hình.
  inspectLocalStaging: buildId => stagingOperation('inspect', buildId) // Đặt trường inspectLocalStaging của đối tượng dữ liệu hoặc cấu hình.
}; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
