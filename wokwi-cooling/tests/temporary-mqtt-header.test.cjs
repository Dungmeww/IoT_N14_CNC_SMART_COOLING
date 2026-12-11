'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const test=require('node:test'),assert=require('node:assert/strict'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:vm để sử dụng vm.
const {spawnSync}=require('node:child_process'); // Nạp node:child_process để sử dụng spawnSync.
const {randomUUID,timingSafeEqual}=require('node:crypto'); // Nạp node:crypto để sử dụng randomUUID, timingSafeEqual.
const profileApi=require('../scripts/mqtt-profile.cjs'); // Nạp ../scripts/mqtt-profile.cjs để sử dụng profileApi.
const staging=require('../scripts/local-staging.cjs'); // Nạp ../scripts/local-staging.cjs để sử dụng staging.
const {withMqttCredential}=require('../scripts/mqtt-credentials.cjs'); // Nạp ../scripts/mqtt-credentials.cjs để sử dụng withMqttCredential.
const {withLocalMqttHeader}=require('../scripts/temporary-mqtt-header.cjs'); // Nạp ../scripts/temporary-mqtt-header.cjs để sử dụng withLocalMqttHeader.
const windows=process.platform==='win32',live=windows&&process.env.CNC_HEADER_LIVE_TEST==='1'; // Khai báo cờ hệ điều hành Windows để lưu platform bằng chuỗi "win32"; Khai báo cờ bật kiểm thử thật để lưu cờ hệ điều hành Windows và CNC_HEADER_LIVE_TEST bằng chuỗi "1".
const prefix=Buffer.from('#pragma once\n#define CNC_MQTT_USERNAME "cnc_esp32"\n#define CNC_MQTT_PASSWORD "'); // Khai báo prefix để lưu kết quả Buffer.from.
const suffix=Buffer.from('"\n'),owned=new Set(),observed=[]; // Khai báo suffix để lưu kết quả Buffer.from; Khai báo các tài nguyên do lượt kiểm thử tạo để lưu kết quả Set; Khai báo observed để lưu danh sách 0 mục.
const powershell=path.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe'); // Khai báo powershell để lưu kết quả path.join.
const flags=['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File']; // Khai báo các cờ chạy tiến trình để lưu danh sách 6 mục.
const message='Temporary MQTT header operation failed (details redacted)'; // Khai báo message để lưu chuỗi "Temporary MQTT header operation fai".
function fresh(){ // Hàm fresh: chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  const buildId='header-check-'+randomUUID().replaceAll('-',''); // Khai báo mã build để lưu chuỗi "header-check-" cộng kết quả .replaceAll.
  const paths=profileApi.resolveLocalFirmwarePaths(buildId); // Khai báo các đường dẫn để lưu kết quả profileApi.resolveLocalFirmwarePaths.
  staging.prepareLocalStaging(buildId);owned.add(paths.buildDir); // Gọi staging.prepareLocalStaging để tiếp tục bước xử lý.
  return {buildId,...paths,headerPath:path.join(paths.firmwareWorkspace,'mqtt_private.h')}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm fresh.
function moduleWith({provider,inspect=staging.inspectLocalStaging,fileSystem=fs,spawn=require('node:child_process').spawn}){ // Hàm moduleWith: xử lý moduleWith trong mô-đun hiện tại.
  const module={exports:{}}; // Khai báo mô-đun để lưu đối tượng dữ liệu.
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/temporary-mqtt-header.cjs'),'utf8'),{ // Gọi vm.runInNewContext để tiếp tục bước xử lý.
    module,Buffer,process,__dirname:path.resolve(__dirname,'../scripts'),require(id){ // Đặt trường mô-đun của đối tượng dữ liệu hoặc cấu hình.
      if(id==='node:fs')return fileSystem; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:fs".
      if(id==='node:path')return path; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:path".
      if(id==='node:child_process')return {spawn}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:child_process".
      if(id==='./mqtt-profile.cjs')return profileApi; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./mqtt-profile.cjs".
      if(id==='./local-staging.cjs')return {inspectLocalStaging:inspect}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./local-staging.cjs".
      if(id==='./mqtt-credentials.cjs')return {withMqttCredential:provider}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./mqtt-credentials.cjs".
      throw Error('Unexpected test dependency'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  });return module.exports; // Trả về exports cho nơi gọi.
} // Kết thúc hàm moduleWith.
test.after(()=>{ // Đăng ký bước dọn tài nguyên sau kiểm thử.
  const profile=windows?profileApi.loadMqttProfile('local'):null; // Khai báo hồ sơ cấu hình để lưu giá trị tùy điều kiện.
  for(const directory of owned){ // Duyệt từng mục trong các tài nguyên do lượt kiểm thử tạo để xử lý độc lập.
    assert.equal(path.dirname(directory).toLowerCase(),profile.paths.buildsDir.toLowerCase()); // Xác nhận kết quả .toLowerCase bằng kết quả profile.paths.buildsDir.toLowerCase.
    assert.match(path.basename(directory),/^header-check-[0-9a-f]{32}$/); // Kiểm tra kết quả path.basename đúng mẫu quy định.
    const workspace=path.join(directory,'firmware'); // Khai báo workspace để lưu kết quả path.join.
    assert.equal(fs.realpathSync.native(workspace).toLowerCase(),workspace.toLowerCase()); // Xác nhận kết quả .toLowerCase bằng kết quả workspace.toLowerCase.
    // Never recursively delete: any unexpected remaining header fails cleanup.
    assert.deepEqual(fs.readdirSync(workspace),[]); // Đối chiếu toàn bộ cấu trúc kết quả fs.readdirSync với danh sách 0 mục.
    fs.rmdirSync(workspace);fs.rmdirSync(directory); // Dọn tệp hoặc thư mục đã xác minh thuộc phạm vi xử lý.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(observed.length)console.log('TEMPORARY_HEADER_EVIDENCE '+JSON.stringify({cases:observed,own_build_directories_removed:true})); // Chỉ xử lý nhánh này khi độ dài dữ liệu.
}); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

test('invalid IDs/callback are rejected without credential or filesystem writes',{skip:!windows},async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  for(const id of [undefined,null,'','../escape','a/b',{password:'test-only-marker'}]){ // Duyệt từng mục trong danh sách 6 mục để xử lý độc lập.
    await assert.rejects(withLocalMqttHeader(id,()=>{}),{message}); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  await assert.rejects(withLocalMqttHeader('valid',null),{message}); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
}); // Kết thúc bài kiểm thử.

test('bad staging or pre-existing header is refused before provider/child access',{skip:!windows},async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  for(const mode of ['acl','exists']){ // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
    let providers=0,children=0; // Khai báo providers để lưu 0; Khai báo children để lưu 0.
    const fakeFs=Object.create(fs);fakeFs.lstatSync=()=>({}); // Khai báo API tệp giả lập dùng trong kiểm thử để lưu kết quả Object.create.
    const api=moduleWith({fileSystem:fakeFs,inspect:()=>{if(mode==='acl')throw Error('ACL rejected');}, // Khai báo api để lưu kết quả moduleWith.
      provider:()=>{providers++;throw Error('must not call');},spawn:()=>{children++;throw Error('must not call');}}); // Đặt trường provider của đối tượng dữ liệu hoặc cấu hình.
    await assert.rejects(api.withLocalMqttHeader('test-guard',()=>{}),{message}); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
    assert.equal(providers,0);assert.equal(children,0); // Xác nhận providers bằng 0.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
}); // Kết thúc bài kiểm thử.

test('helper failure after creating/writing a synthetic header removes it and wipes input',{skip:!live},()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const selected=fresh(); // Khai báo lựa chọn build để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  const result=spawnSync(powershell,[...flags,path.join(__dirname,'temporary-header-fault.ps1'),'-BuildId',selected.buildId], // Khai báo kết quả xử lý để lưu kết quả spawnSync.
    {windowsHide:true,timeout:20000,maxBuffer:16384}); // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
  assert.ok(!result.error&&result.status===0&&result.stderr.length===0,'Helper fault test failed; raw diagnostics suppressed'); // Yêu cầu không có hoặc không đúng thông tin lỗi và kết quả trạng thái bằng 0 và độ dài dữ liệu bằng 0.
  const report=JSON.parse(result.stdout.toString()); // Khai báo báo cáo kiểm tra để lưu kết quả JSON.parse.
  assert.ok(report.created&&report.removed&&report.input_buffer_zero&&report.after_write_error); // Yêu cầu created và removed và input_buffer_zero và after_write_error.
  assert.equal(fs.existsSync(selected.headerPath),false);observed.push({case:'helper_after_write_error',...report}); // Xác nhận đường dẫn đã tồn tại bằng sai.
}); // Kết thúc bài kiểm thử.

