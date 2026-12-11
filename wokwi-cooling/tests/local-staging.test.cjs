'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi lập trình sớm.
const test = require('node:test'); // Nạp node:test để sử dụng test.
const assert = require('node:assert/strict'); // Nạp node:assert/strict để sử dụng assert.
const fs = require('node:fs'); // Nạp node:fs để sử dụng fs.
const path = require('node:path'); // Nạp node:path để sử dụng path.
const {spawnSync} = require('node:child_process'); // Nạp node:child_process để sử dụng spawnSync.
const {randomUUID} = require('node:crypto'); // Nạp node:crypto để sử dụng randomUUID.
const {loadMqttProfile: napHoSoMqtt, resolveLocalFirmwarePaths: layDuongDanFirmwareLocal} = require('../scripts/mqtt-profile.cjs'); // Đặt tên tiếng Việt cho hai hàm dùng chung, giữ nguyên tên xuất của mô-đun.
const {prepareLocalStaging: chuanBiThuMucLocal, inspectLocalStaging: kiemTraThuMucLocal} = require('../scripts/local-staging.cjs'); // Đặt tên tiếng Việt cho hàm tạo và kiểm tra thư mục biên dịch Local.
const windows = process.platform === 'win32'; // Chỉ cho chạy các bài kiểm quyền Windows trên hệ điều hành tương ứng.
const live = windows && process.env.CNC_STAGING_LOCAL_TEST === '1'; // Chỉ tạo thư mục Local thật khi bật rõ chế độ kiểm thử này.
const powershell = path.join(process.env.SystemRoot || 'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe'); // Xác định PowerShell hệ thống để chạy các bước kiểm tra quyền.
const flags = ['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File']; // Chạy tệp PowerShell kiểm thử không tương tác và không nạp hồ sơ cá nhân.

test('invalid IDs and unsupported requests cannot prepare Local staging', {skip: !windows}, () => { // Kiểm các mã build sai đều bị từ chối trước khi tạo thư mục.
  for (const id of [undefined, null, '', '../escape', 'C:\\source', 'a/b', {password: 'test-only-marker'}]) { // Thử mã thiếu, rỗng, vượt thư mục, đường dẫn tuyệt đối và đối tượng không được hỗ trợ.
    assert.throws(() => chuanBiThuMucLocal(id)); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  } // Kết thúc danh sách đầu vào không hợp lệ.
}); // Kết thúc bài kiểm từ chối mã build sai.

test('Windows DACL checks cover ownership, inheritance, excess rights, child file and junction', {skip: !windows}, () => { // Kiểm quyền truy cập, chủ sở hữu, kế thừa và liên kết chuyển hướng thư mục.
  const result = spawnSync(powershell,[...flags,path.join(__dirname,'local-staging-checks.ps1')],{windowsHide:true,timeout:15000,maxBuffer:65536}); // Chạy bộ tình huống quyền Windows, ẩn cửa sổ và chờ tối đa 15 giây.
  assert.ok(!result.error && result.status === 0 && result.stderr.length === 0, 'Metadata fixture checks failed; raw diagnostics suppressed'); // Yêu cầu không có hoặc không đúng thông tin lỗi và kết quả trạng thái bằng 0 và độ dài dữ liệu bằng 0.
  const report = JSON.parse(result.stdout.toString()); // Đọc báo cáo metadata JSON từ tiến trình kiểm quyền.
  assert.equal(report.checks.length,14); // Xác nhận độ dài dữ liệu bằng 14.
  assert.equal(report.fixture_removed,true); // Xác nhận fixture_removed bằng đúng.
  console.log('STAGING_GUARD_EVIDENCE ' + JSON.stringify(report)); // In bằng chứng metadata để lưu trong báo cáo kiểm thử.
}); // Kết thúc bài kiểm quyền thư mục Windows.

test('pipe entry refuses source-root redirection and malformed protocol without changing permissions', {skip: !windows}, () => { // Kiểm giao thức tiến trình từ chối tạo sai vị trí mà không đổi quyền nguồn.
  const profile = napHoSoMqtt('local'); // Đọc vị trí hồ sơ Local riêng ngoài thư mục mã nguồn.
  for (const [request, expected] of [ // Ghép từng yêu cầu sai với mã lỗi bắt buộc phải nhận.
    [{schemaVersion:1,operation:'create',buildId:'acl-negative',expectedRoot:path.resolve(__dirname,'..')}, 'PATH_REJECTED'], // Từ chối dùng thư mục mã nguồn thay cho thư mục riêng Local.
    [{schemaVersion:1,operation:'create',buildId:'../escape',expectedRoot:profile.paths.privateRoot}, 'INPUT_REJECTED'], // Từ chối mã build có thao tác lùi thư mục.
    [{schemaVersion:1,operation:'create',buildId:null,expectedRoot:profile.paths.privateRoot}, 'INPUT_REJECTED'] // Từ chối yêu cầu tạo thư mục khi không có mã build.
  ]) { // Duyệt ba yêu cầu không hợp lệ đã khai báo.
    const result=spawnSync(powershell,[...flags,path.resolve(__dirname,'../scripts/local-staging.ps1')],{windowsHide:true,timeout:15000,maxBuffer:65536,input:JSON.stringify(request)}); // Gửi yêu cầu JSON qua đầu vào chuẩn của helper, không mở giao diện.
    assert.ok(!result.error && result.status === 1 && result.stdout.length === 0 && result.stderr.toString() === 'CNC_STAGING_ERROR:' + expected); // Yêu cầu không có hoặc không đúng thông tin lỗi và kết quả trạng thái bằng 1 và độ dài dữ liệu bằng 0 và kết quả result.stderr.toString bằng chuỗi "CNC_STAGING_ERROR:" cộng kết quả mong đợi.
  } // Kết thúc kiểm tra các yêu cầu sai giao thức hoặc đường dẫn.
}); // Kết thúc bài kiểm bảo vệ điểm vào tiến trình.

