const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert; Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path.
const {EventEmitter}=require('node:events'); // Nạp node:events để sử dụng EventEmitter.
const {VscodeSession}=require('../scripts/vscode-session.cjs'); // Nạp ../scripts/vscode-session.cjs để sử dụng VscodeSession.
const {attachDs18b20Bridge}=require('../scripts/ds18b20-boost.cjs'); // Nạp ../scripts/ds18b20-boost.cjs để sử dụng attachDs18b20Bridge.
const cfg=require('../config.json'); // Nạp ../config.json để sử dụng cfg.
const directory=()=>fs.mkdtempSync(path.resolve(__dirname,'../.tools/adapter-test-')); // Khai báo thư mục để lưu hàm xử lý.
const frame=(seq,extra={})=>({schema:1,device_id:cfg.deviceId,boot_id:'boot-a',seq,uptime_ms:seq*1000,source:'WOKWI',firmware_revision:'ds-loop-v1',control_source:'SENSOR',temperature_source:'DS18B20_WOKWI',sensor_drive:'MODEL',pwm_raw:128,pwm:50.2,chip_temperature:45.5,chip_temperature_source:'THERMAL_MODEL',heat_watts:50,ambient_temperature:25,sensor_ok:true,ds18b20_ok:true,temperature:45,filtered:45,ds18b20_temperature:45,state:'AUTO',mode:'AUTO',...extra}); // Khai báo frame để lưu hàm xử lý.
function serial(session,d){session.acceptLine(`[DATA] sensor=${d.temperature.toFixed(2)}C sensor_ok=true chip_model=${d.chip_temperature.toFixed(2)}C pwm_raw=128 pwm=50.2% state=AUTO boost_ms=0 seq=${d.seq} uptime_ms=${d.uptime_ms} boot=${d.boot_id} heat_w=50.0`);} // Hàm serial: xử lý serial trong mô-đun hiện tại.
const flush=()=>new Promise(r=>setImmediate(r)); // Khai báo flush để lưu hàm xử lý.
test('fresh Serial must match MQTT boot/seq/uptime; stale identity is refused',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 let now=10000;const s=new VscodeSession({directory:directory(),now:()=>now}); // Khai báo thời điểm hiện tại để lưu 10000.
 try{s.connected=true;s.acceptLine('[BOOT] id=boot-a reset_reason=1');serial(s,frame(2));assert.equal(s.checkSession(frame(2)),true);assert.equal(s.checkSession(frame(2,{boot_id:'other'})),false);assert.equal(s.checkSession(frame(3)),false);now+=2001;assert.equal(s.checkSession(frame(2)),false);s.acceptLine('[BOOT] id=boot-b reset_reason=1');assert.equal(s.latest,null);}finally{s.close();} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
}); // Kết thúc bài kiểm thử.
test('MANUAL revokes pending native permit; fresh MODEL cannot revive old generation',async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const c=new EventEmitter();c.connected=true;c.subscribeAsync=async()=>[{qos:1}]; // Khai báo c để lưu kết quả EventEmitter.
 let release,started;const firstStarted=new Promise(r=>started=r),calls=[]; // Khai báo hàm trả khóa sở hữu cho bước xử lý sau; Khai báo mốc bắt đầu cho bước xử lý sau.
 const s=new VscodeSession({directory:directory(),helper:async args=>{ // Khai báo s để lưu kết quả VscodeSession.
  calls.push(args[5]);if(calls.length===1){started();await new Promise(r=>release=r);return {ok:false,error:'cancelled',write_applied:false};} // Lưu mục mới vào calls.
  return {ok:true,before:45,after:Number(args[2]),applied_at_ms:Date.now()}; // Trả về đối tượng dữ liệu cho nơi gọi.
 }});s.connected=true;s.acceptLine('[BOOT] id=boot-a reset_reason=1'); // Cập nhật cờ đã kết nối bằng đúng.
 const events=[];const b=await attachDs18b20Bridge(s,c,{...cfg,checkSession:(x,d)=>x.checkSession(d),write:(x,t,g)=>x.write(t,g),onEvent:e=>{s.bridgeEvent(e);events.push(e);}}); // Khai báo events để lưu danh sách 0 mục.
 const send=d=>{serial(s,d);c.emit('message',cfg.topicRoot+'/telemetry',Buffer.from(JSON.stringify(d)),{});}; // Khai báo send để lưu hàm xử lý.
 const cmd=(id,source)=>c.emit('message',cfg.topicRoot+'/cmd/simulation',Buffer.from(JSON.stringify({id,device_id:cfg.deviceId,boot_id:'boot-a',control_source:source})),{}); // Khai báo cmd để lưu hàm xử lý.
 try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  send(frame(1));send(frame(2));await firstStarted; // Gửi dữ liệu qua kênh đã chọn.
  const old=JSON.parse(fs.readFileSync(s.guardPath));assert.equal(old.allowed,true); // Khai báo old để lưu kết quả JSON.parse.
  cmd('manual','MANUAL');assert.equal(JSON.parse(fs.readFileSync(s.guardPath)).allowed,false); // Gọi cmd để tiếp tục bước xử lý.
  send(frame(3,{sensor_drive:'MANUAL',last_command_id:'manual'}));cmd('model','MODEL'); // Gửi dữ liệu qua kênh đã chọn.
  send(frame(4,{last_command_id:'model'}));send(frame(5,{last_command_id:'model'}));await flush(); // Gửi dữ liệu qua kênh đã chọn.
  const cancelled=JSON.parse(fs.readFileSync(s.guardPath));assert.equal(cancelled.permit_id,old.permit_id);assert.equal(cancelled.allowed,false); // Khai báo cancelled để lưu kết quả JSON.parse.
  release();await flush();await flush();assert.equal(b.state.fault,false);assert.equal(calls.length,1); // Gọi release để tiếp tục bước xử lý.
  send(frame(6,{last_command_id:'model'}));await flush();await flush();assert.equal(calls.length,2);assert.notEqual(calls[1],old.permit_id); // Gửi dữ liệu qua kênh đã chọn.
 }finally{b.dispose();s.close();} // Gọi b.dispose để tiếp tục bước xử lý.
}); // Kết thúc bài kiểm thử.

