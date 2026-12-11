'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const fs=require('node:fs'),path=require('node:path'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path.
const {spawn,spawnSync}=require('node:child_process'); // Nạp node:child_process để sử dụng spawn, spawnSync.
const {finished}=require('node:stream/promises'); // Nạp node:stream/promises để sử dụng finished.
const {isDeepStrictEqual}=require('node:util'); // Nạp node:util để sử dụng isDeepStrictEqual.
const yaml=require('js-yaml'); // Nạp js-yaml để sử dụng yaml.
const {planLocalCompile}=require('./compile-local-dry-run.cjs'); // Nạp ./compile-local-dry-run.cjs để sử dụng planLocalCompile.
const {withLocalMqttHeader}=require('./temporary-mqtt-header.cjs'); // Nạp ./temporary-mqtt-header.cjs để sử dụng withLocalMqttHeader.
const {withStagedHeaderCopy}=require('./compile-local-staging.cjs'); // Nạp ./compile-local-staging.cjs để sử dụng withStagedHeaderCopy.
const error=code=>Object.assign(Error('Local CLI environment operation failed (details redacted)'),{code}); // Hàm error: tạo đối tượng lỗi với mã xử lý phù hợp.
const allow={PATH:'PATH',PATHEXT:'PATHEXT',SYSTEMROOT:'SystemRoot',WINDIR:'windir',COMSPEC:'ComSpec',SYSTEMDRIVE:'SystemDrive', // Khai báo danh sách cho phép để lưu đối tượng dữ liệu.
  PROCESSOR_ARCHITECTURE:'PROCESSOR_ARCHITECTURE',NUMBER_OF_PROCESSORS:'NUMBER_OF_PROCESSORS', // Đặt trường PROCESSOR_ARCHITECTURE của đối tượng dữ liệu hoặc cấu hình.
  HOMEDRIVE:'HOMEDRIVE',HOMEPATH:'HOMEPATH',LOGONSERVER:'LOGONSERVER',USERDOMAIN:'USERDOMAIN',USERNAME:'USERNAME',USERPROFILE:'USERPROFILE'}; // Đặt trường HOMEDRIVE của đối tượng dữ liệu hoặc cấu hình.

