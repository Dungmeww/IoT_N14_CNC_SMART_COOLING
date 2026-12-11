const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),{randomUUID}=require('node:crypto'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:net để sử dụng net; Nạp node:crypto để sử dụng randomUUID.
const {EventEmitter}=require('node:events'),{execFile}=require('node:child_process'); // Nạp node:events để sử dụng EventEmitter; Nạp node:child_process để sử dụng execFile.
const {TelnetReceiver,parseData,verifyBuild}=require('./read-vscode-serial.cjs'); // Nạp ./read-vscode-serial.cjs để sử dụng TelnetReceiver, parseData, verifyBuild.
const root=path.resolve(__dirname,'..'); // Khai báo thư mục gốc để lưu kết quả path.resolve.
// Gọi helper C# đã ghim, nhận kết quả JSON, không tự sửa UI.
function nativeHelper(args,{signal}={}){return new Promise((resolve,reject)=>{ // Hàm nativeHelper: xử lý nativeHelper trong mô-đun hiện tại.
 execFile(path.join(root,'.tools/vscode-sensor-helper.exe'),args,{windowsHide:true,timeout:12000,maxBuffer:32768,...(signal?{signal}:{})},(error,stdout)=>{ // Chạy tiến trình con với tham số và giới hạn đã chọn.
  try{resolve(JSON.parse(stdout));}catch{reject(error||Error('Invalid native helper response'));} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
 }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
});} // Kết thúc hàm nativeHelper.
// Adapter nối dữ liệu Serial với thao tác ds1 native.
class VscodeSession extends EventEmitter { // Khai báo lớp VscodeSession để quản lý trạng thái và các thao tác liên quan.
 constructor({directory,onEvent=()=>{},helper=nativeHelper,now=Date.now,profile='hivemq',buildId}={}){ // Phương thức constructor: khởi tạo trạng thái, mã thiết bị và đồng hồ của đối tượng.
  super();this.now=now;this.onEvent=onEvent;this.helper=helper; // Gọi callback để tiếp tục bước xử lý.
  if(!['hivemq','local'].includes(profile)||(profile==='hivemq'&&buildId!==undefined))throw Error('Invalid adapter build selection'); // Chỉ xử lý nhánh này khi không có hoặc không đúng danh sách có hồ sơ cấu hình hoặc hồ sơ cấu hình bằng chuỗi "hivemq" và mã build khác undefined.
  this.buildSelection=profile==='local'?{profile,buildId}:{profile};this.localGuard=profile==='local';this.helperAbort=null; // Cập nhật buildSelection bằng giá trị tùy điều kiện.
  // Chọn đúng thư mục firmware theo profile/build đã xác minh.
  this.workspace=profile==='local'?require('./mqtt-profile.cjs').resolveLocalFirmwarePaths(buildId).firmwareWorkspace:path.join(root,'firmware'); // Cập nhật workspace bằng giá trị tùy điều kiện.
  this.directory=directory;fs.mkdirSync(directory,{recursive:true});this.guardPath=path.join(directory,'bridge-write-guard.json'); // Cập nhật thư mục bằng thư mục.
  this.connected=false;this.closed=false;this.boot=null;this.latest=null;this.active=null;this.sockets=[];this.epoch=0; // Cập nhật cờ đã kết nối bằng sai.
  this.publishGuard(); // Gọi .publishGuard để tiếp tục bước xử lý.
  this.watchdog=setInterval(()=>{if(this.active&&(!this.connected||!this.latest||this.now()-this.latest.received_at_ms>=2000))this.invalidate('Serial stale/disconnected');},100); // Cập nhật watchdog bằng kết quả setInterval.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 note(type,extra={}){this.onEvent({at:new Date(this.now()).toISOString(),type,...extra});} // Phương thức note: xử lý trạng thái và dữ liệu của đối tượng.
 // Ghi Boot, seq, độ mới và permit để helper kiểm trước/sau ghi.
 publishGuard(){ // Phương thức publishGuard: xử lý trạng thái và dữ liệu của đối tượng.
  const temp=this.guardPath+'.new',a=this.active; // Khai báo temp để lưu guardPath cộng chuỗi ".new"; Khai báo a để lưu active.
  const text=JSON.stringify({connected:this.connected&&!this.closed,boot:this.boot,seq:this.latest?.seq||0,received_at_ms:this.latest?.received_at_ms||0,permit_id:a?.id||'',allowed:!!a&&!a.revoked,bridge_epoch:this.epoch}); // Khai báo nội dung văn bản để lưu kết quả JSON.stringify.
  // Retry Local Windows rename EPERM only with no native write in flight.
  // Keep the original timestamp/permit; never fall back to an in-place write.
  for(let attempt=0;;attempt++){ // Lặp các bước xử lý trong giới hạn bộ đếm hoặc điều kiện đã đặt.
   let renaming=false; // Khai báo renaming để lưu sai.
   try{fs.writeFileSync(temp,text);renaming=true;fs.renameSync(temp,this.guardPath);return;} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
   catch(error){ // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
    // Có native write đang chạy thì hủy permit và helper khi công bố guard lỗi.
    if(this.localGuard&&this.helperAbort){ // Chỉ xử lý nhánh này khi localGuard và helperAbort.
     if(a&&!a.revoked){a.revoked=true;this.epoch++;} // Chỉ xử lý nhánh này khi a và không có hoặc không đúng revoked.
     this.helperAbort.abort();throw error; // Gọi .helperAbort.abort để tiếp tục bước xử lý.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    if(!this.localGuard||process.platform!=='win32'||!renaming||error.code!=='EPERM'||attempt>=3)throw error; // Kiểm nhóm điều kiện về localGuard, platform, mã kết quả hoặc mã nguồn; chỉ chạy nhánh khi biểu thức đúng.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,5*(2**attempt)); // Gọi Atomics.wait để tiếp tục bước xử lý.
   } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 // Thu hồi permit ngay khi phiên không còn an toàn.
 invalidate(reason){ // Phương thức invalidate: xử lý trạng thái và dữ liệu của đối tượng.
  if(this.active&&!this.active.revoked){this.active.revoked=true;this.epoch++;this.publishGuard();this.note('permit_revoked',{permit_id:this.active.id,reason});} // Chỉ xử lý nhánh này khi active và không có hoặc không đúng revoked.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 bridgeEvent(e){if(e.type==='paused'||e.type==='readback_cancelled'||e.type==='error')this.invalidate('core: '+(e.reason||e.message||e.type));} // Phương thức bridgeEvent: xử lý trạng thái và dữ liệu của đối tượng.
 // Đọc Boot/seq Serial; từ chối phiên lẫn hoặc thứ tự mẫu lùi.
 acceptLine(line){ // Phương thức acceptLine: xử lý trạng thái và dữ liệu của đối tượng.
  const b=line.match(/^\[BOOT\] id=([\w-]+)\s/); // Khai báo b để lưu kết quả line.match.
  if(b){if(this.boot&&this.boot!==b[1]){this.invalidate('Serial boot changed');this.latest=null;}this.boot=b[1];this.note('serial_boot',{boot:this.boot});} // Chỉ xử lý nhánh này khi b.
  const f=parseData(line);if(!f)return; // Khai báo f để lưu kết quả đọc dòng Serial thành số đo, PWM, trạng thái và mã Boot.
  if(!this.boot||f.boot!==this.boot||(this.latest&&(f.seq<=this.latest.seq||f.uptime_ms<=this.latest.uptime_ms))){this.invalidate('Serial identity mismatch');throw Error('Serial identity mismatch');} // Kiểm nhóm điều kiện về phiên khởi động, mẫu mới nhất, số thứ tự mẫu, thời gian ESP32 đã chạy; chỉ chạy nhánh khi biểu thức đúng.
  this.latest={...f,received_at_ms:this.now()};if(!f.sensor_ok)this.invalidate('Serial sensor fault');this.publishGuard();this.emit('frame',this.latest); // Cập nhật mẫu mới nhất bằng đối tượng dữ liệu.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 start(){this.verified=verifyBuild(this.buildSelection);this.connect();return this;} // Phương thức start: xử lý trạng thái và dữ liệu của đối tượng.
 connect(){ // Phương thức connect: xử lý trạng thái và dữ liệu của đối tượng.
  if(this.closed)return;const decoder=new TelnetReceiver();let pending=''; // Chỉ xử lý nhánh này khi cờ đã đóng.
  // Chỉ nhận Serial RFC2217 tại 127.0.0.1:4000, không ghi UART.
  const socket=this.socket=net.createConnection({host:'127.0.0.1',port:4000});this.sockets.push(socket); // Khai báo kết nối socket để lưu biểu thức đã tính.
  socket.on('connect',()=>{this.connected=true;this.boot=null;this.latest=null;this.publishGuard();this.note('serial_connected');}); // Đăng ký xử lý sự kiện connect.
  socket.on('data',chunk=>{ // Đăng ký xử lý sự kiện data.
   if(this.closed)return;this.emit('wire',chunk);pending+=decoder.decode(chunk).toString('utf8'); // Chỉ xử lý nhánh này khi cờ đã đóng.
   try{if(pending.length>65536)throw Error('Serial line too long');while(pending.includes('\n')){const at=pending.indexOf('\n'),line=pending.slice(0,at).replace(/\r$/,'');pending=pending.slice(at+1);this.emit('line',line);this.acceptLine(line);}} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
   catch(e){this.invalidate(e.message);this.note('serial_error',{message:e.message});socket.destroy();} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  socket.on('error',e=>{if(!this.closed&&e.code!=='ECONNREFUSED')this.note('serial_error',{message:e.message});}); // Đăng ký xử lý sự kiện error.
  socket.on('close',()=>{if(this.closed)return;this.connected=false;this.invalidate('Serial disconnected');this.boot=null;this.latest=null;this.publishGuard();this.retry=setTimeout(()=>this.connect(),500);}); // Đăng ký xử lý sự kiện close.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 // Yêu cầu cùng Boot, Serial mới dưới 2 giây, seq/uptime nằm trong giới hạn.
 checkSession(d){ // Phương thức checkSession: xử lý trạng thái và dữ liệu của đối tượng.
  const s=this.latest; // Khai báo s để lưu mẫu mới nhất.
  return !!s&&!this.closed&&this.connected&&s.sensor_ok&&this.now()-s.received_at_ms<2000&&s.boot===d.boot_id&&s.seq>=d.seq&&s.seq-d.seq<=3&&Math.abs(s.uptime_ms-d.uptime_ms)<=3500; // Trả về không có hoặc không đúng không có hoặc không đúng s và không có hoặc không đúng cờ đã đóng và cờ đã kết nối và cờ cảm biến hợp lệ và kết quả .now trừ received_at_ms nhỏ hơn 2000 và phiên khởi động bằng mã Boot và số thứ tự…
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 // Chỉ kiểm cửa sổ Wokwi và popup cảm biến, chưa ghi nhiệt độ.
 async inspect(){return this.helper(['inspect',this.workspace]);} // Phương thức inspect: đọc trạng thái phiên mà không phát lệnh điều khiển.
 // Mỗi lần chỉ cho một native write, nhiệt độ phải trong khoảng DS18B20.
 async write(target,guard){ // Phương thức write: xử lý trạng thái và dữ liệu của đối tượng.
  if(this.active)throw Error('Concurrent native writes refused'); // Chỉ xử lý nhánh này khi active.
  if(!Number.isFinite(target)||target<-55||target>125)throw Error('Model target outside DS range'); // Chỉ xử lý nhánh này khi không có hoặc không đúng điều kiện kiểu số của target hoặc target nhỏ hơn kết quả phép - trên 55 hoặc target lớn hơn 125.
  if(!await guard())return null; // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả guard.
  // Cấp mã ghi riêng; permit đã thu hồi không được dùng lại.
  const permit={id:randomUUID(),boot:this.boot,revoked:false};this.active=permit; // Khai báo permit để lưu đối tượng dữ liệu.
  let checking=false; // Khai báo checking để lưu sai.
  const refresh=async()=>{if(checking||permit.revoked||this.active!==permit)return;checking=true;try{if(!await guard())this.invalidate('core guard invalid');}catch(e){this.invalidate(e.message);}finally{checking=false;}}; // Khai báo refresh để lưu hàm xử lý.
  let timer; // Khai báo bộ hẹn giờ cho bước xử lý sau.
  try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
   this.publishGuard();timer=setInterval(refresh,25); // Gọi .publishGuard để tiếp tục bước xử lý.
   this.note('helper_start',{permit_id:permit.id,boot:permit.boot,target}); // Gọi .note để tiếp tục bước xử lý.
   await refresh();if(permit.revoked)return null; // Chờ hoàn tất: Gọi refresh để tiếp tục bước xử lý.
   if(this.localGuard)this.helperAbort=new AbortController(); // Chỉ xử lý nhánh này khi localGuard.
   // Helper kiểm workspace, Serial và permit trước khi đổi ds1.
   const ui=await this.helper(['set',this.workspace,String(target),this.guardPath,permit.boot,permit.id],this.helperAbort?{signal:this.helperAbort.signal}:undefined); // Khai báo ui để lưu kết quả .helper.
   // Preserve native failure-time metadata before a newer JS guard can cancel
   // the operation. Never log raw helper details, guard contents or extra keys.
   const d=ui.serial_guard_failure; // Khai báo d để lưu serial_guard_failure.
   if(ui.ok===false&&d&&typeof d==='object'&&!Array.isArray(d)&&d.schema===1){ // Chỉ xử lý nhánh này khi ok bằng sai và d và kiểu dữ liệu của d bằng chuỗi "object" và không có hoặc không đúng d là mảng và phiên bản định dạng bằng 1.
    const diagnostic={schema:1}; // Khai báo diagnostic để lưu đối tượng dữ liệu.
    if(['serial','permit'].includes(d.stage))diagnostic.stage=d.stage; // Chỉ xử lý nhánh này khi danh sách có stage.
    if(['before_set_value','await_set_value_ack','after_set_value_ack'].includes(d.check_site))diagnostic.check_site=d.check_site; // Chỉ xử lý nhánh này khi danh sách có check_site.
    for(const k of ['now_ms','received_at_ms','age_ms','seq'])if(Number.isSafeInteger(d[k]))diagnostic[k]=d[k]; // Duyệt từng mục trong danh sách 4 mục để xử lý độc lập.
    for(const k of ['connected','write_applied','permit_required','permit_present','permit_matches','allowed_present','allowed'])if(typeof d[k]==='boolean')diagnostic[k]=d[k]; // Duyệt từng mục trong danh sách 7 mục để xử lý độc lập.
    for(const k of ['observed_boot','expected_boot'])if(d[k]===null||typeof d[k]==='string'&&/^[\w-]{1,64}$/.test(d[k]))diagnostic[k]=d[k]; // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
    const predicates=['disconnected','boot_mismatch','seq_below_one','timestamp_in_future','serial_age_exceeded','permit_missing','permit_mismatch','allowed_missing','permit_not_allowed']; // Khai báo predicates để lưu danh sách 9 mục.
    if(Array.isArray(d.failed_predicates))diagnostic.failed_predicates=[...new Set(d.failed_predicates.filter(x=>predicates.includes(x)))].slice(0,predicates.length); // Chỉ xử lý nhánh này khi failed_predicates là mảng.
    this.note('helper_guard_failed',{permit_id:permit.id,boot:permit.boot,write_applied:ui.write_applied===true,serial_guard_failure:diagnostic}); // Gọi .note để tiếp tục bước xử lý.
   } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
   // Kiểm lại quyền sau helper; quyền mất thì không nhận kết quả là thành công.
   const valid=await guard(); // Khai báo cờ hợp lệ để lưu kết quả guard.
   if(permit.revoked||!valid){this.invalidate('core guard invalid after helper');this.note('helper_cancelled',{permit_id:permit.id,write_applied:ui.ok?true:ui.write_applied===true,error:ui.error});return null;} // Chỉ xử lý nhánh này khi revoked hoặc không có hoặc không đúng cờ hợp lệ.
   if(!ui.ok)throw Error(ui.error||'Native helper failed'); // Chỉ xử lý nhánh này khi không có hoặc không đúng ok.
   this.note('helper_applied',{permit_id:permit.id,boot:permit.boot,target,before:ui.before,after:ui.after,applied_at_ms:ui.applied_at_ms}); // Gọi .note để tiếp tục bước xử lý.
   return {before:ui.before,after:ui.after,target}; // Trả về đối tượng dữ liệu cho nơi gọi.
  }finally{clearInterval(timer);this.helperAbort=null;if(this.active===permit){this.active=null;this.publishGuard();}this.emit('idle');} // Hủy bộ hẹn giờ không còn cần dùng.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 // Đếm byte gửi để kiểm hợp đồng Serial chỉ nhận.
 get payloadBytesWritten(){return this.sockets.reduce((sum,s)=>sum+s.bytesWritten,0);} // Phương thức payloadBytesWritten: xử lý trạng thái và dữ liệu của đối tượng.
 // Thu hồi permit, dừng watchdog và đóng socket của adapter.
 close(){ // Phương thức close: xử lý trạng thái và dữ liệu của đối tượng.
  if(this.closed)return; // Chỉ xử lý nhánh này khi cờ đã đóng.
  try{this.invalidate('adapter closed');} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  finally{ // Hoàn tất các tham số của bước xử lý hiện tại.
   this.closed=true;clearInterval(this.watchdog);clearTimeout(this.retry);this.connected=false; // Cập nhật cờ đã đóng bằng đúng.
   try{this.publishGuard();}finally{this.socket?.destroy();} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc khai báo lớp VscodeSession.
module.exports={VscodeSession,nativeHelper}; // Cập nhật exports bằng đối tượng dữ liệu.