test('malformed private payload is rejected without creating a header',{skip:!live},()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const selected=fresh(),profile=profileApi.loadMqttProfile('local'); // Khai báo lựa chọn build để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử; Khai báo hồ sơ cấu hình để lưu kết quả profileApi.loadMqttProfile.
  const metadata=Buffer.from(JSON.stringify({schemaVersion:1,buildId:selected.buildId,expectedRoot:profile.paths.privateRoot,payloadLength:1})+'\n'); // Khai báo metadata để lưu kết quả Buffer.from.
  const result=spawnSync(powershell,[...flags,path.resolve(__dirname,'../scripts/temporary-mqtt-header.ps1')], // Khai báo kết quả xử lý để lưu kết quả spawnSync.
    {windowsHide:true,timeout:20000,maxBuffer:16384,input:Buffer.concat([metadata,Buffer.from([0])])}); // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
  assert.ok(!result.error&&result.status===1&&result.stderr.equals(Buffer.from('CNC_HEADER_ERROR:FORMAT_REJECTED'))); // Yêu cầu không có hoặc không đúng thông tin lỗi và kết quả trạng thái bằng 1 và kết quả result.stderr.equals.
  const report=JSON.parse(result.stdout.toString()); // Khai báo báo cáo kiểm tra để lưu kết quả JSON.parse.
  assert.ok(report.status==='CLOSED'&&!report.created&&!report.removed); // Yêu cầu kết quả trạng thái bằng chuỗi "CLOSED" và không có hoặc không đúng created và không có hoặc không đúng removed.
  assert.equal(fs.existsSync(selected.headerPath),false);observed.push({case:'malformed_payload',rejected:true,created:false}); // Xác nhận đường dẫn đã tồn tại bằng sai.
}); // Kết thúc bài kiểm thử.