test('create and inspect real staging; retain protected roots and remove only the empty test build', {skip: !live}, () => { // Kiểm tạo thư mục Local thật và chỉ dọn thư mục rỗng do bài kiểm tạo ra.
  const buildId='acl-check-'+randomUUID().replaceAll('-',''); // Tạo mã build thử riêng để tránh trùng bản chính hoặc bài kiểm khác.
  const selected=layDuongDanFirmwareLocal(buildId); // Xác định các đường dẫn của build thử mà chưa tạo tệp.
  const profile=napHoSoMqtt('local'); // Đọc thư mục gốc Local dùng để đối chiếu phạm vi dọn dẹp.
  let owned=false; // Chỉ cho dọn thư mục sau khi bài kiểm đã tự tạo thành công.
  try { // Luôn đi qua phần dọn dẹp ngay cả khi một phép kiểm thất bại.
    const created=chuanBiThuMucLocal(buildId); owned=true; // Tạo staging có bảo vệ và ghi nhận quyền sở hữu của bài kiểm đối với thư mục thử.
    assert.equal(created.directories.length,4); // Xác nhận độ dài dữ liệu bằng 4.
    const audited=kiemTraThuMucLocal(buildId); // Khai báo audited để lưu kết quả kiemTraThuMucLocal.
    for (const directory of audited.directories) { // Xác minh riêng từng thư mục trong kết quả kiểm quyền.
      assert.equal(directory.verified,true); // Xác nhận cờ đã xác minh bằng đúng.
      assert.equal(directory.protected,true); // Xác nhận cờ không kế thừa quyền bằng đúng.
      assert.equal(directory.rules.length,2); // Chỉ cho phép đúng hai quy tắc truy cập.
      assert.deepEqual(directory.rules.map(r=>r.sid).sort(), [directory.owner,'S-1-5-18'].sort()); // Chỉ chấp nhận chủ sở hữu và tài khoản SYSTEM.
      assert.ok(directory.rules.every(r=>r.rights==='FullControl' && r.type==='Allow' && !r.inherited && r.inheritance==='ContainerInherit, ObjectInherit' && r.propagation==='None')); // Kiểm quyền toàn phần, không kế thừa từ cha và áp dụng đúng cho tệp/thư mục con.
    } // Kết thúc xác minh quyền của các thư mục.
    assert.deepEqual(audited.directories.map(d=>d.sddl),created.directories.map(d=>d.sddl)); // Đối chiếu toàn bộ cấu trúc kết quả audited.directories.map với kết quả created.directories.map.
    assert.deepEqual(fs.readdirSync(selected.firmwareWorkspace),[]); // Đối chiếu toàn bộ cấu trúc kết quả fs.readdirSync với danh sách 0 mục.
    assert.deepEqual(fs.readdirSync(selected.buildDir),['firmware']); // Đối chiếu toàn bộ cấu trúc kết quả fs.readdirSync với danh sách 1 mục.
    assert.throws(()=>chuanBiThuMucLocal(buildId),{code:'STAGING_EXISTS'}); // Không cho tạo đè staging đã tồn tại.
    assert.deepEqual(kiemTraThuMucLocal(buildId).directories.map(d=>d.sddl),created.directories.map(d=>d.sddl)); // Đối chiếu toàn bộ cấu trúc kết quả .directories.map với kết quả created.directories.map.
    console.log('LOCAL_STAGING_EVIDENCE '+JSON.stringify({buildId,created:created.created,directories:audited.directories,no_header_source_or_artifact_created:true})); // Ghi bằng chứng metadata, không ghi mật khẩu hay nội dung header.
  } finally { // Dọn staging thử dù thành công hay có xác nhận thất bại.
    if (owned) { // Chỉ dọn nếu chính bài kiểm đã tạo staging.
      // Chỉ xóa thư mục rỗng; dừng an toàn nếu tiến trình khác đã thêm tệp.
      assert.equal(path.dirname(selected.buildDir).toLowerCase(),profile.paths.buildsDir.toLowerCase()); // Xác nhận kết quả .toLowerCase bằng kết quả profile.paths.buildsDir.toLowerCase.
      assert.match(path.basename(selected.buildDir),/^acl-check-[0-9a-f]{32}$/); // Chỉ nhận thư mục có mã thử ngẫu nhiên đúng định dạng.
      assert.equal(fs.realpathSync.native(selected.firmwareWorkspace).toLowerCase(),selected.firmwareWorkspace.toLowerCase()); // Không dọn nếu đường dẫn thực bị chuyển hướng sang vị trí khác.
      fs.rmdirSync(selected.firmwareWorkspace); fs.rmdirSync(selected.buildDir); // Xóa lần lượt hai thư mục rỗng; giữ lại thư mục gốc Local dùng chung.
    } // Kết thúc dọn các thư mục do bài kiểm sở hữu.
  } // Kết thúc khối luôn thực hiện dọn dẹp.
  const retained=kiemTraThuMucLocal(); // Khai báo retained để lưu kết quả kiemTraThuMucLocal.
  assert.equal(retained.directories.length,2); // Xác nhận độ dài dữ liệu bằng 2.
  console.log('RETAINED_STAGING_EVIDENCE '+JSON.stringify({directories:retained.directories,test_build_removed:!fs.existsSync(selected.buildDir)})); // Ghi bằng chứng thư mục dùng chung còn nguyên và build thử đã được dọn.
}); // Kết thúc bài kiểm vòng đời staging Local thật.