function filterLocalCompileEnvironment(buildId,parent=process.env){ // Hàm filterLocalCompileEnvironment: lọc biến môi trường và cố định thư mục tạm riêng.
  const plan=planLocalCompile(buildId),result={}; // Khai báo kế hoạch biên dịch để lưu kết quả lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch; Khai báo kết quả xử lý để lưu đối tượng dữ liệu.
  if(!parent||typeof parent!=='object'||Array.isArray(parent))throw error('ENV_REJECTED'); // Chỉ xử lý nhánh này khi không có hoặc không đúng parent hoặc kiểu dữ liệu của parent khác chuỗi "object" hoặc parent là mảng.
  for(const key of Object.keys(parent)){ // Duyệt từng mục trong kết quả Object.keys để xử lý độc lập.
    const upper=key.toUpperCase(); // Khai báo upper để lưu kết quả key.toUpperCase.
    if(upper.startsWith('ARDUINO_')||!Object.hasOwn(allow,upper))continue; // Chỉ xử lý nhánh này khi kết quả upper.startsWith hoặc không có hoặc không đúng kết quả Object.hasOwn.
    const canonical=allow[upper]; // Khai báo canonical để lưu [upper].
    if(Object.hasOwn(result,canonical)||typeof parent[key]!=='string'||parent[key].includes('\0'))throw error('ENV_REJECTED'); // Chỉ xử lý nhánh này khi kết quả Object.hasOwn hoặc kiểu dữ liệu của [key] khác chuỗi "string" hoặc danh sách có chuỗi "\u0000".
    result[canonical]=parent[key]; // Cập nhật [canonical] bằng [key].
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  result.TMP=plan.paths.tempDir;result.TEMP=plan.paths.tempDir; // Cập nhật TMP bằng thư mục tạm.
  // Node propagates coverage even with an env allowlist unless this own key
  // exists. An explicit empty value disables that output side channel.
  result.NODE_V8_COVERAGE=''; // Cập nhật NODE_V8_COVERAGE bằng chuỗi "".
  return Object.freeze(result); // Never log values from the parent environment. | Trả về kết quả Object.freeze cho nơi gọi.
} // Kết thúc hàm filterLocalCompileEnvironment.

function initializeLocalCliConfig(buildId,...extra){ // Hàm initializeLocalCliConfig: tạo cấu hình Arduino CLI riêng cho build Local.
  if(extra.length||process.platform!=='win32')throw error('INPUT_REJECTED'); // Chỉ xử lý nhánh này khi độ dài dữ liệu hoặc platform khác chuỗi "win32".
  const plan=planLocalCompile(buildId); // Khai báo kế hoạch biên dịch để lưu kết quả lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch.
  const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe'); // Khai báo đường dẫn chương trình thực thi để lưu kết quả path.join.
  const r=spawnSync(exe,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'local-cli-config.ps1')], // Khai báo r để lưu kết quả spawnSync.
    {windowsHide:true,stdio:['pipe','pipe','pipe'],timeout:20000,maxBuffer:65536,input:JSON.stringify({schemaVersion:1,buildId,expectedRoot:plan.paths.privateRoot})}); // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
  if(r.error||r.status!==0||r.stderr.length)throw error('CONFIG_FAILED'); // Chỉ xử lý nhánh này khi thông tin lỗi hoặc kết quả trạng thái khác 0 hoặc độ dài dữ liệu.
  try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    const report=JSON.parse(r.stdout.toString()),expected=[plan.paths.configFile,plan.paths.compileLog,plan.cliConfigPreview.logging.file]; // Khai báo báo cáo kiểm tra để lưu kết quả JSON.parse; Khai báo kết quả mong đợi để lưu danh sách 3 mục.
    if(report.status!=='LOCAL_CONFIG_PREPARED_STUB_ONLY'||report.compilerCalled!==false||report.files.length!==3|| // Chỉ xử lý nhánh này khi kết quả trạng thái khác chuỗi "LOCAL_CONFIG_PREPARED_STUB_ONLY" hoặc compilerCalled khác sai hoặc độ dài dữ liệu khác 3 hoặc kết quả report.files.some.
      report.files.some((f,i)=>f.path!==expected[i]||!f.protected||!f.roundtrip_verified))throw error('CONFIG_FAILED'); // Gọi report.files.some để tiếp tục bước xử lý.
    const parsed=yaml.load(fs.readFileSync(plan.paths.configFile,'utf8'),{schema:yaml.JSON_SCHEMA,onWarning(){throw error('CONFIG_FAILED');}}); // Khai báo parsed để lưu kết quả yaml.load.
    if(!isDeepStrictEqual(parsed,plan.cliConfigPreview)||!isDeepStrictEqual(report.configPreview,plan.cliConfigPreview))throw error('CONFIG_FAILED'); // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả isDeepStrictEqual hoặc không có hoặc không đúng kết quả isDeepStrictEqual.
    return report; // Trả về báo cáo kiểm tra cho nơi gọi.
  }catch{throw error('CONFIG_FAILED');} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
} // Kết thúc hàm initializeLocalCliConfig.

async function runLocalCompileStub(buildId,mode='success',parent=process.env){ // Hàm runLocalCompileStub: xử lý runLocalCompileStub trong mô-đun hiện tại.
  if(!['success','failure'].includes(mode))throw error('INPUT_REJECTED'); // Chỉ xử lý nhánh này khi không có hoặc không đúng danh sách có mode.
  const plan=planLocalCompile(buildId),env=filterLocalCompileEnvironment(buildId,parent); // Khai báo kế hoạch biên dịch để lưu kết quả lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch; Khai báo môi trường tiến trình để lưu kết quả lọc biến môi trường và cố định thư mục tạm riêng.
  const setup=initializeLocalCliConfig(buildId); // Khai báo setup để lưu kết quả tạo cấu hình Arduino CLI riêng cho build Local.
  return captureFixedStub(plan,mode,env,setup,false); // Trả về kết quả captureFixedStub cho nơi gọi.
} // Kết thúc hàm runLocalCompileStub.