test('provider rejection closes the waiting helper with no header left',{skip:!live},async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const selected=fresh(); // Khai báo lựa chọn build để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  const api=moduleWith({provider:async()=>{throw Error('provider error marker');}}); // Khai báo api để lưu kết quả moduleWith.
  await assert.rejects(api.withLocalMqttHeader(selected.buildId,()=>{assert.fail('must not consume');}),{message}); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
  assert.equal(fs.existsSync(selected.headerPath),false);observed.push({case:'provider_error',header_absent:true}); // Xác nhận đường dẫn đã tồn tại bằng sai.
}); // Kết thúc bài kiểm thử.

test('existing DPAPI becomes a private header only during callback; content matches in RAM and is removed',{skip:!live},async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const selected=fresh();let consumed=false,audit; // Khai báo lựa chọn build để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  const report=await withLocalMqttHeader(selected.buildId,async context=>{ // Khai báo báo cáo kiểm tra để lưu kết quả cấp header MQTT tạm và dọn header khi callback kết thúc.
    consumed=true;audit=context.audit;assert.equal(context.headerPath,selected.headerPath); // Cập nhật consumed bằng đúng.
    assert.ok(audit.protected&&audit.roundtrip_verified&&audit.rules.length===2); // Yêu cầu cờ không kế thừa quyền và roundtrip_verified và độ dài dữ liệu bằng 2.
    assert.deepEqual(audit.rules.map(r=>r.sid).sort(),[audit.owner,'S-1-5-18'].sort()); // Đối chiếu toàn bộ cấu trúc kết quả .sort với kết quả .sort.
    assert.ok(audit.rules.every(r=>r.rights==='FullControl'&&r.type==='Allow'&&!r.inherited)); // Yêu cầu kết quả audit.rules.every.
    const bytes=fs.readFileSync(context.headerPath); // Khai báo dữ liệu byte để lưu kết quả fs.readFileSync.
    try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
      await withMqttCredential('local','esp32',credential=>{ // Chờ hoàn tất: Cấp thông tin đăng nhập trong phạm vi callback rồi xóa bộ đệm.
        const expected=Buffer.concat([prefix,credential.password,suffix]); // Khai báo kết quả mong đợi để lưu kết quả Buffer.concat.
        try{assert.ok(bytes.length===expected.length&&timingSafeEqual(bytes,expected),'Private content comparison failed (redacted)');} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
        finally{expected.fill(0);} // Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
      }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    }finally{bytes.fill(0);} // Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  assert.ok(consumed&&report.removed&&!fs.existsSync(selected.headerPath)); // Yêu cầu consumed và removed và không có hoặc không đúng đường dẫn đã tồn tại.
  observed.push({case:'real_dpapi_success',buildId:selected.buildId,audit,compared_in_ram:true,removed:true}); // Lưu mục mới vào observed.
}); // Kết thúc bài kiểm thử.

test('consumer exception after real header exists is redacted and header is removed',{skip:!live},async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const selected=fresh();let present=false; // Khai báo lựa chọn build để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  await assert.rejects(withLocalMqttHeader(selected.buildId,context=>{ // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
    present=fs.existsSync(context.headerPath);throw Error('callback failure marker'); // Cập nhật present bằng đường dẫn đã tồn tại.
  }),{message}); // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
  assert.ok(present&&!fs.existsSync(selected.headerPath)); // Yêu cầu present và không có hoặc không đúng đường dẫn đã tồn tại.
  observed.push({case:'real_dpapi_consumer_error',existed_during_callback:present,removed:true,error_redacted:true}); // Lưu mục mới vào observed.
}); // Kết thúc bài kiểm thử.
