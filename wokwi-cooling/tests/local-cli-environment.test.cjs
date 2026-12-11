'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const test=require('node:test'),assert=require('node:assert/strict'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert.
const fs=require('node:fs'),path=require('node:path'),yaml=require('js-yaml'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp js-yaml để sử dụng yaml.
const {execFile}=require('node:child_process'),{promisify}=require('node:util'),{randomUUID}=require('node:crypto'); // Nạp node:child_process để sử dụng execFile; Nạp node:util để sử dụng promisify; Nạp node:crypto để sử dụng randomUUID.
const {planLocalCompile}=require('../scripts/compile-local-dry-run.cjs'); // Nạp ../scripts/compile-local-dry-run.cjs để sử dụng planLocalCompile.
const {buildFirmware}=require('../scripts/build-firmware.cjs'); // Nạp ../scripts/build-firmware.cjs để sử dụng buildFirmware.
const {prepareCompileWorkingDirs}=require('../scripts/compile-local-staging.cjs'); // Nạp ../scripts/compile-local-staging.cjs để sử dụng prepareCompileWorkingDirs.
const {filterLocalCompileEnvironment,initializeLocalCliConfig,runLocalCompileStub}=require('../scripts/local-cli-environment.cjs'); // Nạp ../scripts/local-cli-environment.cjs để sử dụng filterLocalCompileEnvironment, initializeLocalCliConfig, runLocalCompileStub.
const live=process.platform==='win32'&&process.env.CNC_CLI_ENV_STUB_TEST==='1'; // Khai báo cờ bật kiểm thử thật để lưu platform bằng chuỗi "win32" và CNC_CLI_ENV_STUB_TEST bằng chuỗi "1".
const owned=new Set(),evidence=[],root=path.resolve(__dirname,'..'); // Khai báo các tài nguyên do lượt kiểm thử tạo để lưu kết quả Set; Khai báo bằng chứng kiểm thử để lưu danh sách 0 mục; Khai báo thư mục gốc để lưu kết quả path.resolve.
const stdoutMarker='STUB_STDOUT_PRIVATE_ONLY_v1',stderrMarker='STUB_STDERR_PRIVATE_ONLY_v1'; // Khai báo stdoutMarker để lưu chuỗi "STUB_STDOUT_PRIVATE_ONLY_v1"; Khai báo stderrMarker để lưu chuỗi "STUB_STDERR_PRIVATE_ONLY_v1".
function fresh(){ // Hàm fresh: chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  const id='cli-env-check-'+randomUUID().replaceAll('-',''),plan=planLocalCompile(id);owned.add(plan.paths.buildDir); // Khai báo mã nhận diện để lưu chuỗi "cli-env-check-" cộng kết quả .replaceAll; Khai báo kế hoạch biên dịch để lưu kết quả lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch.
  buildFirmware({profile:'local',buildId:id});prepareCompileWorkingDirs(id);return plan; // Ghép firmware theo cấu hình và profile được chọn.
} // Kết thúc hàm fresh.
test.after(()=>{ // Đăng ký bước dọn tài nguyên sau kiểm thử.
  for(const directory of owned){ // Duyệt từng mục trong các tài nguyên do lượt kiểm thử tạo để xử lý độc lập.
    const plan=planLocalCompile(path.basename(directory)); // Khai báo kế hoạch biên dịch để lưu kết quả lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch.
    assert.equal(path.dirname(directory).toLowerCase(),path.dirname(plan.paths.buildDir).toLowerCase()); // Xác nhận kết quả .toLowerCase bằng kết quả .toLowerCase.
    assert.match(path.basename(directory),/^cli-env-check-[0-9a-f]{32}$/); // Kiểm tra kết quả path.basename đúng mẫu quy định.
    assert.equal(fs.realpathSync.native(directory).toLowerCase(),directory.toLowerCase()); // Xác nhận kết quả .toLowerCase bằng kết quả directory.toLowerCase.
    assert.equal(fs.existsSync(plan.paths.sourceHeader),false);assert.equal(fs.existsSync(plan.paths.stagedHeader),false); // Xác nhận đường dẫn đã tồn tại bằng sai.
    fs.rmSync(directory,{recursive:true}); // Dọn tệp hoặc thư mục đã xác minh thuộc phạm vi xử lý.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(evidence.length)console.log('CLI_ENV_STUB_EVIDENCE '+JSON.stringify({cases:evidence,own_builds_removed:true,raw_logs_not_exported:true,no_real_compiler:true,no_dpapi:true})); // Chỉ xử lý nhánh này khi độ dài dữ liệu.
}); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

test('filter removes case-insensitive ARDUINO overrides and unknown secrets; fixes TMP/TEMP without mutating input',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const id='environment-unit',plan=planLocalCompile(id); // Khai báo mã nhận diện để lưu chuỗi "environment-unit"; Khai báo kế hoạch biên dịch để lưu kết quả lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch.
  const parent={Path:'C:\\public tool bin',sYsTeMrOoT:'C:\\Windows',ArDuInO_BUILD_CACHE_PATH:'C:\\forbidden', // Khai báo parent để lưu đối tượng dữ liệu.
    arduino_config_file:'C:\\forbidden.yaml',TMP:'C:\\shared',temp:'C:\\shared2',MQTT_PASSWORD:'synthetic-not-a-credential', // Đặt trường arduino_config_file của đối tượng dữ liệu hoặc cấu hình.
    OPENAI_API_KEY:'synthetic-not-an-api-key',NODE_OPTIONS:'--require unwanted',NODE_V8_COVERAGE:'C:\\forbidden-coverage',EXTRA:'unused'}; // Đặt trường OPENAI_API_KEY của đối tượng dữ liệu hoặc cấu hình.
  const before=JSON.stringify(parent),filtered=filterLocalCompileEnvironment(id,parent); // Khai báo dữ liệu trước thao tác để lưu kết quả JSON.stringify; Khai báo filtered để lưu kết quả lọc biến môi trường và cố định thư mục tạm riêng.
  assert.deepEqual(Object.keys(filtered).sort(),['PATH','SystemRoot','TEMP','TMP','NODE_V8_COVERAGE'].sort()); // Đối chiếu toàn bộ cấu trúc kết quả .sort với kết quả .sort.
  assert.equal(filtered.NODE_V8_COVERAGE,''); // Xác nhận NODE_V8_COVERAGE bằng chuỗi "".
  assert.equal(filtered.PATH,parent.Path);assert.equal(filtered.TMP,plan.paths.tempDir);assert.equal(filtered.TEMP,plan.paths.tempDir); // Xác nhận PATH bằng Path.
  assert.equal(JSON.stringify(parent),before);assert.equal(Object.isFrozen(filtered),true); // Xác nhận kết quả JSON.stringify bằng dữ liệu trước thao tác.
}); // Kết thúc bài kiểm thử.

test('ambiguous Windows keys, NULs and unsupported stub modes are rejected before config writes',async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  assert.throws(()=>filterLocalCompileEnvironment('unit',{Path:'a',PATH:'b'}),{code:'ENV_REJECTED'}); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  assert.throws(()=>filterLocalCompileEnvironment('unit',{PATH:'a\0b'}),{code:'ENV_REJECTED'}); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  assert.throws(()=>filterLocalCompileEnvironment('../escape',{})); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  await assert.rejects(runLocalCompileStub('unit','real-compiler'),{code:'INPUT_REJECTED'}); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
}); // Kết thúc bài kiểm thử.