// Private executor: always the fixed Node fixture, never an executable supplied
// by a caller. Setup must precede either header scope.
async function captureFixedStub(plan,mode,env,setup,headerRequired){ // Hàm captureFixedStub: xử lý captureFixedStub trong mô-đun hiện tại.
  const logPath=plan.paths.compileLog; // Khai báo logPath để lưu compileLog.
  if(fs.lstatSync(logPath).isSymbolicLink()||fs.realpathSync.native(logPath).toLowerCase()!==logPath.toLowerCase())throw error('LOG_REJECTED'); // Chỉ xử lý nhánh này khi kết quả .isSymbolicLink hoặc kết quả .toLowerCase khác kết quả logPath.toLowerCase.
  const fd=fs.openSync(logPath,'r+'); // Khai báo fd để lưu kết quả fs.openSync.
  let log,done,child,timer,exitCode,ioFailed=false; // Khai báo log cho bước xử lý sau; Khai báo done cho bước xử lý sau; Khai báo tiến trình con cho bước xử lý sau; Khai báo bộ hẹn giờ cho bước xử lý sau; Khai báo exitCode cho bước xử lý sau; Khai báo ioFailed để lưu sai.
  try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    if(!fs.fstatSync(fd).isFile()||(!headerRequired&&fs.fstatSync(fd).size!==0))throw error('LOG_REJECTED'); // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả .isFile hoặc không có hoặc không đúng headerRequired và size khác 0.
    log=fs.createWriteStream(logPath,{fd,autoClose:false,start:fs.fstatSync(fd).size});done=finished(log);done.catch(()=>{}); // Cập nhật log bằng kết quả fs.createWriteStream.
    log.on('error',()=>{ioFailed=true;child?.kill();}); // Đăng ký xử lý sự kiện error.
    // Deliberately no real compiler path or executable override in this API.
    const fixture=path.resolve(__dirname,'../tests/fixtures/compiler-environment-stub.cjs'); // Khai báo fixture để lưu kết quả path.resolve.
    child=spawn(process.execPath,[fixture,'--stub-mode',mode,...(headerRequired?['--stub-header','required']:[]),...plan.commandPreview.argv], // Cập nhật tiến trình con bằng kết quả spawn.
      {cwd:plan.paths.stagingDir,env,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']}); // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
    child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false}); // Gọi child.stdout.pipe để tiếp tục bước xử lý.
    timer=setTimeout(()=>{ioFailed=true;child.kill();},15000); // Cập nhật bộ hẹn giờ bằng kết quả setTimeout.
    exitCode=await new Promise(resolve=>{ // Cập nhật exitCode bằng kết quả Promise.
      child.on('error',()=>{ioFailed=true;});child.on('close',resolve); // Đăng ký xử lý sự kiện error.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }catch{ioFailed=true;} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  finally{ // Hoàn tất các tham số của bước xử lý hiện tại.
    clearTimeout(timer); // Hủy bộ hẹn giờ không còn cần dùng.
    if(log){log.end();try{await done;}catch{ioFailed=true;}} // Chỉ xử lý nhánh này khi log.
    try{fs.fsyncSync(fd);}catch{ioFailed=true;}finally{fs.closeSync(fd);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(ioFailed)throw error('STUB_IO_FAILED'); // Chỉ xử lý nhánh này khi ioFailed.
  if(exitCode!==(mode==='failure'?7:0))throw error('STUB_REJECTED'); // Chỉ xử lý nhánh này khi exitCode khác giá trị tùy điều kiện.
  return Object.freeze({status:'STUB_ONLY_NOT_A_FIRMWARE_BUILD',buildId:plan.buildId,stubExitCode:exitCode,compilerCalled:false, // Trả về kết quả Object.freeze cho nơi gọi.
    rawOutputForwarded:false,privateLog:logPath,configAudit:setup.files, // Đặt trường rawOutputForwarded của đối tượng dữ liệu hoặc cấu hình.
    environmentPolicy:{systemAllowlist:Object.values(allow),arduinoOverridesDropped:true,otherVariablesDropped:true,privateTemp:true}}); // Đặt trường environmentPolicy của đối tượng dữ liệu hoặc cấu hình.
} // Kết thúc hàm captureFixedStub.

function absent(file){ // Hàm absent: kiểm đường dẫn chưa có trên đĩa.
  try{fs.lstatSync(file);return false;}catch(e){if(e.code==='ENOENT')return true;throw e;} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
} // Kết thúc hàm absent.

// Integration gate only; does not generate sources, compile, or publish pins.
// No consumer/executable override and no credential/error contents in results.
async function runLocalHeaderCompileStub(buildId,mode='success',parent=process.env,...extra){ // Hàm runLocalHeaderCompileStub: xử lý runLocalHeaderCompileStub trong mô-đun hiện tại.
  if(extra.length||!['success','failure'].includes(mode))throw error('INPUT_REJECTED'); // Chỉ xử lý nhánh này khi độ dài dữ liệu hoặc không có hoặc không đúng danh sách có mode.
  const plan=planLocalCompile(buildId),env=filterLocalCompileEnvironment(buildId,parent); // Khai báo kế hoạch biên dịch để lưu kết quả lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch; Khai báo môi trường tiến trình để lưu kết quả lọc biến môi trường và cố định thư mục tạm riêng.
  const setup=initializeLocalCliConfig(buildId); // refuses stale headers before DPAPI | Khai báo setup để lưu kết quả tạo cấu hình Arduino CLI riêng cho build Local.
  // Lazy import avoids a cycle with the shared environment filter. No header
  // provider is reached until this fresh, fixed-command gate has passed.
  const preflight=await require('./local-cli-preflight.cjs').preflightLocalCli(buildId,parent); // Khai báo preflight để lưu kết quả .preflightLocalCli.
  let sourceAudit,stagedAudit,stub,copyRemovedBeforeSource=false,failed=false,cleanupFailed=false; // Khai báo sourceAudit cho bước xử lý sau; Khai báo stagedAudit cho bước xử lý sau; Khai báo stub cho bước xử lý sau; Khai báo copyRemovedBeforeSource để lưu sai; Khai báo failed để lưu sai; Khai báo cleanupFailed để lưu sai.
  let phase='source_header'; // Khai báo phase để lưu chuỗi "source_header".
  try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    await withLocalMqttHeader(buildId,async source=>{ // Chờ hoàn tất: Cấp header MQTT tạm và dọn header khi callback kết thúc.
      sourceAudit=source.audit;phase='staged_header'; // Cập nhật sourceAudit bằng kết quả kiểm quyền.
      try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
        await withStagedHeaderCopy(buildId,async staged=>{ // Chờ hoàn tất: Tạo bản header biên dịch tạm và luôn dọn sau khi dùng.
          stagedAudit=staged.audit;phase='stub'; // Cập nhật stagedAudit bằng kết quả kiểm quyền.
          stub=await captureFixedStub(plan,mode,env,setup,true); // Cập nhật stub bằng kết quả captureFixedStub.
          if(stub.stubExitCode!==0)throw error('STUB_EXIT_FAILED'); // Chỉ xử lý nhánh này khi stubExitCode khác 0.
        }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
      }finally{ // Tiếp tục: Cấp header MQTT tạm và dọn header khi callback kết thúc.
        copyRemovedBeforeSource=absent(plan.paths.stagedHeader)&&!absent(plan.paths.sourceHeader); // Cập nhật copyRemovedBeforeSource bằng kết quả kiểm đường dẫn chưa có trên đĩa và không có hoặc không đúng kết quả kiểm đường dẫn chưa có trên đĩa.
      } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }catch(e){failed=true;cleanupFailed=e.code==='CLEANUP_FAILED';} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  const sourceRemoved=absent(plan.paths.sourceHeader),stagedRemoved=absent(plan.paths.stagedHeader); // Khai báo sourceRemoved để lưu kết quả kiểm đường dẫn chưa có trên đĩa; Khai báo stagedRemoved để lưu kết quả kiểm đường dẫn chưa có trên đĩa.
  if(cleanupFailed||!sourceRemoved||!stagedRemoved)throw error('CLEANUP_FAILED'); // Chỉ xử lý nhánh này khi cleanupFailed hoặc không có hoặc không đúng sourceRemoved hoặc không có hoặc không đúng stagedRemoved.
  if(failed||!stub||!copyRemovedBeforeSource){ // Chỉ xử lý nhánh này khi failed hoặc không có hoặc không đúng stub hoặc không có hoặc không đúng copyRemovedBeforeSource.
    const e=error('HEADER_STUB_FAILED'); // Khai báo e để lưu kết quả tạo lỗi đã giới hạn thông tin công khai.
    // Only locally constructed metadata, never the nested exception or output.
    e.phase=phase;e.stubExitCode=stub?.stubExitCode??null; // Cập nhật phase bằng phase.
    e.cleanup=Object.freeze({sourceRemoved,stagedRemoved,copyRemovedBeforeSource}); // Cập nhật cleanup bằng kết quả Object.freeze.
    throw e; // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  return Object.freeze({...stub,status:'HEADER_LIFECYCLE_STUB_ONLY_NOT_A_FIRMWARE_BUILD', // Trả về kết quả Object.freeze cho nơi gọi.
    preflight,sourceAudit,stagedAudit,cleanup:Object.freeze({sourceRemoved,stagedRemoved,copyRemovedBeforeSource})}); // Đặt trường preflight của đối tượng dữ liệu hoặc cấu hình.
} // Kết thúc hàm runLocalHeaderCompileStub.
module.exports={filterLocalCompileEnvironment,initializeLocalCliConfig,runLocalCompileStub,runLocalHeaderCompileStub}; // Cập nhật exports bằng đối tượng dữ liệu.
