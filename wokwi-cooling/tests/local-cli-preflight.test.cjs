'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const test=require('node:test'),assert=require('node:assert/strict'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:vm để sử dụng vm; Nạp node:child_process để sử dụng cp.
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream'),{randomUUID}=require('node:crypto'); // Nạp node:events để sử dụng EventEmitter; Nạp node:stream để sử dụng PassThrough; Nạp node:crypto để sử dụng randomUUID.
const {buildFirmware}=require('../scripts/build-firmware.cjs'); // Nạp ../scripts/build-firmware.cjs để sử dụng buildFirmware.
const {prepareCompileWorkingDirs}=require('../scripts/compile-local-staging.cjs'); // Nạp ../scripts/compile-local-staging.cjs để sử dụng prepareCompileWorkingDirs.
const {planLocalCompile}=require('../scripts/compile-local-dry-run.cjs'); // Nạp ../scripts/compile-local-dry-run.cjs để sử dụng planLocalCompile.
const environment=require('../scripts/local-cli-environment.cjs'); // Nạp ../scripts/local-cli-environment.cjs để sử dụng environment.
const {preflightLocalCli}=require('../scripts/local-cli-preflight.cjs'); // Nạp ../scripts/local-cli-preflight.cjs để sử dụng preflightLocalCli.
const root=path.resolve(__dirname,'..'),live=process.platform==='win32'&&process.env.CNC_PREFLIGHT_HELPER_TEST==='1'; // Khai báo thư mục gốc để lưu kết quả path.resolve; Khai báo cờ bật kiểm thử thật để lưu platform bằng chuỗi "win32" và CNC_PREFLIGHT_HELPER_TEST bằng chuỗi "1".
const owned=[],evidence=[];let shared; // Khai báo các tài nguyên do lượt kiểm thử tạo để lưu danh sách 0 mục; Khai báo bằng chứng kiểm thử để lưu danh sách 0 mục.
function fresh(){ // Hàm fresh: chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  const p=planLocalCompile('gate-check-'+randomUUID().replaceAll('-',''));owned.push(p); // Khai báo p để lưu kết quả lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch.
  buildFirmware({profile:'local',buildId:p.buildId});prepareCompileWorkingDirs(p.buildId);return p; // Ghép firmware theo cấu hình và profile được chọn.
} // Kết thúc hàm fresh.
function prepared(){if(!shared){shared=fresh();environment.initializeLocalCliConfig(shared.buildId);}return shared;} // Hàm prepared: chuẩn bị và tái sử dụng kế hoạch biên dịch giả lập cho bài kiểm.
function mockedGate(plan,fault){ // Hàm mockedGate: xử lý mockedGate trong mô-đun hiện tại.
  const module={exports:{}},calls=[]; // Khai báo mô-đun để lưu đối tượng dữ liệu; Khai báo calls để lưu danh sách 0 mục.
  const fakeFs=Object.create(fs); // Khai báo API tệp giả lập dùng trong kiểm thử để lưu kết quả Object.create.
  // Small deterministic input inventory for negative tests; the real helper
  // and real CLI test below check the installed toolchain without these seams.
  fakeFs.readdirSync=p=>[plan.cliConfigPreview.directories.data,plan.cliConfigPreview.directories.user].includes(p)?[]:fs.readdirSync(p); // Cập nhật readdirSync bằng hàm xử lý.
  fakeFs.readFileSync=(p,...args)=>{ // Cập nhật readFileSync bằng hàm xử lý.
    if(path.dirname(p)===plan.cliConfigPreview.directories.data)return Buffer.from('test index'); // Chỉ xử lý nhánh này khi kết quả path.dirname bằng dữ liệu.
    return fs.readFileSync(p,...args); // Trả về kết quả fs.readFileSync cho nơi gọi.
  }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  const altered=()=>fault==='hash'?{...plan,toolchain:{...plan.toolchain,expectedSha256:'0'.repeat(64)}}:plan; // Khai báo altered để lưu hàm xử lý.
  vm.runInNewContext(fs.readFileSync(path.join(root,'scripts/local-cli-preflight.cjs'),'utf8'),{ // Gọi vm.runInNewContext để tiếp tục bước xử lý.
    module,Buffer,process,JSON,setTimeout,clearTimeout,__dirname:path.join(root,'scripts'),require(id){ // Đặt trường mô-đun của đối tượng dữ liệu hoặc cấu hình.
      if(id==='node:fs')return fakeFs; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:fs".
      if(id==='./compile-local-dry-run.cjs')return {planLocalCompile:altered}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./compile-local-dry-run.cjs".
      if(id==='./local-cli-environment.cjs')return environment; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./local-cli-environment.cjs".
      if(id==='node:child_process')return {...cp,spawn(exe,argv,opts){ // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:child_process".
        assert.equal(exe,plan.toolchain.cli);assert.equal(opts.shell,false);assert.equal(opts.cwd,plan.paths.stagingDir); // Xác nhận đường dẫn chương trình thực thi bằng cli.
        assert.equal(argv[0],'--config-file');assert.equal(argv[1],plan.paths.configFile); // Xác nhận 0 bằng chuỗi "--config-file".
        assert.equal(Object.keys(opts.env).some(k=>/^ARDUINO_|PASSWORD|NODE_OPTIONS/i.test(k)),false); // Xác nhận kết quả .some bằng sai.
        const command=argv.slice(2).join(' ');calls.push(command); // Khai báo command để lưu kết quả .join.
        const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{}; // Khai báo tiến trình con để lưu kết quả EventEmitter.
        let output; // Khai báo output cho bước xử lý sau.
        if(command==='version --format json')output={VersionString:fault==='version'?'wrong-private-value':plan.toolchain.declaredVersion}; // Chỉ xử lý nhánh này khi command bằng chuỗi "version --format json".
        else if(command==='config dump --format json'){ // Chỉ xử lý nhánh này khi command bằng chuỗi "config dump --format json".
          output={config:structuredClone(plan.cliConfigPreview)}; // Cập nhật output bằng đối tượng dữ liệu.
          if(fault==='effective')output.config.directories.downloads='C:\\wrong-private-value'; // Chỉ xử lý nhánh này khi fault bằng chuỗi "effective".
        }else if(command==='core list --format json')output={platforms:[{id:'esp32:esp32',installed_version:fault==='core'?'0.0.1':'3.0.7'}]}; // Chỉ xử lý nhánh này khi command bằng chuỗi "core list --format json".
        else if(command==='lib list --format json'){ // Chỉ xử lý nhánh này khi command bằng chuỗi "lib list --format json".
          output={installed_libraries:plan.toolchain.libraries.map(pin=>{const [name,version]=pin.split('@');return {library:{name,version,install_dir:path.join(plan.cliConfigPreview.directories.user,'libraries',name)}};})}; // Cập nhật output bằng đối tượng dữ liệu.
          if(fault==='library_version')output.installed_libraries[0].library.version='0.0.1'; // Chỉ xử lý nhánh này khi fault bằng chuỗi "library_version".
          if(fault==='library_path')output.installed_libraries[0].library.install_dir='C:\\wrong-private-value'; // Chỉ xử lý nhánh này khi fault bằng chuỗi "library_path".
        }else assert.fail('Non-read command attempted'); // Xác nhận kết quả đúng điều kiện kiểm thử.
        setImmediate(()=>{ // Gọi setImmediate để tiếp tục bước xử lý.
          child.stdout.end(fault==='json'?'not-json-private-diagnostic':JSON.stringify(output));child.stderr.end();child.emit('close',0); // Kết thúc hoặc giải phóng stdout theo vòng đời phiên.
        });return child; // Trả về tiến trình con cho nơi gọi.
      }}; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      if(['node:path','node:crypto','node:stream/promises','node:util','js-yaml'].includes(id))return require(id); // Chỉ xử lý nhánh này khi danh sách có mã nhận diện.
      throw Error('Unexpected import'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  });return {run:module.exports.preflightLocalCli,calls}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm mockedGate.
test.after(()=>{ // Đăng ký bước dọn tài nguyên sau kiểm thử.
  for(const p of owned){ // Duyệt từng mục trong các tài nguyên do lượt kiểm thử tạo để xử lý độc lập.
    for(const f of [p.paths.sourceHeader,p.paths.stagedHeader,p.paths.manifestFile,p.expectedArtifacts.elf,p.expectedArtifacts.mergedBin])assert.equal(fs.existsSync(f),false); // Duyệt từng mục trong danh sách 5 mục để xử lý độc lập.
    assert.equal(path.dirname(p.paths.buildDir),path.join(p.paths.privateRoot,'builds')); // Xác nhận kết quả path.dirname bằng kết quả path.join.
    assert.match(path.basename(p.paths.buildDir),/^gate-check-[a-f0-9]{32}$/); // Kiểm tra kết quả path.basename đúng mẫu quy định.
    assert.equal(fs.realpathSync.native(p.paths.buildDir).toLowerCase(),p.paths.buildDir.toLowerCase()); // Xác nhận kết quả .toLowerCase bằng kết quả p.paths.buildDir.toLowerCase.
    fs.rmSync(p.paths.buildDir,{recursive:true}); // Dọn tệp hoặc thư mục đã xác minh thuộc phạm vi xử lý.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(evidence.length)console.log('LOCAL_PREFLIGHT_GATE_EVIDENCE '+JSON.stringify({cases:evidence,own_builds_removed:true,raw_logs_not_exported:true,no_real_compiler:true,no_runtime:true})); // Chỉ xử lý nhánh này khi độ dài dữ liệu.
}); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
test('invalid IDs/extra overrides fail without executing CLI',async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  await assert.rejects(preflightLocalCli('../escape')); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
  await assert.rejects(preflightLocalCli('unit',{},'override.exe'),{code:'CLI_INPUT_REJECTED'}); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
}); // Kết thúc bài kiểm thử.
for(const [fault,code,expectedCommands] of [ // Duyệt từng mục trong danh sách 8 mục để xử lý độc lập.
  ['hash','CLI_HASH_MISMATCH',0],['yaml','CLI_CONFIG_MISMATCH',0],['version','CLI_VERSION_MISMATCH',1], // Khai báo các mục dữ liệu dùng trong bước xử lý.
  ['effective','CLI_EFFECTIVE_CONFIG_MISMATCH',2],['core','CLI_CORE_PIN_MISMATCH',3], // Khai báo các mục dữ liệu dùng trong bước xử lý.
  ['library_version','CLI_LIBRARY_PIN_MISMATCH',4],['library_path','CLI_LIBRARY_PIN_MISMATCH',4],['json','CLI_READ_FAILED',1] // Khai báo các mục dữ liệu dùng trong bước xử lý.
])test('reject '+fault+' mismatch with sanitized failure',{skip:!live},async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const p=prepared(),h=mockedGate(p,fault),original=fault==='yaml'?fs.readFileSync(p.paths.configFile):null; // Khai báo p để lưu kết quả chuẩn bị và tái sử dụng kế hoạch biên dịch giả lập cho bài kiểm; Khai báo h để lưu kết quả mockedGate; Khai báo original để lưu giá trị tùy điều kiện.
  try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    if(original)fs.appendFileSync(p.paths.configFile,'unexpected: true\n'); // Chỉ xử lý nhánh này khi original.
    await assert.rejects(h.run(p.buildId,{...process.env,ARDUINO_CONFIG_FILE:'C:\\bad',MQTT_PASSWORD:'filtered-test-marker'}),e=>{ // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
      assert.equal(e.code,code);assert.equal(e.message,'Local CLI preflight failed (details redacted)'); // Xác nhận mã kết quả hoặc mã nguồn bằng mã kết quả hoặc mã nguồn.
      assert.equal(JSON.stringify(e).includes('wrong-private-value'),false);return true; // Xác nhận danh sách có chuỗi "wrong-private-value" bằng sai.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    assert.equal(h.calls.length,expectedCommands); // Xác nhận độ dài dữ liệu bằng expectedCommands.
    assert.equal(fs.existsSync(p.paths.sourceHeader),false);assert.equal(fs.existsSync(p.paths.stagedHeader),false); // Xác nhận đường dẫn đã tồn tại bằng sai.
    evidence.push({case:fault,code,commands:h.calls.length,headersAbsent:true,syntheticCliOutput:true}); // Lưu mục mới vào bằng chứng kiểm thử.
  }finally{if(original){fs.writeFileSync(p.paths.configFile,original);original.fill(0);}} // Chỉ xử lý nhánh này khi original.
}); // Kết thúc bài kiểm thử.

test('real CLI read-only helper verifies pins and private effective config',{skip:!live},async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const p=fresh();environment.initializeLocalCliConfig(p.buildId); // Khai báo p để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  const report=await preflightLocalCli(p.buildId,{...process.env,ARDUINO_CONFIG_FILE:'C:\\bad',MQTT_PASSWORD:'filtered-test-marker'}); // Khai báo báo cáo kiểm tra để lưu kết quả kiểm công cụ, thư viện và quyền trước khi biên dịch Local.
  assert.equal(report.status,'LOCAL_CLI_PREFLIGHT_PASS');assert.equal(report.commands.length,4); // Xác nhận kết quả trạng thái bằng chuỗi "LOCAL_CLI_PREFLIGHT_PASS".
  assert.ok(report.commands.every(c=>c.exitCode===0));assert.ok(report.sharedInputs.unchanged); // Yêu cầu kết quả report.commands.every.
  assert.equal(report.rawOutputForwarded,false);assert.equal(report.compilerCalled,false); // Xác nhận rawOutputForwarded bằng sai.
  assert.ok(Object.values(report.configFields).every(Boolean));assert.ok(report.libraries.every(l=>l.versionMatches&&l.pathMatches)); // Yêu cầu kết quả .every.
  assert.equal(fs.existsSync(p.paths.sourceHeader),false);assert.equal(fs.existsSync(p.paths.stagedHeader),false); // Xác nhận đường dẫn đã tồn tại bằng sai.
  evidence.push({case:'real_cli',report,headersAbsent:true}); // Lưu mục mới vào bằng chứng kiểm thử.
}); // Kết thúc bài kiểm thử.

test('header entry point rejects wrong hash/config before provider/copy/stub',{skip:!live},async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
  for(const fault of ['hash','yaml']){ // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
    const p=fresh(),gate=mockedGate(p,fault),module={exports:{}},counts={provider:0,copy:0,stub:0,gate:0}; // Khai báo p để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử; Khai báo bộ kiểm điều kiện an toàn để lưu kết quả mockedGate; Khai báo mô-đun để lưu đối tượng dữ liệu; Khai báo counts để lưu đối tượng dữ liệu.
    vm.runInNewContext(fs.readFileSync(path.join(root,'scripts/local-cli-environment.cjs'),'utf8'),{ // Gọi vm.runInNewContext để tiếp tục bước xử lý.
      module,Buffer,process,JSON,setTimeout,clearTimeout,__dirname:path.join(root,'scripts'),require(id){ // Đặt trường mô-đun của đối tượng dữ liệu hoặc cấu hình.
        if(id==='./compile-local-dry-run.cjs')return {planLocalCompile}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./compile-local-dry-run.cjs".
        if(id==='./local-cli-preflight.cjs')return {preflightLocalCli:async(...args)=>{ // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./local-cli-preflight.cjs".
          counts.gate++;if(fault==='yaml')fs.appendFileSync(p.paths.configFile,'unexpected: true\n');return gate.run(...args); // Tăng bộ kiểm điều kiện an toàn sau lượt xử lý.
        }}; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        if(id==='./temporary-mqtt-header.cjs')return {withLocalMqttHeader(){counts.provider++;throw Error('must not reach provider');}}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./temporary-mqtt-header.cjs".
        if(id==='./compile-local-staging.cjs')return {withStagedHeaderCopy(){counts.copy++;throw Error('must not copy');}}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./compile-local-staging.cjs".
        if(id==='node:child_process')return {...cp,spawn(){counts.stub++;throw Error('must not launch stub');}}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:child_process".
        if(['node:fs','node:path','node:stream/promises','node:util','js-yaml'].includes(id))return require(id); // Chỉ xử lý nhánh này khi danh sách có mã nhận diện.
        throw Error('Unexpected import'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
      } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    await assert.rejects(module.exports.runLocalHeaderCompileStub(p.buildId),{code:fault==='hash'?'CLI_HASH_MISMATCH':'CLI_CONFIG_MISMATCH'}); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
    assert.deepEqual(counts,{provider:0,copy:0,stub:0,gate:1});assert.equal(gate.calls.length,0); // Đối chiếu toàn bộ cấu trúc counts với đối tượng dữ liệu.
    assert.equal(fs.existsSync(p.paths.sourceHeader),false);assert.equal(fs.existsSync(p.paths.stagedHeader),false); // Xác nhận đường dẫn đã tồn tại bằng sai.
    evidence.push({case:'entry_gate_'+fault,counts,cliCommands:0,headersAbsent:true}); // Lưu mục mới vào bằng chứng kiểm thử.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
}); // Kết thúc bài kiểm thử.
