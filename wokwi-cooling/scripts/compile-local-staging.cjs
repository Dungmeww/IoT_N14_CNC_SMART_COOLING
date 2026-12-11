'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const fs=require('node:fs'),path=require('node:path'),{spawn,spawnSync}=require('node:child_process'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:child_process để sử dụng spawn, spawnSync.
const {planLocalCompile}=require('./compile-local-dry-run.cjs'); // Nạp ./compile-local-dry-run.cjs để sử dụng planLocalCompile.
const executable=()=>path.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe'); // Hàm executable: lấy đường dẫn PowerShell hệ thống dùng cho helper.
const args=()=>['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'compile-local-staging.ps1')]; // Hàm args: chuẩn bị các tham số cố định để gọi helper PowerShell.
const failure=code=>Object.assign(Error('Local compile staging failed (details redacted)'),{code}); // Hàm failure: tạo lỗi đã giới hạn thông tin để không lộ dữ liệu riêng.
const request=(plan,operation)=>({schemaVersion:1,operation,buildId:plan.buildId,expectedRoot:plan.paths.privateRoot}); // Hàm request: tạo metadata yêu cầu gắn với mã build và thư mục riêng.

function prepareCompileWorkingDirs(buildId,...extra){ // Hàm prepareCompileWorkingDirs: tạo các thư mục biên dịch riêng có kiểm quyền.
  if(extra.length||process.platform!=='win32')throw failure('INPUT_REJECTED'); // Chỉ xử lý nhánh này khi độ dài dữ liệu hoặc platform khác chuỗi "win32".
  const plan=planLocalCompile(buildId); // Khai báo kế hoạch biên dịch để lưu kết quả lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch.
  const result=spawnSync(executable(),args(),{windowsHide:true,stdio:['pipe','pipe','pipe'],timeout:20000,maxBuffer:65536, // Khai báo kết quả xử lý để lưu kết quả spawnSync.
    input:JSON.stringify(request(plan,'prepare'))+'\n'}); // Đặt trường input của đối tượng dữ liệu hoặc cấu hình.
  if(result.error||result.status!==0||result.stderr.length)throw failure('PREPARE_FAILED'); // Chỉ xử lý nhánh này khi thông tin lỗi hoặc kết quả trạng thái khác 0 hoặc độ dài dữ liệu.
  let report; // Khai báo báo cáo kiểm tra cho bước xử lý sau.
  try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    report=JSON.parse(result.stdout.toString()); // Cập nhật báo cáo kiểm tra bằng kết quả JSON.parse.
    const expected=[plan.paths.stagingDir,plan.paths.outputDir,plan.paths.cacheDir,plan.paths.tempDir,plan.paths.logsDir,plan.paths.downloadsDir]; // Khai báo kết quả mong đợi để lưu danh sách 6 mục.
    if(report.status!=='WORKING_DIRS_PREPARED_NOT_BUILD_READY'||report.compilerCalled!==false||report.configWritten!==false|| // Kiểm nhóm điều kiện về kết quả trạng thái, compilerCalled, configWritten, độ dài dữ liệu, danh sách thư mục; chỉ chạy nhánh khi biểu thức đúng.
      report.directories.length!==6||report.sourceFiles.length!==3||report.directories.some((d,i)=>d.path!==expected[i]||!d.verified))throw failure('PREPARE_FAILED'); // Tiếp tục đối chiếu độ dài dữ liệu khác 6.
    for(let i=0;i<3;i++)if(report.sourceFiles[i].path!==plan.sourceCopies[i].to||!report.sourceFiles[i].protected||!report.sourceFiles[i].roundtrip_verified)throw failure('PREPARE_FAILED'); // Lặp các bước xử lý trong giới hạn bộ đếm hoặc điều kiện đã đặt.
  }catch{throw failure('PREPARE_FAILED');} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  return report; // metadata only; no config/manifest/pin writes, no compiler | Trả về báo cáo kiểm tra cho nơi gọi.
} // Kết thúc hàm prepareCompileWorkingDirs.

