'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const fs=require('node:fs'),path=require('node:path'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path.
const {spawn}=require('node:child_process'); // Nạp node:child_process để sử dụng spawn.
const {loadMqttProfile,resolveLocalFirmwarePaths}=require('./mqtt-profile.cjs'); // Nạp ./mqtt-profile.cjs để sử dụng loadMqttProfile, resolveLocalFirmwarePaths.
const {inspectLocalStaging}=require('./local-staging.cjs'); // Nạp ./local-staging.cjs để sử dụng inspectLocalStaging.
const {withMqttCredential}=require('./mqtt-credentials.cjs'); // Nạp ./mqtt-credentials.cjs để sử dụng withMqttCredential.
const prefix=Buffer.from('#pragma once\n#define CNC_MQTT_USERNAME "cnc_esp32"\n#define CNC_MQTT_PASSWORD "'); // Khai báo prefix để lưu kết quả Buffer.from.
const suffix=Buffer.from('"\n'); // Khai báo suffix để lưu kết quả Buffer.from.
const error=code=>Object.assign(Error('Temporary MQTT header operation failed (details redacted)'),{code}); // Hàm error: tạo đối tượng lỗi với mã xử lý phù hợp.

function headerAbsent(file){ // Hàm headerAbsent: kiểm header tạm chưa tồn tại.
  try {fs.lstatSync(file);return false;}catch(e){if(e.code==='ENOENT')return true;throw e;} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
} // Kết thúc hàm headerAbsent.

