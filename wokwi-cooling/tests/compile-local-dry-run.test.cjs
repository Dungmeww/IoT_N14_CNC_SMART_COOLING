'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const test=require('node:test'),assert=require('node:assert/strict'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert.
const fs=require('node:fs'),path=require('node:path').win32,vm=require('node:vm'); // Nạp node:fs để sử dụng fs; Nạp node:vm để sử dụng vm.
const {spawnSync}=require('node:child_process'); // Nạp node:child_process để sử dụng spawnSync.
const {planLocalCompile,parseDryRunArgs}=require('../scripts/compile-local-dry-run.cjs'); // Nạp ../scripts/compile-local-dry-run.cjs để sử dụng planLocalCompile, parseDryRunArgs.
const profileApi=require('../scripts/mqtt-profile.cjs'); // Nạp ../scripts/mqtt-profile.cjs để sử dụng profileApi.
const prepared=require('../evidence/toolchain/prepared.json'); // Nạp ../evidence/toolchain/prepared.json để sử dụng prepared.
const root=path.resolve(__dirname,'..'); // Khai báo thư mục gốc để lưu kết quả path.resolve.
const id='dryrun-20261201-no-compile'; // Khai báo mã nhận diện để lưu chuỗi "dryrun-20261201-no-compile".
function isolated(metadata=prepared){ // Hàm isolated: xử lý isolated trong mô-đun hiện tại.
  const imports=[],module={exports:{}}; // Khai báo các mô-đun được nạp để lưu danh sách 0 mục; Khai báo mô-đun để lưu đối tượng dữ liệu.
  vm.runInNewContext(fs.readFileSync(path.join(root,'scripts/compile-local-dry-run.cjs'),'utf8'),{ // Gọi vm.runInNewContext để tiếp tục bước xử lý.
    module,__dirname:path.join(root,'scripts'),require(name){ // Đặt trường mô-đun của đối tượng dữ liệu hoặc cấu hình.
      imports.push(name); // Lưu mục mới vào các mô-đun được nạp.
      if(name==='node:path')return {win32:path}; // Chỉ xử lý nhánh này khi tên mục bằng chuỗi "node:path".
      if(name==='./mqtt-profile.cjs')return profileApi; // Chỉ xử lý nhánh này khi tên mục bằng chuỗi "./mqtt-profile.cjs".
      if(name==='../evidence/toolchain/prepared.json')return structuredClone(metadata); // Chỉ xử lý nhánh này khi tên mục bằng chuỗi "../evidence/toolchain/prepared.json".
      throw Error('Unexpected IO/execution dependency'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  });return {api:module.exports,imports}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm isolated.

test('Local staging/output/manifest/pin and sensitive copy stay outside HiveMQ source',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const plan=planLocalCompile(id),local=profileApi.loadMqttProfile('local'),hive=profileApi.loadMqttProfile(); // Khai báo kế hoạch biên dịch để lưu kết quả lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch; Khai báo local để lưu kết quả profileApi.loadMqttProfile; Khai báo hive để lưu kết quả profileApi.loadMqttProfile.
  const selected=profileApi.resolveLocalFirmwarePaths(id); // Khai báo lựa chọn build để lưu kết quả profileApi.resolveLocalFirmwarePaths.
  assert.equal(plan.status,'PLAN_ONLY_NOT_BUILD_READY');assert.equal(plan.executed,false); // Xác nhận kết quả trạng thái bằng chuỗi "PLAN_ONLY_NOT_BUILD_READY".
  assert.equal(plan.paths.sourceDir,selected.firmwareWorkspace); // Xác nhận thư mục nguồn bằng firmwareWorkspace.
  assert.equal(plan.paths.stagingDir,path.join(selected.buildDir,'sketch')); // Xác nhận thư mục biên dịch tạm bằng kết quả path.join.
  assert.equal(plan.paths.outputDir,path.join(selected.buildDir,'build')); // Xác nhận thư mục kết quả bằng kết quả path.join.
  assert.equal(plan.paths.manifestFile,selected.manifestFile);assert.equal(plan.paths.pinFile,local.paths.pinFile); // Xác nhận tệp kê hash bằng tệp kê hash.
  assert.notEqual(plan.paths.pinFile,hive.paths.pinFile); // Xác nhận hai giá trị khác nhau.
  for(const [name,value] of Object.entries(plan.paths)){ // Duyệt từng mục trong kết quả Object.entries để xử lý độc lập.
    if(name==='privateRoot')continue; // Chỉ xử lý nhánh này khi tên mục bằng chuỗi "privateRoot".
    assert.ok(value.toLowerCase().startsWith(local.paths.privateRoot.toLowerCase()+'\\')); // Yêu cầu kết quả .startsWith.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  assert.equal(path.basename(plan.sourceCopies[0].to),path.basename(plan.paths.stagingDir)+'.ino'); // Xác nhận kết quả path.basename bằng kết quả path.basename cộng chuỗi ".ino".
  assert.equal(plan.temporaryHeaderCopy.from,path.join(selected.firmwareWorkspace,'mqtt_private.h')); // Xác nhận from bằng kết quả path.join.
  assert.equal(plan.temporaryHeaderCopy.to,path.join(plan.paths.stagingDir,'mqtt_private.h')); // Xác nhận to bằng kết quả path.join.
  assert.deepEqual(plan.cleanup.alwaysRemoveHeaders,[plan.temporaryHeaderCopy.to,plan.temporaryHeaderCopy.from]); // Đối chiếu toàn bộ cấu trúc alwaysRemoveHeaders với danh sách 2 mục.
  assert.equal(plan.pinPolicy.writeInDryRun,false);assert.equal(plan.executionGate.implemented,false); // Xác nhận writeInDryRun bằng sai.
}); // Kết thúc bài kiểm thử.

test('preview uses pinned CLI, private cache/temp/config/logs, without shell or secret arguments',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const plan=planLocalCompile(id),args=plan.commandPreview.argv; // Khai báo kế hoạch biên dịch để lưu kết quả lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch; Khai báo tham số chạy để lưu tham số tiến trình.
  assert.equal(plan.toolchain.declaredVersion,'1.3.1');assert.equal(plan.toolchain.liveVerificationPerformed,false); // Xác nhận declaredVersion bằng chuỗi "1.3.1".
  assert.equal(args[args.indexOf('--config-file')+1],plan.paths.configFile); // Xác nhận [] bằng tệp cấu hình.
  assert.notEqual(plan.paths.configFile,prepared.config); // Xác nhận hai giá trị khác nhau.
  assert.equal(args[args.indexOf('--build-path')+1],plan.paths.outputDir); // Xác nhận [] bằng thư mục kết quả.
  assert.equal(args.at(-1),plan.paths.stagingDir); // Xác nhận kết quả args.at bằng thư mục biên dịch tạm.
  assert.equal(plan.commandPreview.shell,false); // Xác nhận shell bằng sai.
  assert.deepEqual(plan.commandPreview.environmentPolicy.dropPrefixes,['ARDUINO_']); // Đối chiếu toàn bộ cấu trúc dropPrefixes với danh sách 1 mục.
  assert.equal(plan.commandPreview.environmentPolicy.set.TEMP,plan.paths.tempDir); // Xác nhận TEMP bằng thư mục tạm.
  assert.equal(plan.cliConfigPreview.build_cache.path,plan.paths.cacheDir); // Xác nhận đường dẫn bằng thư mục bộ đệm biên dịch.
  assert.deepEqual(plan.cliConfigPreview.build_cache.extra_paths,[]); // Đối chiếu toàn bộ cấu trúc extra_paths với danh sách 0 mục.
  assert.equal(plan.cliConfigPreview.sketch.always_export_binaries,false); // Xác nhận always_export_binaries bằng sai.
  assert.ok(!args.some(a=>a==='--export-binaries'||a==='--upload'||a==='--preprocess'||a.startsWith('-D'))); // Yêu cầu không có hoặc không đúng kết quả args.some.
}); // Kết thúc bài kiểm thử.

test('no dry-run flag, unknown/duplicate args, ID traversal and output overrides are rejected',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  assert.equal(parseDryRunArgs(['--dry-run','--build-id',id]),id); // Xác nhận kết quả kiểm cú pháp tham số lập kế hoạch biên dịch bằng mã nhận diện.
  for(const args of [[],['--build-id',id],['--dry-run'],['--dry-run','--build-id'], // Duyệt từng mục trong danh sách 10 mục để xử lý độc lập.
    ['--dry-run','--dry-run','--build-id',id],['--dry-run','--build-id',id,'--execute'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
    ['--dry-run','--build-id',id,'--build-id','other'],['--dry-run','--build-id','../escape'], // Khai báo các mục dữ liệu dùng trong bước xử lý.
    ['--dry-run','--build-id',id,'--output-dir',root],['--dry-run','--profile','hivemq','--build-id',id]]){ // Khai báo các mục dữ liệu dùng trong bước xử lý.
    assert.throws(()=>parseDryRunArgs(args)); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  for(const bad of [undefined,null,'','../escape','C:\\source',{}])assert.throws(()=>planLocalCompile(bad)); // Duyệt từng mục trong danh sách 6 mục để xử lý độc lập.
  assert.throws(()=>planLocalCompile(id,{password:'test-only-marker'})); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
}); // Kết thúc bài kiểm thử.

test('plan is immutable and does not freeze or mutate cached toolchain metadata',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const before=JSON.stringify(prepared),plan=planLocalCompile(id); // Khai báo dữ liệu trước thao tác để lưu kết quả JSON.stringify; Khai báo kế hoạch biên dịch để lưu kết quả lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch.
  assert.throws(()=>{plan.paths.pinFile='source';},TypeError); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  assert.throws(()=>{plan.commandPreview.argv.push('--upload');},TypeError); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  assert.throws(()=>{plan.toolchain.libraries.push('other');},TypeError); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  assert.equal(JSON.stringify(prepared),before);assert.equal(Object.isFrozen(prepared.requested_libraries),false); // Xác nhận kết quả JSON.stringify bằng dữ liệu trước thao tác.
}); // Kết thúc bài kiểm thử.

test('isolated planner needs only path plus public descriptors; no I/O/executor/credential imports',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const {api,imports}=isolated();api.planLocalCompile(id);api.parseDryRunArgs(['--dry-run','--build-id',id]); // Khai báo api, các mô-đun được nạp để lưu kết quả isolated.
  assert.deepEqual(imports,['node:path','./mqtt-profile.cjs','../evidence/toolchain/prepared.json']); // Đối chiếu toàn bộ cấu trúc các mô-đun được nạp với danh sách 3 mục.
  for(const change of [{cli_version:'other'},{core:'other'},{cli_sha256:'bad'},{cli:'C:\\other.exe'},{requested_libraries:[]}]){ // Duyệt từng mục trong danh sách 5 mục để xử lý độc lập.
    assert.throws(()=>isolated({...prepared,...change}).api.planLocalCompile(id),/pinned toolchain/); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
}); // Kết thúc bài kiểm thử.

test('actual CLI dry-run creates no Local output/pin; omitted flag cannot execute',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const selected=profileApi.resolveLocalFirmwarePaths(id),profile=profileApi.loadMqttProfile('local'); // Khai báo lựa chọn build để lưu kết quả profileApi.resolveLocalFirmwarePaths; Khai báo hồ sơ cấu hình để lưu kết quả profileApi.loadMqttProfile.
  assert.equal(fs.existsSync(selected.buildDir),false); // Xác nhận đường dẫn đã tồn tại bằng sai.
  const pinBefore=fs.existsSync(profile.paths.pinFile)?fs.readFileSync(profile.paths.pinFile):null; // Khai báo pinBefore để lưu giá trị tùy điều kiện.
  const script=path.join(root,'scripts/compile-local-dry-run.cjs'); // Khai báo script để lưu kết quả path.join.
  const good=spawnSync(process.execPath,[script,'--dry-run','--build-id',id],{windowsHide:true,encoding:'utf8'}); // Khai báo good để lưu kết quả spawnSync.
  assert.equal(good.status,0);assert.equal(good.stderr,''); // Xác nhận kết quả trạng thái bằng 0.
  const result=JSON.parse(good.stdout);assert.equal(result.executed,false);assert.deepEqual(result.filesCreated,[]); // Khai báo kết quả xử lý để lưu kết quả JSON.parse.
  const bad=spawnSync(process.execPath,[script,'--build-id',id],{windowsHide:true,encoding:'utf8'}); // Khai báo bad để lưu kết quả spawnSync.
  assert.equal(bad.status,1);assert.equal(bad.stdout,''); // Xác nhận kết quả trạng thái bằng 1.
  assert.equal(fs.existsSync(selected.buildDir),false); // Xác nhận đường dẫn đã tồn tại bằng sai.
  if(pinBefore)assert.ok(fs.readFileSync(profile.paths.pinFile).equals(pinBefore)); // Chỉ xử lý nhánh này khi pinBefore.
  else assert.equal(fs.existsSync(profile.paths.pinFile),false); // Xác nhận đường dẫn đã tồn tại bằng sai.
}); // Kết thúc bài kiểm thử.