test('actual config parses to the plan and config plus both logs have private protected DACL',{skip:!live},()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const plan=fresh(),report=initializeLocalCliConfig(plan.buildId); // Khai báo kế hoạch biên dịch để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử; Khai báo báo cáo kiểm tra để lưu kết quả tạo cấu hình Arduino CLI riêng cho build Local.
  assert.equal(report.compilerCalled,false);assert.equal(report.files.length,3); // Xác nhận compilerCalled bằng sai.
  assert.deepEqual(yaml.load(fs.readFileSync(plan.paths.configFile,'utf8'),{schema:yaml.JSON_SCHEMA}),plan.cliConfigPreview); // Đối chiếu toàn bộ cấu trúc kết quả yaml.load với cliConfigPreview.
  for(const f of report.files){ // Duyệt từng mục trong danh sách tệp để xử lý độc lập.
    assert.ok(f.protected&&f.roundtrip_verified&&f.rules.length===2); // Yêu cầu cờ không kế thừa quyền và roundtrip_verified và độ dài dữ liệu bằng 2.
    assert.deepEqual(f.rules.map(r=>r.sid).sort(),[f.owner,'S-1-5-18'].sort()); // Đối chiếu toàn bộ cấu trúc kết quả .sort với kết quả .sort.
    assert.ok(f.rules.every(r=>r.type==='Allow'&&r.rights==='FullControl'&&!r.inherited)); // Yêu cầu kết quả f.rules.every.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  assert.equal(fs.statSync(plan.paths.compileLog).size,0); // Xác nhận size bằng 0.
  assert.equal(fs.statSync(plan.cliConfigPreview.logging.file).size,0); // Xác nhận size bằng 0.
  assert.equal(fs.existsSync(plan.paths.manifestFile),false);assert.equal(fs.existsSync(plan.paths.pinFile),false); // Xác nhận đường dẫn đã tồn tại bằng sai.
  evidence.push({case:'config_private',buildId:plan.buildId,files:report.files,parsed_matches_plan:true}); // Lưu mục mới vào bằng chứng kiểm thử.
}); // Kết thúc bài kiểm thử.