function startHelper(){ // Hàm startHelper: mở helper cấp header qua kênh riêng.
  const executable=path.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe'); // Khai báo đường dẫn chương trình thực thi để lưu kết quả path.join.
  const child=spawn(executable,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File', // Khai báo tiến trình con để lưu kết quả spawn.
    path.join(__dirname,'temporary-mqtt-header.ps1')],{windowsHide:true,stdio:['pipe','pipe','pipe']}); // Gọi path.join để tiếp tục bước xử lý.
  let resolveReady,rejectReady,resolveClosed,readyAudit,closedAudit,failed=false,pending='',received=0; // Khai báo hàm báo đã sẵn sàng cho bước xử lý sau; Khai báo hàm báo khởi tạo thất bại cho bước xử lý sau; Khai báo hàm báo đã kết thúc cho bước xử lý sau; Khai báo readyAudit cho bước xử lý sau; Khai báo closedAudit cho bước xử lý…
  const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;}); // Khai báo tín hiệu đã sẵn sàng để lưu kết quả Promise.
  ready.catch(()=>{}); // A helper can close while DPAPI is still being read. | Gọi ready.catch để tiếp tục bước xử lý.
  const closed=new Promise(resolve=>{resolveClosed=resolve;}); // Khai báo cờ đã đóng để lưu kết quả Promise.
  child.stdout.on('data',chunk=>{ // Đăng ký xử lý sự kiện data.
    received+=chunk.length; // Cập nhật mốc nhận dữ liệu bằng độ dài dữ liệu.
    if(received>16384){failed=true;child.stdin.end();rejectReady(error('HEADER_FAILED'));return;} // Chỉ xử lý nhánh này khi mốc nhận dữ liệu lớn hơn 16384.
    pending+=chunk.toString('utf8'); // Cập nhật các yêu cầu đang chờ bằng kết quả chunk.toString.
    let newline; // Khai báo newline cho bước xử lý sau.
    while((newline=pending.indexOf('\n'))>=0){ // Tiếp tục vòng lặp khi biểu thức đã tính ít nhất bằng 0.
      const line=pending.slice(0,newline);pending=pending.slice(newline+1); // Khai báo line để lưu kết quả pending.slice.
      try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
        const report=JSON.parse(line); // Khai báo báo cáo kiểm tra để lưu kết quả JSON.parse.
        if(report.status==='READY'&&!readyAudit){readyAudit=report;resolveReady(report);} // Chỉ xử lý nhánh này khi kết quả trạng thái bằng chuỗi "READY" và không có hoặc không đúng readyAudit.
        else if(report.status==='CLOSED'&&!closedAudit)closedAudit=report; // Chỉ xử lý nhánh này khi kết quả trạng thái bằng chuỗi "CLOSED" và không có hoặc không đúng closedAudit.
        else throw error('HEADER_FAILED'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
      }catch{failed=true;child.stdin.end();rejectReady(error('HEADER_FAILED'));} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  child.stderr.on('data',chunk=>{failed=true;chunk.fill(0);}); // Đăng ký xử lý sự kiện data.
  child.on('error',()=>{failed=true;rejectReady(error('HEADER_FAILED'));}); // Đăng ký xử lý sự kiện error.
  child.stdin.on('error',()=>{failed=true;rejectReady(error('HEADER_FAILED'));}); // Đăng ký xử lý sự kiện error.
  child.on('close',code=>{ // Đăng ký xử lý sự kiện close.
    if(!readyAudit)rejectReady(error('HEADER_FAILED')); // Chỉ xử lý nhánh này khi không có hoặc không đúng readyAudit.
    resolveClosed({code,failed,report:closedAudit}); // Gọi resolveClosed để tiếp tục bước xử lý.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  return { // Trả về đối tượng dữ liệu cho nơi gọi.
    ready, // Đặt trường tín hiệu đã sẵn sàng của đối tượng dữ liệu hoặc cấu hình.
    async send(metadata,bytes){ // Đặt trường send của đối tượng dữ liệu hoặc cấu hình.
      await new Promise((resolve,reject)=>child.stdin.write(JSON.stringify(metadata)+'\n',e=>e?reject(error('HEADER_FAILED')):resolve())); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
      await new Promise((resolve,reject)=>child.stdin.write(bytes,e=>e?reject(error('HEADER_FAILED')):resolve())); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
    }, // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    async finish(){child.stdin.end();return closed;} // Đặt trường finish của đối tượng dữ liệu hoặc cấu hình.
  }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc hàm startHelper.

// Header is visible only during consume. Return metadata only; never return a
// consumer's file contents/error or cache credentials. Caller must not log/copy
// the private file; copies it creates are outside this scoped cleanup.
async function withLocalMqttHeader(buildId,consume){ // Hàm withLocalMqttHeader: cấp header MQTT tạm và dọn header khi callback kết thúc.
  let helper,headerPath,readyAudit,failed=false,closed; // Khai báo helper cho bước xử lý sau; Khai báo headerPath cho bước xử lý sau; Khai báo readyAudit cho bước xử lý sau; Khai báo failed để lưu sai; Khai báo cờ đã đóng cho bước xử lý sau.
  try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    if(typeof consume!=='function')throw error('HEADER_FAILED'); // Chỉ xử lý nhánh này khi kiểu dữ liệu của consume khác chuỗi "function".
    const profile=loadMqttProfile('local'),selected=resolveLocalFirmwarePaths(buildId); // Khai báo hồ sơ cấu hình để lưu kết quả nạp cấu hình broker, thiết bị và thư mục theo profile; Khai báo lựa chọn build để lưu kết quả tính các đường dẫn build Local từ mã build đã kiểm tra.
    inspectLocalStaging(buildId); // Before DPAPI, verify path/owner/DACL. | Gọi inspectLocalStaging để tiếp tục bước xử lý.
    headerPath=path.join(selected.firmwareWorkspace,'mqtt_private.h'); // Cập nhật headerPath bằng kết quả path.join.
    if(!headerAbsent(headerPath))throw error('HEADER_EXISTS'); // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả kiểm header tạm chưa tồn tại.
    helper=startHelper(); // Cập nhật helper bằng kết quả mở helper cấp header qua kênh riêng.
    await withMqttCredential('local','esp32',async credential=>{ // Chờ hoàn tất: Cấp thông tin đăng nhập trong phạm vi callback rồi xóa bộ đệm.
      if(credential.username!=='cnc_esp32'||!Buffer.isBuffer(credential.password)||credential.password.length!==44)throw error('HEADER_FAILED'); // Chỉ xử lý nhánh này khi tên tài khoản khác chuỗi "cnc_esp32" hoặc không có hoặc không đúng kết quả Buffer.isBuffer hoặc độ dài dữ liệu khác 44.
      const bytes=Buffer.concat([prefix,credential.password,suffix]); // Khai báo dữ liệu byte để lưu kết quả Buffer.concat.
      try{await helper.send({schemaVersion:1,buildId,expectedRoot:profile.paths.privateRoot,payloadLength:bytes.length},bytes);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
      finally{bytes.fill(0);} // Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
    }); // Provider buffer is wiped before invoking the consumer. | Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    readyAudit=await helper.ready; // Cập nhật readyAudit bằng tín hiệu đã sẵn sàng.
    if(readyAudit.path!==headerPath||!readyAudit.protected||!readyAudit.roundtrip_verified||readyAudit.rules?.length!==2)throw error('HEADER_FAILED'); // Chỉ xử lý nhánh này khi đường dẫn khác headerPath hoặc không có hoặc không đúng cờ không kế thừa quyền hoặc không có hoặc không đúng roundtrip_verified hoặc độ dài dữ liệu khác 2.
    await consume(Object.freeze({buildId,headerPath,workspace:selected.firmwareWorkspace,audit:readyAudit})); // Chờ hoàn tất: Gọi consume để tiếp tục bước xử lý.
  }catch{failed=true;} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  finally{ // Hoàn tất các tham số của bước xử lý hiện tại.
    if(helper)closed=await helper.finish(); // EOF asks helper to close/delete in finally. | Chỉ xử lý nhánh này khi helper.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(closed?.report?.created&&(!closed.report.removed||!headerAbsent(headerPath)))throw error('CLEANUP_FAILED'); // Chỉ xử lý nhánh này khi created và không có hoặc không đúng removed hoặc không có hoặc không đúng kết quả kiểm header tạm chưa tồn tại.
  if(failed||!closed||closed.code!==0||closed.failed||!closed.report?.created||!closed.report.removed)throw error('HEADER_FAILED'); // Kiểm nhóm điều kiện về mã kết quả hoặc mã nguồn, failed, created, báo cáo kiểm tra, removed; chỉ chạy nhánh khi biểu thức đúng.
  return Object.freeze({buildId,headerPath,removed:true,audit:readyAudit}); // Trả về kết quả Object.freeze cho nơi gọi.
} // Kết thúc hàm withLocalMqttHeader.

module.exports={withLocalMqttHeader}; // Cập nhật exports bằng đối tượng dữ liệu.
