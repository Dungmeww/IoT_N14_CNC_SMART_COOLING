'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const test=require('node:test'),assert=require('node:assert/strict'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:vm để sử dụng vm.
const {spawn,spawnSync}=require('node:child_process'); // Nạp node:child_process để sử dụng spawn, spawnSync.
const {randomUUID}=require('node:crypto'); // Nạp node:crypto để sử dụng randomUUID.
const {EventEmitter}=require('node:events'); // Nạp node:events để sử dụng EventEmitter.
const {PassThrough,Writable}=require('node:stream'); // Nạp node:stream để sử dụng PassThrough, Writable.
const {buildFirmware}=require('../scripts/build-firmware.cjs'); // Nạp ../scripts/build-firmware.cjs để sử dụng buildFirmware.
const {planLocalCompile}=require('../scripts/compile-local-dry-run.cjs'); // Nạp ../scripts/compile-local-dry-run.cjs để sử dụng planLocalCompile.
const {prepareCompileWorkingDirs,withStagedHeaderCopy}=require('../scripts/compile-local-staging.cjs'); // Nạp ../scripts/compile-local-staging.cjs để sử dụng prepareCompileWorkingDirs, withStagedHeaderCopy.
const live=process.platform==='win32'&&process.env.CNC_COMPILE_STAGING_TEST==='1'; // Khai báo cờ bật kiểm thử thật để lưu platform bằng chuỗi "win32" và CNC_COMPILE_STAGING_TEST bằng chuỗi "1".
const owned=new Set(),evidence=[];let shared; // Khai báo các tài nguyên do lượt kiểm thử tạo để lưu kết quả Set; Khai báo bằng chứng kiểm thử để lưu danh sách 0 mục.
const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe'); // Khai báo đường dẫn chương trình thực thi để lưu kết quả path.join.
const flags=['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'compile-staging-fixture.ps1')]; // Khai báo các cờ chạy tiến trình để lưu danh sách 7 mục.
function fresh(){ // Hàm fresh: chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  const id='compile-check-'+randomUUID().replaceAll('-',''),plan=planLocalCompile(id);owned.add(plan.paths.buildDir); // Khai báo mã nhận diện để lưu chuỗi "compile-check-" cộng kết quả .replaceAll; Khai báo kế hoạch biên dịch để lưu kết quả lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch.
  buildFirmware({profile:'local',buildId:id});return plan; // Ghép firmware theo cấu hình và profile được chọn.
} // Kết thúc hàm fresh.
function prepared(){if(!shared){const plan=fresh();shared={plan,report:prepareCompileWorkingDirs(plan.buildId)};}return shared;} // Hàm prepared: chuẩn bị và tái sử dụng kế hoạch biên dịch giả lập cho bài kiểm.
async function withFakeSource(plan,consume){ // Hàm withFakeSource: cấp nguồn header giả trong phạm vi kiểm thử rồi dọn sau khi dùng.
  const child=spawn(exe,[...flags,'-BuildId',plan.buildId,'-Mode','hold'],{windowsHide:true,stdio:['pipe','pipe','pipe']}); // Khai báo tiến trình con để lưu kết quả spawn.
  let resolveReady,rejectReady,resolveClosed,pending='',audit,final,stderr=false; // Khai báo hàm báo đã sẵn sàng cho bước xử lý sau; Khai báo hàm báo khởi tạo thất bại cho bước xử lý sau; Khai báo hàm báo đã kết thúc cho bước xử lý sau; Khai báo các yêu cầu đang chờ để lưu chuỗi ""; Khai báo kết quả kiểm quyền…
  const ready=new Promise((r,j)=>{resolveReady=r;rejectReady=j;});ready.catch(()=>{}); // Khai báo tín hiệu đã sẵn sàng để lưu kết quả Promise.
  const closed=new Promise(r=>{resolveClosed=r;}); // Khai báo cờ đã đóng để lưu kết quả Promise.
  child.stdout.on('data',b=>{pending+=b.toString();let n;while((n=pending.indexOf('\n'))>=0){const line=pending.slice(0,n);pending=pending.slice(n+1);try{const r=JSON.parse(line);if(r.status==='READY'){audit=r.audit;resolveReady();}else final=r;}catch{rejectReady(Error('Bad fixture metadata'));child.stdin.end();}}}); // Đăng ký xử lý sự kiện data.
  child.stderr.on('data',b=>{stderr=true;b.fill(0);}); // Đăng ký xử lý sự kiện data.
  child.on('error',()=>rejectReady(Error('Fixture spawn failed'))); // Đăng ký xử lý sự kiện error.
  child.stdin.on('error',()=>rejectReady(Error('Fixture pipe failed'))); // Đăng ký xử lý sự kiện error.
  child.on('close',code=>{if(!audit)rejectReady(Error('Fixture did not become ready'));resolveClosed(code);}); // Đăng ký xử lý sự kiện close.
  try{await ready;await consume(audit);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  finally{child.stdin.end();const code=await closed;assert.ok(code===0&&!stderr&&final?.source_removed&&final.both_absent);} // Kết thúc hoặc giải phóng stdin theo vòng đời phiên.
} // Kết thúc hàm withFakeSource.
test.after(()=>{ // Đăng ký bước dọn tài nguyên sau kiểm thử.
  for(const directory of owned){ // Duyệt từng mục trong các tài nguyên do lượt kiểm thử tạo để xử lý độc lập.
    const plan=planLocalCompile(path.basename(directory)); // Khai báo kế hoạch biên dịch để lưu kết quả lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch.
    assert.equal(path.dirname(directory).toLowerCase(),path.dirname(plan.paths.buildDir).toLowerCase()); // Xác nhận kết quả .toLowerCase bằng kết quả .toLowerCase.
    assert.match(path.basename(directory),/^compile-check-[0-9a-f]{32}$/); // Kiểm tra kết quả path.basename đúng mẫu quy định.
    if(!fs.existsSync(directory))continue; // Chỉ xử lý nhánh này khi không có hoặc không đúng đường dẫn đã tồn tại.
    for(const h of [plan.paths.sourceHeader,plan.paths.stagedHeader])assert.equal(fs.existsSync(h),false); // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
    assert.equal(fs.realpathSync.native(directory).toLowerCase(),directory.toLowerCase()); // Xác nhận kết quả .toLowerCase bằng kết quả directory.toLowerCase.
    fs.rmSync(directory,{recursive:true}); // Dọn tệp hoặc thư mục đã xác minh thuộc phạm vi xử lý.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(evidence.length)console.log('COMPILE_STAGING_EVIDENCE '+JSON.stringify({cases:evidence,owned_builds_removed:true,no_dpapi:true,no_compiler:true})); // Chỉ xử lý nhánh này khi độ dài dữ liệu.
}); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

test('module has no credential/compiler imports and rejects invalid IDs before subprocesses',async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const module={exports:{}},imports=[];let children=0; // Khai báo mô-đun để lưu đối tượng dữ liệu; Khai báo các mô-đun được nạp để lưu danh sách 0 mục.
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/compile-local-staging.cjs'),'utf8'),{ // Gọi vm.runInNewContext để tiếp tục bước xử lý.
    module,Buffer,process,__dirname:path.resolve(__dirname,'../scripts'),require(id){imports.push(id); // Đặt trường mô-đun của đối tượng dữ liệu hoặc cấu hình.
      if(id==='node:fs')return fs;if(id==='node:path')return path; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:fs".
      if(id==='node:child_process')return {spawn(){children++;throw Error('not permitted');},spawnSync(){children++;throw Error('not permitted');}}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:child_process".
      if(id==='./compile-local-dry-run.cjs')return {planLocalCompile};throw Error('Unexpected dependency');} // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./compile-local-dry-run.cjs".
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  for(const id of [undefined,null,'../escape',''])assert.throws(()=>module.exports.prepareCompileWorkingDirs(id)); // Duyệt từng mục trong danh sách 4 mục để xử lý độc lập.
  await assert.rejects(module.exports.withStagedHeaderCopy('../escape',()=>{})); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
  assert.equal(children,0);assert.ok(!imports.some(id=>/dpapi|credentials|temporary-mqtt-header/.test(id))); // Xác nhận children bằng 0.
}); // Kết thúc bài kiểm thử.

test('fragmented cleanup diagnostic remains CLEANUP_FAILED even before READY',async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const module={exports:{}}; // Khai báo mô-đun để lưu đối tượng dữ liệu.
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/compile-local-staging.cjs'),'utf8'),{ // Gọi vm.runInNewContext để tiếp tục bước xử lý.
    module,Buffer,process,__dirname:path.resolve(__dirname,'../scripts'),require(id){ // Đặt trường mô-đun của đối tượng dữ liệu hoặc cấu hình.
      if(id==='node:fs')return fs;if(id==='node:path')return path; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:fs".
      if(id==='./compile-local-dry-run.cjs')return {planLocalCompile}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./compile-local-dry-run.cjs".
      if(id==='node:child_process')return {spawn(){ // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:child_process".
        const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough(); // Khai báo tiến trình con để lưu kết quả EventEmitter.
        child.stdin=new Writable({write(chunk,encoding,next){next();queueMicrotask(()=>{ // Cập nhật stdin bằng kết quả Writable.
          child.stderr.write(Buffer.from('CNC_COMPILE_STAGING_ERROR:CLEAN')); // Gọi child.stderr.write để tiếp tục bước xử lý.
          child.stderr.write(Buffer.from('UP_FAILED')); // Gọi child.stderr.write để tiếp tục bước xử lý.
          child.stdout.write(Buffer.from('{"status":"CLOSED","created":false,"removed":false}\n')); // Gọi child.stdout.write để tiếp tục bước xử lý.
          child.emit('close',1); // Gọi child.emit để tiếp tục bước xử lý.
        });}});return child; // Trả về tiến trình con cho nơi gọi.
      }}; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      throw Error('Unexpected dependency'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  await assert.rejects(module.exports.withStagedHeaderCopy('metadata-only-test',()=>assert.fail('must not consume')),{code:'CLEANUP_FAILED'}); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
}); // Kết thúc bài kiểm thử.

test('actual preparation creates six private dirs and three protected byte-identical source copies',{skip:!live},()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const {plan,report}=prepared(); // Khai báo kế hoạch biên dịch, báo cáo kiểm tra để lưu kết quả chuẩn bị và tái sử dụng kế hoạch biên dịch giả lập cho bài kiểm.
  assert.equal(report.status,'WORKING_DIRS_PREPARED_NOT_BUILD_READY');assert.equal(report.compilerCalled,false);assert.equal(report.configWritten,false); // Xác nhận kết quả trạng thái bằng chuỗi "WORKING_DIRS_PREPARED_NOT_BUILD_REA".
  assert.equal(report.directories.length,6);assert.equal(report.sourceFiles.length,3); // Xác nhận độ dài dữ liệu bằng 6.
  for(const d of report.directories)assert.ok(d.protected&&d.rules.length===2&&d.rules.every(r=>!r.inherited&&r.type==='Allow'&&r.rights==='FullControl')); // Duyệt từng mục trong danh sách thư mục để xử lý độc lập.
  for(let i=0;i<3;i++){ // Lặp các bước xử lý trong giới hạn bộ đếm hoặc điều kiện đã đặt.
    const copy=plan.sourceCopies[i],audit=report.sourceFiles[i]; // Khai báo copy để lưu [i]; Khai báo kết quả kiểm quyền để lưu [i].
    assert.ok(audit.protected&&audit.roundtrip_verified&&audit.rules.length===2); // Yêu cầu cờ không kế thừa quyền và roundtrip_verified và độ dài dữ liệu bằng 2.
    assert.deepEqual(audit.rules.map(r=>r.sid).sort(),[audit.owner,'S-1-5-18'].sort()); // Đối chiếu toàn bộ cấu trúc kết quả .sort với kết quả .sort.
    assert.ok(fs.readFileSync(copy.from).equals(fs.readFileSync(copy.to))); // Yêu cầu kết quả .equals.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  for(const file of [plan.paths.configFile,plan.paths.manifestFile,plan.paths.pinFile])assert.equal(fs.existsSync(file),false); // Duyệt từng mục trong danh sách 3 mục để xử lý độc lập.
  evidence.push({case:'prepare',buildId:plan.buildId,directories:report.directories,sourceFiles:report.sourceFiles}); // Lưu mục mới vào bằng chứng kiểm thử.
}); // Kết thúc bài kiểm thử.

test('stale working dir is refused before creating other dirs or overwriting source',{skip:!live},()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const plan=fresh();fs.mkdirSync(plan.paths.cacheDir); // Khai báo kế hoạch biên dịch để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  assert.throws(()=>prepareCompileWorkingDirs(plan.buildId),{code:'PREPARE_FAILED'}); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  assert.equal(fs.existsSync(plan.paths.stagingDir),false);assert.equal(fs.existsSync(plan.paths.outputDir),false); // Xác nhận đường dẫn đã tồn tại bằng sai.
  assert.deepEqual(fs.readdirSync(plan.paths.cacheDir),[]);evidence.push({case:'stale_dir',refused_before_other_dirs:true}); // Đối chiếu toàn bộ cấu trúc kết quả fs.readdirSync với danh sách 0 mục.
}); // Kết thúc bài kiểm thử.

test('missing source is refused before any working dir is created',{skip:!live},()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const plan=fresh();fs.unlinkSync(path.join(plan.paths.sourceDir,'libraries.txt')); // Khai báo kế hoạch biên dịch để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  assert.throws(()=>prepareCompileWorkingDirs(plan.buildId),{code:'PREPARE_FAILED'}); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  assert.equal(fs.existsSync(plan.paths.stagingDir),false);assert.equal(fs.existsSync(plan.paths.cacheDir),false); // Xác nhận đường dẫn đã tồn tại bằng sai.
  evidence.push({case:'missing_source',refused_before_working_dirs:true}); // Lưu mục mới vào bằng chứng kiểm thử.
}); // Kết thúc bài kiểm thử.

test('synthetic header copy is protected, matches bytes, and is removed before source scope ends',{skip:!live},async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const {plan}=prepared(),sequence=[]; // Khai báo kế hoạch biên dịch để lưu kết quả chuẩn bị và tái sử dụng kế hoạch biên dịch giả lập cho bài kiểm; Khai báo sequence để lưu danh sách 0 mục.
  await withFakeSource(plan,async()=>{ // Chờ hoàn tất: Gọi withFakeSource để tiếp tục bước xử lý.
    const result=await withStagedHeaderCopy(plan.buildId,context=>{ // Khai báo kết quả xử lý để lưu kết quả tạo bản header biên dịch tạm và luôn dọn sau khi dùng.
      sequence.push('both_present');assert.ok(context.audit.protected&&context.audit.roundtrip_verified); // Lưu mục mới vào sequence.
      const a=fs.readFileSync(plan.paths.sourceHeader),b=fs.readFileSync(context.headerPath); // Khai báo a để lưu kết quả fs.readFileSync; Khai báo b để lưu kết quả fs.readFileSync.
      try{assert.ok(a.equals(b),'Synthetic header comparison failed');}finally{a.fill(0);b.fill(0);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    assert.ok(result.removed&&!fs.existsSync(plan.paths.stagedHeader)&&fs.existsSync(plan.paths.sourceHeader)); // Yêu cầu removed và không có hoặc không đúng đường dẫn đã tồn tại và đường dẫn đã tồn tại.
    sequence.push('copy_removed_source_present'); // Lưu mục mới vào sequence.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  sequence.push('both_absent');evidence.push({case:'copy_success',sequence,synthetic_only:true}); // Lưu mục mới vào sequence.
}); // Kết thúc bài kiểm thử.

test('consumer failure redacts error and cleans copy then source',{skip:!live},async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const {plan}=prepared();let present=false; // Khai báo kế hoạch biên dịch để lưu kết quả chuẩn bị và tái sử dụng kế hoạch biên dịch giả lập cho bài kiểm.
  await assert.rejects(withFakeSource(plan,()=>withStagedHeaderCopy(plan.buildId,context=>{ // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
    present=fs.existsSync(context.headerPath);throw Error('test callback marker'); // Cập nhật present bằng đường dẫn đã tồn tại.
  })),{message:'Local compile staging failed (details redacted)'}); // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
  assert.ok(present&&!fs.existsSync(plan.paths.stagedHeader)&&!fs.existsSync(plan.paths.sourceHeader)); // Yêu cầu present và không có hoặc không đúng đường dẫn đã tồn tại và không có hoặc không đúng đường dẫn đã tồn tại.
  evidence.push({case:'consumer_error',both_removed:true,error_redacted:true}); // Lưu mục mới vào bằng chứng kiểm thử.
}); // Kết thúc bài kiểm thử.

test('helper fault after copy and bad working DACL leave no header and do not repair ACL',{skip:!live},()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  for(const mode of ['helper-fault','acl-fault']){ // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
    const plan=mode==='helper-fault'?prepared().plan:fresh();if(mode==='acl-fault')prepareCompileWorkingDirs(plan.buildId); // Khai báo kế hoạch biên dịch để lưu giá trị tùy điều kiện.
    const result=spawnSync(exe,[...flags,'-BuildId',plan.buildId,'-Mode',mode],{windowsHide:true,timeout:20000,maxBuffer:16384}); // Khai báo kết quả xử lý để lưu kết quả spawnSync.
    assert.ok(!result.error&&result.status===0&&result.stderr.length===0,'Fault fixture failed (raw diagnostics suppressed)'); // Yêu cầu không có hoặc không đúng thông tin lỗi và kết quả trạng thái bằng 0 và độ dài dữ liệu bằng 0.
    const report=JSON.parse(result.stdout.toString()); // Khai báo báo cáo kiểm tra để lưu kết quả JSON.parse.
    assert.ok(report.both_absent&&report.fault_verified&&report.bad_acl_unchanged); // Yêu cầu both_absent và fault_verified và bad_acl_unchanged.
    evidence.push({case:mode,...report}); // Lưu mục mới vào bằng chứng kiểm thử.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
}); // Kết thúc bài kiểm thử.

test('existing staged header is preserved without overwrite or deleting another owner file',{skip:!live},async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const {plan}=prepared(),marker=Buffer.from('non-secret collision marker'); // Khai báo kế hoạch biên dịch để lưu kết quả chuẩn bị và tái sử dụng kế hoạch biên dịch giả lập cho bài kiểm; Khai báo marker để lưu kết quả Buffer.from.
  await withFakeSource(plan,async()=>{ // Chờ hoàn tất: Gọi withFakeSource để tiếp tục bước xử lý.
    fs.writeFileSync(plan.paths.stagedHeader,marker,{flag:'wx'}); // Ghi dữ liệu vào tệp đã chọn.
    try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
      await assert.rejects(withStagedHeaderCopy(plan.buildId,()=>assert.fail('must not consume')),{code:'COPY_FAILED'}); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
      assert.ok(fs.readFileSync(plan.paths.stagedHeader).equals(marker)); // Yêu cầu kết quả .equals.
    }finally{fs.unlinkSync(plan.paths.stagedHeader);} // Dọn tệp hoặc thư mục đã xác minh thuộc phạm vi xử lý.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  evidence.push({case:'existing_copy',preserved:true,no_overwrite:true}); // Lưu mục mới vào bằng chứng kiểm thử.
}); // Kết thúc bài kiểm thử.