async function withStagedHeaderCopy(buildId,consume,...extra){ // Hàm withStagedHeaderCopy: tạo bản header biên dịch tạm và luôn dọn sau khi dùng.
  if(extra.length||typeof consume!=='function'||process.platform!=='win32')throw failure('INPUT_REJECTED'); // Chỉ xử lý nhánh này khi độ dài dữ liệu hoặc kiểu dữ liệu của consume khác chuỗi "function" hoặc platform khác chuỗi "win32".
  const plan=planLocalCompile(buildId),child=spawn(executable(),args(),{windowsHide:true,stdio:['pipe','pipe','pipe']}); // Khai báo kế hoạch biên dịch để lưu kết quả lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch; Khai báo tiến trình con để lưu kết quả spawn.
  let resolveReady,rejectReady,resolveClosed,readyAudit,closedAudit,failed=false,cleanupFailed=false,pending='',received=0; // Khai báo hàm báo đã sẵn sàng cho bước xử lý sau; Khai báo hàm báo khởi tạo thất bại cho bước xử lý sau; Khai báo hàm báo đã kết thúc cho bước xử lý sau; Khai báo readyAudit cho bước xử lý sau; Khai báo closedAudit cho bước xử lý…
  const errorChunks=[];let errorLength=0; // Khai báo errorChunks để lưu danh sách 0 mục.
  const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});ready.catch(()=>{}); // Khai báo tín hiệu đã sẵn sàng để lưu kết quả Promise.
  const closed=new Promise(resolve=>{resolveClosed=resolve;}); // Khai báo cờ đã đóng để lưu kết quả Promise.
  child.stdout.on('data',chunk=>{ // Đăng ký xử lý sự kiện data.
    received+=chunk.length; // Cập nhật mốc nhận dữ liệu bằng độ dài dữ liệu.
    if(received>16384){failed=true;rejectReady(failure('COPY_FAILED'));child.stdin.end();return;} // Chỉ xử lý nhánh này khi mốc nhận dữ liệu lớn hơn 16384.
    pending+=chunk.toString();let newline; // Cập nhật các yêu cầu đang chờ bằng kết quả chunk.toString.
    while((newline=pending.indexOf('\n'))>=0){ // Tiếp tục vòng lặp khi biểu thức đã tính ít nhất bằng 0.
      const line=pending.slice(0,newline);pending=pending.slice(newline+1); // Khai báo line để lưu kết quả pending.slice.
      try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
        const r=JSON.parse(line); // Khai báo r để lưu kết quả JSON.parse.
        if(r.status==='READY'&&!readyAudit){readyAudit=r.audit;resolveReady(r.audit);} // Chỉ xử lý nhánh này khi kết quả trạng thái bằng chuỗi "READY" và không có hoặc không đúng readyAudit.
        else if(r.status==='CLOSED'&&!closedAudit)closedAudit=r; // Chỉ xử lý nhánh này khi kết quả trạng thái bằng chuỗi "CLOSED" và không có hoặc không đúng closedAudit.
        else throw failure('COPY_FAILED'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
      }catch{failed=true;rejectReady(failure('COPY_FAILED'));child.stdin.end();} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  child.stderr.on('data',chunk=>{failed=true;errorLength+=chunk.length;if(errorLength<=128)errorChunks.push(chunk);else chunk.fill(0);}); // Đăng ký xử lý sự kiện data.
  child.on('error',()=>{failed=true;rejectReady(failure('COPY_FAILED'));}); // Đăng ký xử lý sự kiện error.
  child.stdin.on('error',()=>{failed=true;rejectReady(failure('COPY_FAILED'));}); // Đăng ký xử lý sự kiện error.
  child.on('close',code=>{ // Đăng ký xử lý sự kiện close.
    const diagnostic=Buffer.concat(errorChunks); // Khai báo diagnostic để lưu kết quả Buffer.concat.
    cleanupFailed=diagnostic.equals(Buffer.from('CNC_COMPILE_STAGING_ERROR:CLEANUP_FAILED')); // Cập nhật cleanupFailed bằng kết quả diagnostic.equals.
    diagnostic.fill(0);errorChunks.forEach(chunk=>chunk.fill(0)); // Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
    if(!readyAudit)rejectReady(failure('COPY_FAILED'));resolveClosed({code,report:closedAudit}); // Chỉ xử lý nhánh này khi không có hoặc không đúng readyAudit.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  let consumerFailed=false,done; // Khai báo consumerFailed để lưu sai; Khai báo done cho bước xử lý sau.
  try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    child.stdin.write(JSON.stringify(request(plan,'copy-header'))+'\n'); // Gọi child.stdin.write để tiếp tục bước xử lý.
    const audit=await ready; // Khai báo kết quả kiểm quyền để lưu tín hiệu đã sẵn sàng.
    if(audit.path!==plan.paths.stagedHeader||!audit.protected||!audit.roundtrip_verified)throw failure('COPY_FAILED'); // Chỉ xử lý nhánh này khi đường dẫn khác stagedHeader hoặc không có hoặc không đúng cờ không kế thừa quyền hoặc không có hoặc không đúng roundtrip_verified.
    await consume(Object.freeze({buildId,headerPath:plan.paths.stagedHeader,audit})); // Chờ hoàn tất: Gọi consume để tiếp tục bước xử lý.
  }catch{consumerFailed=true;} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  finally{child.stdin.end();done=await closed;} // Kết thúc hoặc giải phóng stdin theo vòng đời phiên.
  if(cleanupFailed||(done.report?.created&&(!done.report.removed||fs.existsSync(plan.paths.stagedHeader))))throw failure('CLEANUP_FAILED'); // Chỉ xử lý nhánh này khi cleanupFailed hoặc created và không có hoặc không đúng removed hoặc đường dẫn đã tồn tại.
  if(consumerFailed||failed||done.code!==0||!done.report?.created||!done.report.removed)throw failure('COPY_FAILED'); // Chỉ xử lý nhánh này khi consumerFailed hoặc failed hoặc mã kết quả hoặc mã nguồn khác 0 hoặc không có hoặc không đúng created hoặc không có hoặc không đúng removed.
  return {buildId,removed:true,audit:readyAudit}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm withStagedHeaderCopy.
module.exports={prepareCompileWorkingDirs,withStagedHeaderCopy}; // Cập nhật exports bằng đối tượng dữ liệu.
