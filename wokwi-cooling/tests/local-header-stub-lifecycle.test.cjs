'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const test=require('node:test'),assert=require('node:assert/strict'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:vm để sử dụng vm.
const {randomUUID}=require('node:crypto'),cp=require('node:child_process'); // Nạp node:crypto để sử dụng randomUUID; Nạp node:child_process để sử dụng cp.
const api=require('../scripts/local-cli-environment.cjs'); // Nạp ../scripts/local-cli-environment.cjs để sử dụng api.
const sourceApi=require('../scripts/temporary-mqtt-header.cjs'),stageApi=require('../scripts/compile-local-staging.cjs'); // Nạp ../scripts/temporary-mqtt-header.cjs để sử dụng sourceApi; Nạp ../scripts/compile-local-staging.cjs để sử dụng stageApi.
const {buildFirmware}=require('../scripts/build-firmware.cjs'); // Nạp ../scripts/build-firmware.cjs để sử dụng buildFirmware.
const {planLocalCompile}=require('../scripts/compile-local-dry-run.cjs'); // Nạp ../scripts/compile-local-dry-run.cjs để sử dụng planLocalCompile.
const live=process.platform==='win32'&&process.env.CNC_HEADER_STUB_LIFECYCLE_TEST==='1'; // Khai báo cờ bật kiểm thử thật để lưu platform bằng chuỗi "win32" và CNC_HEADER_STUB_LIFECYCLE_TEST bằng chuỗi "1".
const owned=[],evidence=[],root=path.resolve(__dirname,'..'); // Khai báo các tài nguyên do lượt kiểm thử tạo để lưu danh sách 0 mục; Khai báo bằng chứng kiểm thử để lưu danh sách 0 mục; Khai báo thư mục gốc để lưu kết quả path.resolve.
const message='Local CLI environment operation failed (details redacted)'; // Khai báo message để lưu chuỗi "Local CLI environment operation fai".
function fresh(){ // Hàm fresh: chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  const plan=planLocalCompile('header-stub-'+randomUUID().replaceAll('-',''));owned.push(plan); // Khai báo kế hoạch biên dịch để lưu kết quả lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch.
  buildFirmware({profile:'local',buildId:plan.buildId});stageApi.prepareCompileWorkingDirs(plan.buildId);return plan; // Ghép firmware theo cấu hình và profile được chọn.
} // Kết thúc hàm fresh.
function instrument(plan,fault){ // Hàm instrument: xử lý instrument trong mô-đun hiện tại.
  const trace=[],audits=[],children=[]; // Khai báo trace để lưu danh sách 0 mục; Khai báo audits để lưu danh sách 0 mục; Khai báo children để lưu danh sách 0 mục.
  const source=async(id,consume)=>{ // Khai báo mã nguồn hoặc nguồn dữ liệu để lưu hàm xử lý.
    if(fault==='provider')throw Error('synthetic private failure marker'); // Chỉ xử lý nhánh này khi fault bằng chuỗi "provider".
    try{return await sourceApi.withLocalMqttHeader(id,async ctx=>{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
      trace.push('source_present');audits.push(ctx.audit);return consume(ctx); // Lưu mục mới vào trace.
    });}finally{trace.push(!fs.existsSync(plan.paths.sourceHeader)&&!fs.existsSync(plan.paths.stagedHeader)?'both_absent':'cleanup_incomplete');} // Lưu mục mới vào trace.
  }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  const staged=async(id,consume)=>{ // Khai báo staged để lưu hàm xử lý.
    if(fault==='copy'){trace.push(fs.existsSync(plan.paths.sourceHeader)?'source_present_copy_fault':'bad_source');throw Error('synthetic private failure marker');} // Chỉ xử lý nhánh này khi fault bằng chuỗi "copy".
    try{return await stageApi.withStagedHeaderCopy(id,async ctx=>{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
      trace.push(fs.existsSync(plan.paths.sourceHeader)&&fs.existsSync(plan.paths.stagedHeader)?'both_present':'bad_presence'); // Lưu mục mới vào trace.
      audits.push(ctx.audit);return consume(ctx); // Lưu mục mới vào audits.
    });}finally{trace.push(!fs.existsSync(plan.paths.stagedHeader)&&fs.existsSync(plan.paths.sourceHeader)?'copy_removed_source_present':'cleanup_incomplete');} // Lưu mục mới vào trace.
  }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  const module={exports:{}}; // Khai báo mô-đun để lưu đối tượng dữ liệu.
  vm.runInNewContext(fs.readFileSync(path.join(root,'scripts/local-cli-environment.cjs'),'utf8'),{ // Gọi vm.runInNewContext để tiếp tục bước xử lý.
    // Share JSON's realm with the real plan/YAML parser: strict config equality
    // checks prototypes as well as values. Do not alter production validation.
    module,Buffer,process,JSON,setTimeout,clearTimeout,__dirname:path.join(root,'scripts'),require(id){ // Đặt trường mô-đun của đối tượng dữ liệu hoặc cấu hình.
      if(id==='./temporary-mqtt-header.cjs')return {withLocalMqttHeader:source}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./temporary-mqtt-header.cjs".
      if(id==='./compile-local-staging.cjs')return {withStagedHeaderCopy:staged}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./compile-local-staging.cjs".
      if(id==='./compile-local-dry-run.cjs')return {planLocalCompile}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./compile-local-dry-run.cjs".
      // This suite covers header unwinding only; the fresh CLI gate and its
      // ordering are exercised separately in local-cli-preflight.test.cjs.
      if(id==='./local-cli-preflight.cjs')return {preflightLocalCli:async()=>{ // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./local-cli-preflight.cjs".
        // Exercise append capture after preflight without repeating CLI reads.
        if(!fault)fs.appendFileSync(plan.paths.compileLog,'MOCK_PREFLIGHT_PRIVATE_ONLY\n'); // Chỉ xử lý nhánh này khi không có hoặc không đúng fault.
        return {status:'MOCK_FOR_HEADER_SCOPE_TEST_ONLY'}; // Trả về đối tượng dữ liệu cho nơi gọi.
      }}; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      if(id==='node:child_process')return {...cp,spawn(exe,args,opts){ // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:child_process".
        assert.equal(exe,process.execPath);assert.equal(args[0],path.join(root,'tests/fixtures/compiler-environment-stub.cjs')); // Xác nhận đường dẫn chương trình thực thi bằng execPath.
        assert.equal(opts.shell,false);assert.equal(opts.cwd,plan.paths.stagingDir); // Xác nhận shell bằng sai.
        assert.equal(Object.keys(opts.env).some(k=>/^ARDUINO_|PASSWORD|SECRET|NODE_OPTIONS/i.test(k)),false); // Xác nhận kết quả .some bằng sai.
        trace.push('fixed_stub_attempt'); // Lưu mục mới vào trace.
        if(fault==='spawn')throw Error('synthetic private failure marker'); // Chỉ xử lý nhánh này khi fault bằng chuỗi "spawn".
        const child=cp.spawn(exe,args,opts);children.push(child.pid);child.once('close',()=>trace.push('stub_closed'));return child; // Khai báo tiến trình con để lưu kết quả cp.spawn.
      }}; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      if(['node:fs','node:path','node:stream/promises','node:util','js-yaml'].includes(id))return require(id); // Chỉ xử lý nhánh này khi danh sách có mã nhận diện.
      throw Error('Unexpected dependency'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  return {api:module.exports,trace,audits,children}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm instrument.
function checkNoArtifacts(plan){ // Hàm checkNoArtifacts: xử lý checkNoArtifacts trong mô-đun hiện tại.
  for(const p of [plan.paths.sourceHeader,plan.paths.stagedHeader,plan.paths.manifestFile,plan.expectedArtifacts.elf,plan.expectedArtifacts.mergedBin])assert.equal(fs.existsSync(p),false,'Unexpected header/artifact remains'); // Duyệt từng mục trong danh sách 5 mục để xử lý độc lập.
} // Kết thúc hàm checkNoArtifacts.
function checkAudit(a){ // Hàm checkAudit: xử lý checkAudit trong mô-đun hiện tại.
  assert.ok(a.protected&&a.roundtrip_verified&&a.rules.length===2); // Yêu cầu cờ không kế thừa quyền và roundtrip_verified và độ dài dữ liệu bằng 2.
  assert.equal(JSON.stringify(a.rules.map(r=>r.sid).sort()),JSON.stringify([a.owner,'S-1-5-18'].sort())); // Xác nhận kết quả JSON.stringify bằng kết quả JSON.stringify.
  assert.ok(a.rules.every(r=>r.rights==='FullControl'&&r.type==='Allow'&&!r.inherited)); // Yêu cầu kết quả a.rules.every.
} // Kết thúc hàm checkAudit.
test.after(()=>{ // Đăng ký bước dọn tài nguyên sau kiểm thử.
  for(const plan of owned){ // Duyệt từng mục trong các tài nguyên do lượt kiểm thử tạo để xử lý độc lập.
    checkNoArtifacts(plan); // Gọi checkNoArtifacts để tiếp tục bước xử lý.
    const directory=plan.paths.buildDir; // Khai báo thư mục để lưu buildDir.
    assert.equal(path.dirname(directory),path.join(plan.paths.privateRoot,'builds')); // Xác nhận kết quả path.dirname bằng kết quả path.join.
    assert.match(path.basename(directory),/^header-stub-[a-f0-9]{32}$/); // Kiểm tra kết quả path.basename đúng mẫu quy định.
    assert.equal(fs.realpathSync.native(directory).toLowerCase(),directory.toLowerCase()); // Xác nhận kết quả .toLowerCase bằng kết quả directory.toLowerCase.
    fs.rmSync(directory,{recursive:true}); // Dọn tệp hoặc thư mục đã xác minh thuộc phạm vi xử lý.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(evidence.length)console.log('HEADER_STUB_LIFECYCLE_EVIDENCE '+JSON.stringify({cases:evidence,owned_builds_removed:true,private_raw_logs_removed:true,no_real_compiler:true,no_runtime:true})); // Chỉ xử lý nhánh này khi độ dài dữ liệu.
}); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

test('unsupported modes/extra executable overrides and invalid IDs are rejected before setup',async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  await assert.rejects(api.runLocalHeaderCompileStub('unit','compile'),{code:'INPUT_REJECTED'}); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
  await assert.rejects(api.runLocalHeaderCompileStub('unit','success',{},'compiler.exe'),{code:'INPUT_REJECTED'}); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
  await assert.rejects(api.runLocalHeaderCompileStub('../escape','success')); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
}); // Kết thúc bài kiểm thử.

for(const mode of ['success','failure'])test('real DPAPI header lifecycle with fixed stub '+mode,{skip:!live},async()=>{ // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
  const plan=fresh(),h=instrument(plan),parent={...process.env,ARDUINO_CONFIG_FILE:'C:\\outside.yaml',MQTT_PASSWORD:'synthetic-filter-marker'}; // Khai báo kế hoạch biên dịch để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử; Khai báo h để lưu kết quả instrument; Khai báo parent để lưu đối tượng dữ liệu.
  let result,rejection; // Khai báo kết quả xử lý cho bước xử lý sau; Khai báo rejection cho bước xử lý sau.
  try{result=await h.api.runLocalHeaderCompileStub(plan.buildId,mode,parent);}catch(e){rejection=e;} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  if(mode==='success'){ // Chỉ xử lý nhánh này khi mode bằng chuỗi "success".
    assert.ok(!rejection,'Lifecycle success unexpectedly rejected (redacted)'); // Yêu cầu không có hoặc không đúng rejection.
    assert.equal(result.status,'HEADER_LIFECYCLE_STUB_ONLY_NOT_A_FIRMWARE_BUILD'); // Xác nhận kết quả trạng thái bằng chuỗi "HEADER_LIFECYCLE_STUB_ONLY_NOT_A_FI".
    assert.equal(result.stubExitCode,0);assert.equal(result.rawOutputForwarded,false); // Xác nhận stubExitCode bằng 0.
    assert.ok(result.cleanup.sourceRemoved&&result.cleanup.stagedRemoved&&result.cleanup.copyRemovedBeforeSource); // Yêu cầu sourceRemoved và stagedRemoved và copyRemovedBeforeSource.
    result.configAudit.forEach(checkAudit); // Gọi result.configAudit.forEach để tiếp tục bước xử lý.
  }else{ // Tiếp tục: Chỉ xử lý nhánh này khi mode bằng chuỗi "success".
    assert.ok(rejection,'Nonzero stub must reject');assert.equal(rejection.code,'HEADER_STUB_FAILED'); // Yêu cầu rejection.
    assert.equal(rejection.message,message);assert.equal(rejection.stubExitCode,7);assert.equal(rejection.phase,'stub'); // Xác nhận message bằng message.
    assert.ok(rejection.cleanup.sourceRemoved&&rejection.cleanup.stagedRemoved&&rejection.cleanup.copyRemovedBeforeSource); // Yêu cầu sourceRemoved và stagedRemoved và copyRemovedBeforeSource.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  assert.equal(JSON.stringify(h.trace),JSON.stringify(['source_present','both_present','fixed_stub_attempt','stub_closed','copy_removed_source_present','both_absent'])); // Xác nhận kết quả JSON.stringify bằng kết quả JSON.stringify.
  h.audits.forEach(checkAudit);checkNoArtifacts(plan); // Gọi h.audits.forEach để tiếp tục bước xử lý.
  // Fixed stub emits markers and boolean checks only. Never export raw text.
  const raw=fs.readFileSync(plan.paths.compileLog);let checks; // Khai báo raw để lưu kết quả fs.readFileSync.
  try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    const line=raw.toString('utf8').split(/\r?\n/).find(l=>l.startsWith('STUB_CHECKS ')); // Khai báo line để lưu kết quả .find.
    assert.ok(line,'Stub checks missing (raw suppressed)');checks=JSON.parse(line.slice(12)); // Yêu cầu line.
    assert.ok(checks.envOk&&checks.configOk&&checks.headersMatch&&checks.headerBuffersWiped&&!checks.headersAbsent); // Yêu cầu envOk và configOk và headersMatch và headerBuffersWiped và không có hoặc không đúng headersAbsent.
    assert.ok(raw.includes(Buffer.from('STUB_STDOUT_PRIVATE_ONLY_v1'))&&raw.includes(Buffer.from('STUB_STDERR_PRIVATE_ONLY_v1'))); // Yêu cầu danh sách có kết quả Buffer.from và danh sách có kết quả Buffer.from.
    assert.equal(raw.includes(Buffer.from('CNC_MQTT_PASSWORD')),false); // Xác nhận danh sách có kết quả Buffer.from bằng sai.
  }finally{raw.fill(0);} // Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  const safe=JSON.stringify(result||{code:rejection.code,phase:rejection.phase,stubExitCode:rejection.stubExitCode,cleanup:rejection.cleanup}); // Khai báo safe để lưu kết quả JSON.stringify.
  assert.equal(/STUB_STDOUT_PRIVATE|STUB_STDERR_PRIVATE|synthetic-filter-marker|synthetic private failure marker/.test(safe),false); // Xác nhận kết quả /STUB_STDOUT_PRIVATE|STUB_STDERR_PRIVATE|synthetic-filter-marker|synthetic private failure marker/.test bằng sai.
  evidence.push({case:'stub_'+mode,buildId:plan.buildId,stubExitCode:result?.stubExitCode??rejection.stubExitCode,trace:h.trace,checks,headerAudits:h.audits,rawNotExported:true}); // Lưu mục mới vào bằng chứng kiểm thử.
}); // Kết thúc bài kiểm thử.

for(const fault of ['provider','copy','spawn'])test('injected '+fault+' failure redacts details and unwinds owned headers',{skip:!live},async()=>{ // Duyệt từng mục trong danh sách 3 mục để xử lý độc lập.
  const plan=fresh(),h=instrument(plan,fault); // Khai báo kế hoạch biên dịch để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử; Khai báo h để lưu kết quả instrument.
  await assert.rejects(h.api.runLocalHeaderCompileStub(plan.buildId),e=>{ // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
    assert.equal(e.code,'HEADER_STUB_FAILED');assert.equal(e.message,message); // Xác nhận mã kết quả hoặc mã nguồn bằng chuỗi "HEADER_STUB_FAILED".
    assert.equal(e.phase,{provider:'source_header',copy:'staged_header',spawn:'stub'}[fault]); // Xác nhận phase bằng [fault].
    assert.ok(e.cleanup.sourceRemoved&&e.cleanup.stagedRemoved); // Yêu cầu sourceRemoved và stagedRemoved.
    assert.equal(JSON.stringify(e).includes('synthetic private failure marker'),false);return true; // Xác nhận danh sách có chuỗi "synthetic private failure marker" bằng sai.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  checkNoArtifacts(plan);h.audits.forEach(checkAudit); // Gọi checkNoArtifacts để tiếp tục bước xử lý.
  assert.equal(h.children.length,0);assert.equal(fs.statSync(plan.paths.compileLog).size,0); // Xác nhận độ dài dữ liệu bằng 0.
  if(fault!=='provider')assert.equal(h.trace.at(-1),'both_absent'); // Chỉ xử lý nhánh này khi fault khác chuỗi "provider".
  if(fault==='spawn')assert.ok(h.trace.includes('copy_removed_source_present')); // Chỉ xử lý nhánh này khi fault bằng chuỗi "spawn".
  evidence.push({case:fault+'_fault',buildId:plan.buildId,trace:h.trace,headerAudits:h.audits,headersAbsent:true,noStubChild:true,errorRedacted:true}); // Lưu mục mới vào bằng chứng kiểm thử.
}); // Kết thúc bài kiểm thử.
