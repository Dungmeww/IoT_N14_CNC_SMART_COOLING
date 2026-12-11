'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const fs = require('node:fs'); // Nạp node:fs để sử dụng fs.
const path = require('node:path'); // Nạp node:path để sử dụng path.
const {resolveLocalFirmwarePaths} = require('./mqtt-profile.cjs'); // Nạp ./mqtt-profile.cjs để sử dụng resolveLocalFirmwarePaths.
const root = path.resolve(__dirname, '..'); // Khai báo thư mục gốc để lưu kết quả path.resolve.

function resolveFirmwareOutput(options = {}) { // Hàm resolveFirmwareOutput: xử lý resolveFirmwareOutput trong mô-đun hiện tại.
  if (!options || typeof options !== 'object' || Array.isArray(options) || // Chỉ xử lý nhánh này khi không có hoặc không đúng tùy chọn xử lý hoặc kiểu dữ liệu của tùy chọn xử lý khác chuỗi "object" hoặc tùy chọn xử lý là mảng hoặc kết quả .some.
      Object.keys(options).some(key => !['profile', 'buildId', 'outputDir'].includes(key))) { // Gọi .some để tiếp tục bước xử lý.
    throw Error('Unsupported firmware output options'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  const profile = options.profile === undefined ? 'hivemq' : options.profile; // Khai báo hồ sơ cấu hình để lưu giá trị tùy điều kiện.
  if (profile === 'hivemq') { // Chỉ xử lý nhánh này khi hồ sơ cấu hình bằng chuỗi "hivemq".
    if (options.buildId !== undefined || options.outputDir !== undefined) { // Chỉ xử lý nhánh này khi mã build khác undefined hoặc thư mục kết quả khác undefined.
      throw Error('HiveMQ generator output is fixed; use the Local profile for staging'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    return Object.freeze({profile, outputDir: path.join(root, 'firmware')}); // Trả về kết quả Object.freeze cho nơi gọi.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if (profile !== 'local') throw Error('Unsupported firmware output profile'); // Chỉ xử lý nhánh này khi hồ sơ cấu hình khác chuỗi "local".
  const local = resolveLocalFirmwarePaths(options.buildId); // Khai báo local để lưu kết quả tính các đường dẫn build Local từ mã build đã kiểm tra.
  const outputDir = local.firmwareWorkspace; // Khai báo thư mục kết quả để lưu firmwareWorkspace.
  // An explicit output must match the descriptor exactly, never replace it.
  if (options.outputDir !== undefined && (typeof options.outputDir !== 'string' || // Kiểm nhóm điều kiện về thư mục kết quả, isAbsolute, toLowerCase, normalize; chỉ chạy nhánh khi biểu thức đúng.
      !path.isAbsolute(options.outputDir) || path.normalize(options.outputDir).toLowerCase() !== outputDir.toLowerCase())) { // Kiểm tra không có hoặc không đúng kết quả path.isAbsolute.
    throw Error('Local firmware output must match the selected build workspace'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  return Object.freeze({profile, outputDir, buildDir: local.buildDir, // Trả về kết quả Object.freeze cho nơi gọi.
    // IoT-CNC/profiles/local/builds/<ID>: five levels below LocalAppData.
    anchor: path.resolve(local.buildDir, '../../../../..')}); // Đặt trường anchor của đối tượng dữ liệu hoặc cấu hình.
} // Kết thúc hàm resolveFirmwareOutput.

function assertDirectory(directory) { // Hàm assertDirectory: xử lý assertDirectory trong mô-đun hiện tại.
  const stat = fs.lstatSync(directory); // Khai báo stat để lưu kết quả fs.lstatSync.
  if (stat.isSymbolicLink() || !stat.isDirectory() || // Chỉ xử lý nhánh này khi kết quả stat.isSymbolicLink hoặc không có hoặc không đúng kết quả stat.isDirectory hoặc kết quả .toLowerCase khác kết quả .toLowerCase.
      fs.realpathSync.native(directory).toLowerCase() !== path.resolve(directory).toLowerCase()) { // Tiếp tục đối chiếu kết quả .toLowerCase khác kết quả .toLowerCase.
    throw Error('Firmware output directory contains a link or unexpected path'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc hàm assertDirectory.

function prepareFirmwareDirectory(options = {}) { // Hàm prepareFirmwareDirectory: xử lý prepareFirmwareDirectory trong mô-đun hiện tại.
  const plan = resolveFirmwareOutput(options); // Khai báo kế hoạch biên dịch để lưu kết quả resolveFirmwareOutput.
  if (plan.profile === 'hivemq') return plan; // Chỉ xử lý nhánh này khi hồ sơ cấu hình bằng chuỗi "hivemq".
  // Inspect every existing ancestor before mkdir; do not follow a junction into
  // source or another build. LocalAppData itself must already exist.
  let current = path.parse(plan.anchor).root; // Khai báo current để lưu thư mục gốc.
  assertDirectory(current); // Gọi assertDirectory để tiếp tục bước xử lý.
  for (const part of path.relative(current, plan.anchor).split(path.sep).filter(Boolean)) { // Duyệt từng mục trong kết quả .filter để xử lý độc lập.
    current = path.join(current, part); // Cập nhật current bằng kết quả path.join.
    assertDirectory(current); // Gọi assertDirectory để tiếp tục bước xử lý.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  const buildsDir = path.dirname(plan.buildDir); // Khai báo buildsDir để lưu kết quả path.dirname.
  for (const part of path.relative(plan.anchor, buildsDir).split(path.sep)) { // Duyệt từng mục trong kết quả .split để xử lý độc lập.
    current = path.join(current, part); // Cập nhật current bằng kết quả path.join.
    // Read-only check. The DACL helper owns all Local directory creation.
    try { assertDirectory(current); } // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    catch (error) { if (error.code === 'ENOENT') break; throw error; } // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  // Lazy import: HiveMQ never invokes or depends on the Windows helper.
  // Create/verify protected directories before the generator writes any file.
  try { require('./local-staging.cjs').prepareLocalStaging(options.buildId); } // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  catch (error) { // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
    if (error.code === 'STAGING_EXISTS') error.code = 'EEXIST'; // Chỉ xử lý nhánh này khi mã kết quả hoặc mã nguồn bằng chuỗi "STAGING_EXISTS".
    throw error; // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  return plan; // Trả về kế hoạch biên dịch cho nơi gọi.
} // Kết thúc hàm prepareFirmwareDirectory.

module.exports = {resolveFirmwareOutput, prepareFirmwareDirectory}; // Cập nhật exports bằng đối tượng dữ liệu.