test('existing config/logs are refused without overwriting',{skip:!live},()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const plan=fresh();initializeLocalCliConfig(plan.buildId); // Khai báo kế hoạch biên dịch để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  const before=fs.readFileSync(plan.paths.configFile); // Khai báo dữ liệu trước thao tác để lưu kết quả fs.readFileSync.
  assert.throws(()=>initializeLocalCliConfig(plan.buildId),{code:'CONFIG_FAILED'}); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  assert.ok(fs.readFileSync(plan.paths.configFile).equals(before));assert.equal(fs.statSync(plan.paths.compileLog).size,0); // Yêu cầu kết quả .equals.
  evidence.push({case:'existing_config',preserved:true,no_overwrite:true}); // Lưu mục mới vào bằng chứng kiểm thử.
}); // Kết thúc bài kiểm thử.

for(const mode of ['success','failure'])test('stub '+mode+' receives filtered env and raw stdout/stderr stay in private log',{skip:!live},async()=>{ // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
  const plan=fresh(); // Khai báo kế hoạch biên dịch để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  const code="require('./scripts/local-cli-environment.cjs').runLocalCompileStub(process.argv[1],process.argv[2],process.env).then(r=>process.stdout.write(JSON.stringify(r))).catch(e=>{const allowed=['CONFIG_FAILED','LOG_REJECTED','STUB_IO_FAILED','STUB_REJECTED','ENV_REJECTED','EBADF'];process.stderr.write('Stub harness failed: '+(allowed.includes(e.code)?e.code:'REDACTED'));process.exitCode=1})"; // Khai báo mã kết quả hoặc mã nguồn để lưu chuỗi "require('./scripts/local-cli-enviro".
  let child; // Khai báo tiến trình con cho bước xử lý sau.
  try{child=await promisify(execFile)(process.execPath,['-e',code,plan.buildId,mode],{cwd:root,windowsHide:true,timeout:30000, // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    env:{...process.env,ArDuInO_BUILD_CACHE_PATH:'C:\\outside-profile',ARDUINO_CONFIG_FILE:'C:\\outside.yaml', // Đặt trường môi trường tiến trình của đối tượng dữ liệu hoặc cấu hình.
      MQTT_PASSWORD:'synthetic-not-a-credential',NODE_OPTIONS:''}});} // Đặt trường MQTT_PASSWORD của đối tượng dữ liệu hoặc cấu hình.
  catch(e){ // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
    const raw=fs.existsSync(plan.paths.compileLog)?fs.readFileSync(plan.paths.compileLog,'utf8'):''; // Khai báo raw để lưu giá trị tùy điều kiện.
    console.log('STUB_FAILURE_METADATA '+JSON.stringify({mode,logExists:fs.existsSync(plan.paths.compileLog),bytes:Buffer.byteLength(raw), // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
      stdoutMarkerPresent:raw.includes(stdoutMarker),stderrMarkerPresent:raw.includes(stderrMarker), // Đặt trường stdoutMarkerPresent của đối tượng dữ liệu hoặc cấu hình.
      stubRejected:raw.includes('STUB_CONFIGURATION_REJECTED_PRIVATE_ONLY'), // Đặt trường stubRejected của đối tượng dữ liệu hoặc cấu hình.
      envCheck:(()=>{const line=raw.split(/\r?\n/).find(l=>l.startsWith('STUB_ENV_CHECK '));return line?JSON.parse(line.slice('STUB_ENV_CHECK '.length)):null;})(), // Đặt trường envCheck của đối tượng dữ liệu hoặc cấu hình.
      phase:(raw.match(/STUB_REJECT_PHASE (arguments|environment|configuration|header_guard)/)||[])[1]||'unknown'})); // Đặt trường phase của đối tượng dữ liệu hoặc cấu hình.
    throw e; // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  assert.equal(child.stderr,''); // Xác nhận stderr bằng chuỗi "".
  assert.ok(!child.stdout.includes(stdoutMarker)&&!child.stdout.includes(stderrMarker)&&!child.stdout.includes('synthetic-not-a-credential')); // Yêu cầu không có hoặc không đúng danh sách có stdoutMarker và không có hoặc không đúng danh sách có stderrMarker và không có hoặc không đúng danh sách có chuỗi "synthetic-not-a-credential".
  const report=JSON.parse(child.stdout); // Khai báo báo cáo kiểm tra để lưu kết quả JSON.parse.
  assert.equal(report.status,'STUB_ONLY_NOT_A_FIRMWARE_BUILD');assert.equal(report.compilerCalled,false);assert.equal(report.rawOutputForwarded,false); // Xác nhận kết quả trạng thái bằng chuỗi "STUB_ONLY_NOT_A_FIRMWARE_BUILD".
  assert.equal(report.stubExitCode,mode==='failure'?7:0); // Xác nhận stubExitCode bằng giá trị tùy điều kiện.
  const raw=fs.readFileSync(plan.paths.compileLog,'utf8'); // Synthetic output only. | Khai báo raw để lưu kết quả fs.readFileSync.
  assert.ok(raw.includes(stdoutMarker)&&raw.includes(stderrMarker)); // Yêu cầu danh sách có stdoutMarker và danh sách có stderrMarker.
  const checks=raw.split(/\r?\n/).find(line=>line.startsWith('STUB_CHECKS ')); // Khai báo checks để lưu kết quả .find.
  const parsed=JSON.parse(checks.slice('STUB_CHECKS '.length)); // Khai báo parsed để lưu kết quả JSON.parse.
  assert.ok(parsed.envOk&&parsed.configOk&&parsed.headersAbsent&&parsed.compilerCalled===false); // Yêu cầu envOk và configOk và headersAbsent và compilerCalled bằng sai.
  assert.equal(fs.existsSync(plan.expectedArtifacts.elf),false);assert.equal(fs.existsSync(plan.paths.manifestFile),false); // Xác nhận đường dẫn đã tồn tại bằng sai.
  assert.equal(fs.existsSync(plan.paths.pinFile),false); // Xác nhận đường dẫn đã tồn tại bằng sai.
  evidence.push({case:'stub_'+mode,stubExitCode:report.stubExitCode,raw_stdout_stderr_captured:true, // Lưu mục mới vào bằng chứng kiểm thử.
    raw_not_in_parent_output:true,checks:parsed,private_file_audits:report.configAudit}); // Đặt trường raw_not_in_parent_output của đối tượng dữ liệu hoặc cấu hình.
}); // Kết thúc bài kiểm thử.
