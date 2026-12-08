const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),{randomUUID}=require('node:crypto');
const {EventEmitter}=require('node:events'),{execFile}=require('node:child_process');
const {TelnetReceiver,parseData,verifyBuild}=require('./read-vscode-serial.cjs');
const root=path.resolve(__dirname,'..');
// Gọi helper C# đã ghim, nhận kết quả JSON, không tự sửa UI.
function nativeHelper(args,{signal}={}){return new Promise((resolve,reject)=>{
 execFile(path.join(root,'.tools/vscode-sensor-helper.exe'),args,{windowsHide:true,timeout:12000,maxBuffer:32768,...(signal?{signal}:{})},(error,stdout)=>{
  try{resolve(JSON.parse(stdout));}catch{reject(error||Error('Invalid native helper response'));}
 });
});}
// Adapter nối dữ liệu Serial với thao tác ds1 native.
class VscodeSession extends EventEmitter {
 constructor({directory,onEvent=()=>{},helper=nativeHelper,now=Date.now,profile='hivemq',buildId}={}){
  super();this.now=now;this.onEvent=onEvent;this.helper=helper;
  if(!['hivemq','local'].includes(profile)||(profile==='hivemq'&&buildId!==undefined))throw Error('Invalid adapter build selection');
  this.buildSelection=profile==='local'?{profile,buildId}:{profile};this.localGuard=profile==='local';this.helperAbort=null;
  // Chọn đúng thư mục firmware theo profile/build đã xác minh.
  this.workspace=profile==='local'?require('./mqtt-profile.cjs').resolveLocalFirmwarePaths(buildId).firmwareWorkspace:path.join(root,'firmware');
  this.directory=directory;fs.mkdirSync(directory,{recursive:true});this.guardPath=path.join(directory,'bridge-write-guard.json');
  this.connected=false;this.closed=false;this.boot=null;this.latest=null;this.active=null;this.sockets=[];this.epoch=0;
  this.publishGuard();
  this.watchdog=setInterval(()=>{if(this.active&&(!this.connected||!this.latest||this.now()-this.latest.received_at_ms>=2000))this.invalidate('Serial stale/disconnected');},100);
 }
 note(type,extra={}){this.onEvent({at:new Date(this.now()).toISOString(),type,...extra});}
 // Ghi Boot, seq, độ mới và permit để helper kiểm trước/sau ghi.
 publishGuard(){
  const temp=this.guardPath+'.new',a=this.active;
  const text=JSON.stringify({connected:this.connected&&!this.closed,boot:this.boot,seq:this.latest?.seq||0,received_at_ms:this.latest?.received_at_ms||0,permit_id:a?.id||'',allowed:!!a&&!a.revoked,bridge_epoch:this.epoch});
  // Retry Local Windows rename EPERM only with no native write in flight.
  // Keep the original timestamp/permit; never fall back to an in-place write.
  for(let attempt=0;;attempt++){
   let renaming=false;
   try{fs.writeFileSync(temp,text);renaming=true;fs.renameSync(temp,this.guardPath);return;}
   catch(error){
    // Có native write đang chạy thì hủy permit và helper khi công bố guard lỗi.
    if(this.localGuard&&this.helperAbort){
     if(a&&!a.revoked){a.revoked=true;this.epoch++;}
     this.helperAbort.abort();throw error;
    }
    if(!this.localGuard||process.platform!=='win32'||!renaming||error.code!=='EPERM'||attempt>=3)throw error;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,5*(2**attempt));
   }
  }
 }
 // Thu hồi permit ngay khi phiên không còn an toàn.
 invalidate(reason){
  if(this.active&&!this.active.revoked){this.active.revoked=true;this.epoch++;this.publishGuard();this.note('permit_revoked',{permit_id:this.active.id,reason});}
 }
 bridgeEvent(e){if(e.type==='paused'||e.type==='readback_cancelled'||e.type==='error')this.invalidate('core: '+(e.reason||e.message||e.type));}
 // Đọc Boot/seq Serial; từ chối phiên lẫn hoặc thứ tự mẫu lùi.
 acceptLine(line){
  const b=line.match(/^\[BOOT\] id=([\w-]+)\s/);
  if(b){if(this.boot&&this.boot!==b[1]){this.invalidate('Serial boot changed');this.latest=null;}this.boot=b[1];this.note('serial_boot',{boot:this.boot});}
  const f=parseData(line);if(!f)return;
  if(!this.boot||f.boot!==this.boot||(this.latest&&(f.seq<=this.latest.seq||f.uptime_ms<=this.latest.uptime_ms))){this.invalidate('Serial identity mismatch');throw Error('Serial identity mismatch');}
  this.latest={...f,received_at_ms:this.now()};if(!f.sensor_ok)this.invalidate('Serial sensor fault');this.publishGuard();this.emit('frame',this.latest);
 }
 start(){this.verified=verifyBuild(this.buildSelection);this.connect();return this;}
 connect(){
  if(this.closed)return;const decoder=new TelnetReceiver();let pending='';
  // Chỉ nhận Serial RFC2217 tại 127.0.0.1:4000, không ghi UART.
  const socket=this.socket=net.createConnection({host:'127.0.0.1',port:4000});this.sockets.push(socket);
  socket.on('connect',()=>{this.connected=true;this.boot=null;this.latest=null;this.publishGuard();this.note('serial_connected');});
  socket.on('data',chunk=>{
   if(this.closed)return;this.emit('wire',chunk);pending+=decoder.decode(chunk).toString('utf8');
   try{if(pending.length>65536)throw Error('Serial line too long');while(pending.includes('\n')){const at=pending.indexOf('\n'),line=pending.slice(0,at).replace(/\r$/,'');pending=pending.slice(at+1);this.emit('line',line);this.acceptLine(line);}}
   catch(e){this.invalidate(e.message);this.note('serial_error',{message:e.message});socket.destroy();}
  });
  socket.on('error',e=>{if(!this.closed&&e.code!=='ECONNREFUSED')this.note('serial_error',{message:e.message});});
  socket.on('close',()=>{if(this.closed)return;this.connected=false;this.invalidate('Serial disconnected');this.boot=null;this.latest=null;this.publishGuard();this.retry=setTimeout(()=>this.connect(),500);});
 }
 // Yêu cầu cùng Boot, Serial mới dưới 2 giây, seq/uptime nằm trong giới hạn.
 checkSession(d){
  const s=this.latest;
  return !!s&&!this.closed&&this.connected&&s.sensor_ok&&this.now()-s.received_at_ms<2000&&s.boot===d.boot_id&&s.seq>=d.seq&&s.seq-d.seq<=3&&Math.abs(s.uptime_ms-d.uptime_ms)<=3500;
 }
 // Chỉ kiểm cửa sổ Wokwi và popup cảm biến, chưa ghi nhiệt độ.
 async inspect(){return this.helper(['inspect',this.workspace]);}
 // Mỗi lần chỉ cho một native write, nhiệt độ phải trong khoảng DS18B20.
 async write(target,guard){
  if(this.active)throw Error('Concurrent native writes refused');
  if(!Number.isFinite(target)||target<-55||target>125)throw Error('Model target outside DS range');
  if(!await guard())return null;
  // Cấp mã ghi riêng; permit đã thu hồi không được dùng lại.
  const permit={id:randomUUID(),boot:this.boot,revoked:false};this.active=permit;
  let checking=false;
  const refresh=async()=>{if(checking||permit.revoked||this.active!==permit)return;checking=true;try{if(!await guard())this.invalidate('core guard invalid');}catch(e){this.invalidate(e.message);}finally{checking=false;}};
  let timer;
  try{
   this.publishGuard();timer=setInterval(refresh,25);
   this.note('helper_start',{permit_id:permit.id,boot:permit.boot,target});
   await refresh();if(permit.revoked)return null;
   if(this.localGuard)this.helperAbort=new AbortController();
   // Helper kiểm workspace, Serial và permit trước khi đổi ds1.
   const ui=await this.helper(['set',this.workspace,String(target),this.guardPath,permit.boot,permit.id],this.helperAbort?{signal:this.helperAbort.signal}:undefined);
   // Preserve native failure-time metadata before a newer JS guard can cancel
   // the operation. Never log raw helper details, guard contents or extra keys.
   const d=ui.serial_guard_failure;
   if(ui.ok===false&&d&&typeof d==='object'&&!Array.isArray(d)&&d.schema===1){
    const diagnostic={schema:1};
    if(['serial','permit'].includes(d.stage))diagnostic.stage=d.stage;
    if(['before_set_value','await_set_value_ack','after_set_value_ack'].includes(d.check_site))diagnostic.check_site=d.check_site;
    for(const k of ['now_ms','received_at_ms','age_ms','seq'])if(Number.isSafeInteger(d[k]))diagnostic[k]=d[k];
    for(const k of ['connected','write_applied','permit_required','permit_present','permit_matches','allowed_present','allowed'])if(typeof d[k]==='boolean')diagnostic[k]=d[k];
    for(const k of ['observed_boot','expected_boot'])if(d[k]===null||typeof d[k]==='string'&&/^[\w-]{1,64}$/.test(d[k]))diagnostic[k]=d[k];
    const predicates=['disconnected','boot_mismatch','seq_below_one','timestamp_in_future','serial_age_exceeded','permit_missing','permit_mismatch','allowed_missing','permit_not_allowed'];
    if(Array.isArray(d.failed_predicates))diagnostic.failed_predicates=[...new Set(d.failed_predicates.filter(x=>predicates.includes(x)))].slice(0,predicates.length);
    this.note('helper_guard_failed',{permit_id:permit.id,boot:permit.boot,write_applied:ui.write_applied===true,serial_guard_failure:diagnostic});
   }
   // Kiểm lại quyền sau helper; quyền mất thì không nhận kết quả là thành công.
   const valid=await guard();
   if(permit.revoked||!valid){this.invalidate('core guard invalid after helper');this.note('helper_cancelled',{permit_id:permit.id,write_applied:ui.ok?true:ui.write_applied===true,error:ui.error});return null;}
   if(!ui.ok)throw Error(ui.error||'Native helper failed');
   this.note('helper_applied',{permit_id:permit.id,boot:permit.boot,target,before:ui.before,after:ui.after,applied_at_ms:ui.applied_at_ms});
   return {before:ui.before,after:ui.after,target};
  }finally{clearInterval(timer);this.helperAbort=null;if(this.active===permit){this.active=null;this.publishGuard();}this.emit('idle');}
 }
 // Đếm byte gửi để kiểm hợp đồng Serial chỉ nhận.
 get payloadBytesWritten(){return this.sockets.reduce((sum,s)=>sum+s.bytesWritten,0);}
 // Thu hồi permit, dừng watchdog và đóng socket của adapter.
 close(){
  if(this.closed)return;
  try{this.invalidate('adapter closed');}
  finally{
   this.closed=true;clearInterval(this.watchdog);clearTimeout(this.retry);this.connected=false;
   try{this.publishGuard();}finally{this.socket?.destroy();}
  }
 }
}
module.exports={VscodeSession,nativeHelper};