const localOptions={profile:'local',buildId:'cooling-local-20261201T181156004Z'}; // Khai báo localOptions để lưu đối tượng dữ liệu.
function ready(s){s.connected=true;s.acceptLine('[BOOT] id=boot-a reset_reason=1');serial(s,frame(2));} // Hàm ready: xử lý tín hiệu đã sẵn sàng trong mô-đun hiện tại.
function guardJson(s){return JSON.parse(fs.readFileSync(s.guardPath));} // Hàm guardJson: xử lý guardJson trong mô-đun hiện tại.
function renameFault(t,s,when,code='EPERM'){ // Hàm renameFault: xử lý renameFault trong mô-đun hiện tại.
 const original=fs.renameSync;let attempts=0; // Khai báo original để lưu renameSync.
 const mock=t.mock.method(fs,'renameSync',(from,to)=>{ // Khai báo mock để lưu kết quả t.mock.method.
  if(to===s.guardPath){attempts++;if(when(JSON.parse(fs.readFileSync(from)),attempts))throw Object.assign(Error('injected '+code),{code});} // Chỉ xử lý nhánh này khi to bằng guardPath.
  return original(from,to); // Trả về kết quả original cho nơi gọi.
 }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 return {restore:()=>mock.mock.restore(),attempts:()=>attempts}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm renameFault.
test('Local retries transient rename EPERM before granting a native write; snapshot identity stays fixed',{skip:process.platform!=='win32'},async t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 let calls=0;const s=new VscodeSession({...localOptions,directory:directory(),helper:async args=>{ // Khai báo calls để lưu 0.
  calls++;const g=guardJson(s);assert.equal(g.allowed,true);assert.equal(g.permit_id,args[5]);assert.equal(g.boot,'boot-a');assert.equal(g.seq,2);assert.equal(g.received_at_ms,received); // Tăng calls sau lượt xử lý.
  return {ok:true,before:45,after:45.5}; // Trả về đối tượng dữ liệu cho nơi gọi.
 }});ready(s);const received=s.latest.received_at_ms; // Gọi ready để tiếp tục bước xử lý.
 const f=renameFault(t,s,(g,n)=>g.allowed&&n<=3); // Khai báo f để lưu kết quả renameFault.
 try{assert.ok(await s.write(45.5,async()=>s.checkSession(frame(2))));assert.equal(calls,1);assert.equal(f.attempts(),5);assert.equal(s.active,null);assert.equal(guardJson(s).allowed,false);assert.equal(fs.existsSync(s.guardPath+'.new'),false);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
 finally{f.restore();s.close();} // Gọi f.restore để tiếp tục bước xử lý.
}); // Kết thúc bài kiểm thử.
test('Local persistent rename EPERM is bounded, grants nothing and does not strand active permit',{skip:process.platform!=='win32'},async t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 let calls=0;const s=new VscodeSession({...localOptions,directory:directory(),helper:async()=>{calls++;return {ok:true};}});ready(s); // Khai báo calls để lưu 0.
 const f=renameFault(t,s,()=>true); // Khai báo f để lưu kết quả renameFault.
 try{await assert.rejects(s.write(45.5,async()=>true),{code:'EPERM'});assert.equal(f.attempts(),8);assert.equal(calls,0);assert.equal(s.active,null);assert.equal(guardJson(s).allowed,false);assert.equal(JSON.parse(fs.readFileSync(s.guardPath+'.new')).allowed,false);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
 finally{f.restore();s.close();} // Gọi f.restore để tiếp tục bước xử lý.
}); // Kết thúc bài kiểm thử.
test('Retry cannot refresh stale Serial or revive its permit',{skip:process.platform!=='win32'},async t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 let now=10000,calls=0;const s=new VscodeSession({...localOptions,directory:directory(),now:()=>now,helper:async()=>{calls++;return {ok:true};}});ready(s); // Khai báo thời điểm hiện tại để lưu 10000; Khai báo calls để lưu 0.
 const f=renameFault(t,s,(g,n)=>{if(g.allowed&&n===1){now+=2001;return true;}return false;}); // Khai báo f để lưu kết quả renameFault.
 try{assert.equal(await s.write(45.5,async()=>s.checkSession(frame(2))),null);assert.equal(calls,0);assert.equal(guardJson(s).received_at_ms,10000);assert.equal(guardJson(s).allowed,false);assert.equal(s.active,null);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
 finally{f.restore();s.close();} // Gọi f.restore để tiếp tục bước xử lý.
}); // Kết thúc bài kiểm thử.
test('Guard publication failure aborts an in-flight Local helper before retrying any rename',async t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 let started,signalSeen,completedWrites=0;const began=new Promise(r=>started=r); // Khai báo mốc bắt đầu cho bước xử lý sau; Khai báo signalSeen cho bước xử lý sau; Khai báo completedWrites để lưu 0.
 const s=new VscodeSession({...localOptions,directory:directory(),helper:async(args,{signal})=>{ // Khai báo s để lưu kết quả VscodeSession.
  signalSeen=signal;started();await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('helper aborted')),{once:true}));completedWrites++;return {ok:true}; // Cập nhật signalSeen bằng tín hiệu hủy.
 }});ready(s); // Gọi ready để tiếp tục bước xử lý.
 const pending=assert.rejects(s.write(45.5,async()=>true),/helper aborted/);await began; // Khai báo các yêu cầu đang chờ để lưu kết quả assert.rejects.
 const f=renameFault(t,s,(g,n)=>!g.allowed&&n===1); // Khai báo f để lưu kết quả renameFault.
 try{assert.throws(()=>s.invalidate('MANUAL requested'),{code:'EPERM'});assert.equal(signalSeen.aborted,true);assert.equal(f.attempts(),1);await pending;assert.equal(completedWrites,0);assert.equal(s.active,null);assert.equal(guardJson(s).allowed,false);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
 finally{f.restore();s.close();} // Gọi f.restore để tiếp tục bước xử lý.
}); // Kết thúc bài kiểm thử.
for(const [profile,code]of [['local','EACCES'],['hivemq','EPERM']])test(profile+' does not retry '+code+' outside the Local rename policy',async t=>{ // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
 let calls=0;const s=new VscodeSession({...(profile==='local'?localOptions:{}),directory:directory(),helper:async()=>{calls++;return {ok:true};}});ready(s); // Khai báo calls để lưu 0.
 const f=renameFault(t,s,g=>g.allowed,code); // Khai báo f để lưu kết quả renameFault.
 try{await assert.rejects(s.write(45.5,async()=>true),{code});assert.equal(f.attempts(),2);assert.equal(calls,0);assert.equal(s.active,null);assert.equal(guardJson(s).allowed,false);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
 finally{f.restore();s.close();} // Gọi f.restore để tiếp tục bước xử lý.
}); // Kết thúc bài kiểm thử.
test('Initial guard EPERM leaves no watchdog running',{skip:process.platform!=='win32'},t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const dir=directory(),originalRename=fs.renameSync,originalInterval=global.setInterval,handles=[];let attempts=0; // Khai báo thư mục để lưu kết quả directory; Khai báo originalRename để lưu renameSync; Khai báo originalInterval để lưu setInterval; Khai báo handles để lưu danh sách 0 mục.
 t.mock.method(fs,'renameSync',(from,to)=>{if(to===path.join(dir,'bridge-write-guard.json')){attempts++;throw Object.assign(Error('injected EPERM'),{code:'EPERM'});}return originalRename(from,to);}); // Gọi t.mock.method để tiếp tục bước xử lý.
 t.mock.method(global,'setInterval',(...args)=>{const h=originalInterval(...args);handles.push(h);return h;}); // Gọi t.mock.method để tiếp tục bước xử lý.
 try{assert.throws(()=>new VscodeSession({...localOptions,directory:dir}),{code:'EPERM'});assert.equal(attempts,4);assert.equal(handles.length,0);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
 finally{handles.forEach(clearInterval);} // Gọi handles.forEach để tiếp tục bước xử lý.
}); // Kết thúc bài kiểm thử.
test('Close still clears timers and destroys transport when guard rename remains denied',{skip:process.platform!=='win32'},t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const s=new VscodeSession({...localOptions,directory:directory()});ready(s);let destroyed=0;s.socket={destroy:()=>destroyed++};s.retry=setTimeout(()=>assert.fail('retry timer leaked'),1000); // Khai báo s để lưu kết quả VscodeSession.
 const f=renameFault(t,s,()=>true); // Khai báo f để lưu kết quả renameFault.
 try{assert.throws(()=>s.close(),{code:'EPERM'});assert.equal(s.closed,true);assert.equal(s.connected,false);assert.equal(s.watchdog._destroyed,true);assert.equal(s.retry._destroyed,true);assert.equal(destroyed,1);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
 finally{f.restore();s.close();} // Gọi f.restore để tiếp tục bước xử lý.
}); // Kết thúc bài kiểm thử.
