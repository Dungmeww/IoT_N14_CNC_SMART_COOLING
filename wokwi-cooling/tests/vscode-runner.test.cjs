const test=require('node:test'),assert=require('node:assert/strict'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert.
const {bridgeSnapshot}=require('../scripts/open-vscode.cjs'); // Nạp ../scripts/open-vscode.cjs để sử dụng bridgeSnapshot.
const snapshot=extra=>bridgeSnapshot({state:{boot:'a',mode:'MODEL',reason:'model sensor control'},session:{boot:'a',connected:true,latest:{seq:7,received_at_ms:10000}},phase:'running',lastMqtt:{boot_id:'a',seq:7},now:10500,...extra}); // Khai báo snapshot để lưu hàm xử lý.
test('heartbeat identifies fresh matching Serial/MQTT/core boot',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const s=snapshot();assert.equal(s.boot,'a');assert.equal(s.reason,'model sensor control');assert.equal(s.serial_seq,7); // Khai báo s để lưu kết quả snapshot.
}); // Kết thúc bài kiểm thử.
test('heartbeat cannot label an old core/MQTT state as a new Serial boot',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const s=snapshot({session:{boot:'b',connected:true,latest:{seq:1,received_at_ms:10000}}});assert.equal(s.boot,null);assert.match(s.reason,/confirming/); // Khai báo s để lưu kết quả snapshot.
 const mqtt=snapshot({lastMqtt:{boot_id:'old',seq:7}});assert.equal(mqtt.boot,null); // Khai báo mqtt để lưu kết quả snapshot.
}); // Kết thúc bài kiểm thử.
test('stale or disconnected Serial clears live boot even if core cached MODEL',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 assert.equal(snapshot({now:12001}).boot,null); // Xác nhận phiên khởi động bằng null.
 assert.equal(snapshot({session:{boot:'a',connected:false,latest:{seq:7,received_at_ms:10000}}}).boot,null); // Xác nhận phiên khởi động bằng null.
}); // Kết thúc bài kiểm thử.

// Exercise the existing entry point without sockets, credentials or a simulator.
// Only state/result/ownership files in this test's temporary directory are real.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{EventEmitter}=require('node:events'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:vm để sử dụng vm; Nạp node:events để sử dụng EventEmitter.
const flush=()=>new Promise(resolve=>setImmediate(resolve)); // Khai báo flush để lưu hàm xử lý.
function runnerCase(t,{profile='local',platform='win32',live=true,inspectPending=false}={}){ // Hàm runnerCase: xử lý runnerCase trong mô-đun hiện tại.
 const parent=path.resolve(__dirname,'../.tools'),dir=fs.mkdtempSync(path.join(parent,'state-test-')); // Khai báo parent để lưu kết quả path.resolve; Khai báo thư mục để lưu kết quả fs.mkdtempSync.
 const runtime=path.join(dir,'runtime'),logs=path.join(dir,'logs'),lock=path.join(dir,'owned.lock'); // Khai báo runtime để lưu kết quả path.join; Khai báo logs để lưu kết quả path.join; Khai báo lock để lưu kết quả path.join.
 fs.mkdirSync(runtime);fs.mkdirSync(logs); // Tạo thư mục đầu ra cần dùng.
 const events=[],errors=[],messages=[],intervals=[],timeouts=[],waits=[],attempts=[],writes=[],cleanupAttempts=[]; // Khai báo events để lưu danh sách 0 mục; Khai báo errors để lưu danh sách 0 mục; Khai báo messages để lưu danh sách 0 mục; Khai báo intervals để lưu danh sách 0 mục; Khai báo timeouts để lưu danh sách 0 mục; Khai báo waits để lưu…
 let fault=null,resultFault=false,cleanupFault=false,session,bridge,done=false,rejectInspect; // Khai báo fault để lưu null; Khai báo resultFault để lưu sai; Khai báo cleanupFault để lưu sai; Khai báo phiên cảm biến cho bước xử lý sau; Khai báo bridge cho bước xử lý sau; Khai báo done để lưu sai; Khai báo rejectInspect cho…
 const proc=Object.assign(new EventEmitter(),{argv:['node','runner',...(profile==='local'?['--profile','local','--build-id','unit-build']:[])],platform,pid:123,connected:true, // Khai báo proc để lưu kết quả Object.assign.
  send:m=>messages.push(m),disconnect:()=>{events.push('disconnect');proc.connected=false;}}); // Đặt trường send của đối tượng dữ liệu hoặc cấu hình.
 const client=Object.assign(new EventEmitter(),{connected:true,subscribeAsync:async()=>[],end:(force,cb)=>{events.push('client.end');client.connected=false;cb();}}); // Khai báo MQTT client để lưu kết quả Object.assign.
 const stateFile=path.join(runtime,'bridge-state.json'); // Khai báo stateFile để lưu kết quả path.join.
 const io=Object.create(fs); // Khai báo io để lưu kết quả Object.create.
 const fail=kind=>{if(fault?.kind===kind&&fault.remaining>0){fault.remaining--;throw Object.assign(Error('injected '+fault.code+' '+kind),{code:fault.code});}}; // Khai báo fail để lưu hàm xử lý.
 io.writeFileSync=(file,data,...args)=>{writes.push(file);if(file===stateFile+'.new')fail('write');if(resultFault&&path.basename(file)==='result.json')throw Error('injected result write failure');return fs.writeFileSync(file,data,...args);}; // Cập nhật writeFileSync bằng hàm xử lý.
 io.appendFileSync=(file,data,...args)=>{if(path.basename(file)==='cleanup.jsonl'){cleanupAttempts.push(JSON.parse(data));if(cleanupFault)throw Error('injected cleanup log failure');}return fs.appendFileSync(file,data,...args);}; // Cập nhật appendFileSync bằng hàm xử lý.
 io.renameSync=(from,to)=>{if(to===stateFile){attempts.push(fs.readFileSync(from,'utf8'));fail('rename');}return fs.renameSync(from,to);}; // Cập nhật renameSync bằng hàm xử lý.
 class Session extends EventEmitter { // Khai báo lớp Session để quản lý trạng thái và các thao tác liên quan.
  constructor(options){super();session=this;this.options=options;this.workspace=path.join(dir,'firmware');this.boot='unit-boot';this.connected=true;this.active=null;this.payloadBytesWritten=0; // Phương thức constructor: khởi tạo trạng thái, mã thiết bị và đồng hồ của đối tượng.
   this.latest=live?{sensor_ok:true,seq:7,received_at_ms:Date.now()}:null;} // Cập nhật mẫu mới nhất bằng giá trị tùy điều kiện.
  start(){this.options.onEvent({type:'serial_boot',boot:this.boot});} // Phương thức start: xử lý trạng thái và dữ liệu của đối tượng.
  // Prepared response only; no native helper or UI action is called.
  inspect(){return inspectPending?new Promise((resolve,reject)=>{rejectInspect=reject;}):Promise.resolve({ok:true,before:45});} // Phương thức inspect: đọc trạng thái phiên mà không phát lệnh điều khiển.
  checkSession(){return true;} // Phương thức checkSession: xử lý trạng thái và dữ liệu của đối tượng.
  close(){events.push('session.close');this.connected=false;rejectInspect?.(Error('inspect cancelled by close'));} // Phương thức close: xử lý trạng thái và dữ liệu của đối tượng.
 } // Kết thúc khai báo lớp Session.
 const modules={ // Khai báo modules để lưu đối tượng dữ liệu.
  'node:fs':io,'node:path':path,mqtt:{connect:(url,options)=>{client.options=options;client.passwordReference=options.password;return client;}}, // Đặt trường node:fs của đối tượng dữ liệu hoặc cấu hình.
  './vscode-session.cjs':{VscodeSession:Session},'./ds18b20-boost.cjs':{attachDs18b20Bridge:async()=>{bridge={state:{mode:'MODEL',boot:'unit-boot',fault:false,busy:false},dispose:()=>events.push('bridge.dispose')};return bridge;}}, // Đặt trường ./vscode-session.cjs của đối tượng dữ liệu hoặc cấu hình.
  './read-vscode-serial.cjs':{verifyBuild:()=>({unit_test_only:true})},'./mqtt-ready.cjs':{waitForMqtt:async()=>{}}, // Đặt trường ./read-vscode-serial.cjs của đối tượng dữ liệu hoặc cấu hình.
  './ownership.cjs':{acquire:()=>{fs.writeFileSync(lock,'test-owned');return()=>{events.push('release');fs.unlinkSync(lock);};},checkOtherSimulator:async()=>{}}, // Đặt trường ./ownership.cjs của đối tượng dữ liệu hoặc cấu hình.
  '../config.json':require('../config.json'), // Đặt trường ../config.json của đối tượng dữ liệu hoặc cấu hình.
  './mqtt-profile.cjs':{profileNameFromArgs:()=>profile,loadMqttProfile:()=>({name:profile,broker:{windowsHost:'127.0.0.1',port:1883},topicRoot:'unit/topic',deviceId:'unit-device',paths:{logsDir:logs,runtimeDir:runtime}})}, // Đặt trường ./mqtt-profile.cjs của đối tượng dữ liệu hoặc cấu hình.
  './mqtt-credentials.cjs':{withMqttCredential:async(name,role,cb)=>{if(profile!=='local')return cb(null);const password=Buffer.from('unit-test-only');try{return await cb({username:'unit-server',password});}finally{password.fill(0);}}} // Đặt trường ./mqtt-credentials.cjs của đối tượng dữ liệu hoặc cấu hình.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 const module={exports:{}},context={module,require:name=>{assert.ok(Object.hasOwn(modules,name),'Unexpected dependency: '+name);return modules[name];},__dirname:path.join(dir,'scripts'),process:proc,Buffer,console:{log:()=>{},error:m=>errors.push(m)}, // Khai báo mô-đun để lưu đối tượng dữ liệu; Khai báo context để lưu đối tượng dữ liệu.
  setInterval:(fn,ms)=>{const h={fn,ms,cleared:false};intervals.push(h);return h;},clearInterval:h=>{if(h)h.cleared=true;},setTimeout:(fn,ms)=>{const h={fn,ms};timeouts.push(h);return h;}, // Đặt trường setInterval của đối tượng dữ liệu hoặc cấu hình.
  Atomics:{wait:(a,i,v,ms)=>waits.push(ms)}}; // Đặt trường Atomics của đối tượng dữ liệu hoặc cấu hình.
 const source=fs.readFileSync(path.resolve(__dirname,'../scripts/open-vscode.cjs'),'utf8'); // Khai báo mã nguồn hoặc nguồn dữ liệu để lưu kết quả fs.readFileSync.
 vm.runInNewContext(source+'\nmodule.exports.testMain=main;',context); // Gọi vm.runInNewContext để tiếp tục bước xử lý.
 const h={proc,client,events,errors,messages,intervals,timeouts,waits,attempts,writes,lock,stateFile,cleanupAttempts, // Khai báo h để lưu đối tượng dữ liệu.
  setFault:(kind,code,remaining=Infinity)=>{fault={kind,code,remaining};},failResult:()=>{resultFault=true;}, // Đặt trường setFault của đối tượng dữ liệu hoặc cấu hình.
  failCleanupLog:()=>{cleanupFault=true;}, // Đặt trường failCleanupLog của đối tượng dữ liệu hoặc cấu hình.
  cleanup:()=>{const file=fs.readdirSync(logs,{recursive:true}).find(f=>path.basename(f)==='cleanup.jsonl');return file?fs.readFileSync(path.join(logs,file),'utf8').trim().split('\n').map(JSON.parse):[];}, // Đặt trường cleanup của đối tượng dữ liệu hoặc cấu hình.
  start:async()=>{h.main=module.exports.testMain().finally(()=>{done=true;});await flush();assert.equal(timeouts[0]?.ms,3000);timeouts.shift().fn();await flush();await flush();}, // Đặt trường start của đối tượng dữ liệu hoặc cấu hình.
  tick:async()=>{assert.equal(intervals.length,1);intervals[0].fn();await flush();await flush();}, // Đặt trường tick của đối tượng dữ liệu hoặc cấu hình.
  settle:async()=>{for(let n=0;n<10&&!done;n++){timeouts.shift()?.fn();await flush();}await h.main;}, // Đặt trường settle của đối tượng dữ liệu hoặc cấu hình.
  shutdown:async()=>{proc.emit('message','shutdown');await flush();await h.settle();}, // Đặt trường shutdown của đối tượng dữ liệu hoặc cấu hình.
  result:()=>{const result=fs.readdirSync(logs,{recursive:true}).find(f=>path.basename(f)==='result.json');return result?JSON.parse(fs.readFileSync(path.join(logs,result))):null;}, // Đặt trường kết quả xử lý của đối tượng dữ liệu hoặc cấu hình.
  closed:()=>{assert.equal(client.connected,false);assert.equal(proc.connected,false);assert.equal(fs.existsSync(lock),false);assert.ok(intervals.every(x=>x.cleared));if(client.passwordReference)assert.ok(client.passwordReference.every(v=>v===0));assert.equal(client.options.password,undefined);} // Đặt trường cờ đã đóng của đối tượng dữ liệu hoặc cấu hình.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 t.after(async()=>{if(!done){try{await h.shutdown();}catch{}}assert.equal(path.dirname(dir),parent);assert.ok(path.basename(dir).startsWith('state-test-'));fs.rmSync(dir,{recursive:true,force:true});}); // Gọi t.after để tiếp tục bước xử lý.
 return h; // Trả về h cho nơi gọi.
} // Kết thúc hàm runnerCase.

test('Local transient heartbeat rename EPERM retries the same atomic snapshot, then closes normally',async t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=runnerCase(t);await h.start();h.attempts.length=0;h.setFault('rename','EPERM',3);await h.tick(); // Khai báo h để lưu kết quả runnerCase.
 assert.equal(h.attempts.length,4);assert.equal(new Set(h.attempts).size,1);assert.deepEqual(h.waits,[5,10,20]);assert.equal(h.proc.exitCode,undefined);assert.equal(h.events.length,0); // Xác nhận độ dài dữ liệu bằng 4.
 assert.ok(h.writes.every(file=>file!==h.stateFile));await h.shutdown();h.closed();assert.equal(h.proc.exitCode,undefined);assert.ok(h.result().finished); // Yêu cầu kết quả h.writes.every.
}); // Kết thúc bài kiểm thử.
test('Persistent heartbeat EPERM stops bridge, Serial and MQTT; final publication failure still releases ownership',async t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=runnerCase(t);await h.start();h.attempts.length=0;h.setFault('rename','EPERM');await h.tick();await h.settle(); // Khai báo h để lưu kết quả runnerCase.
 h.closed();assert.equal(h.proc.exitCode,1);assert.equal(h.attempts.length,8);assert.deepEqual(h.waits,[5,10,20,5,10,20]); // Gọi h.closed để tiếp tục bước xử lý.
 assert.deepEqual(h.events,['bridge.dispose','session.close','client.end','release','disconnect']);assert.equal(h.result().stop_reason,'state publication error');assert.match(h.result().error,/EPERM/); // Đối chiếu toàn bộ cấu trúc events với danh sách 5 mục.
}); // Kết thúc bài kiểm thử.
test('Initial state publication EPERM creates no heartbeat and still closes resources with exit1',async t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=runnerCase(t);h.setFault('rename','EPERM');await h.start();await h.settle();h.closed();assert.equal(h.proc.exitCode,1);assert.equal(h.intervals.length,0);assert.equal(h.attempts.length,8);assert.equal(h.result().stop_reason,'error'); // Khai báo h để lưu kết quả runnerCase.
}); // Kết thúc bài kiểm thử.
for(const [options,kind,code]of [[{},'rename','EACCES'],[{},'write','EPERM'],[{profile:'hivemq'},'rename','EPERM'],[{platform:'linux'},'rename','EPERM']])test(JSON.stringify(options)+' '+kind+' '+code+' is not retried and failure exits safely',async t=>{ // Duyệt từng mục trong danh sách 4 mục để xử lý độc lập.
 const h=runnerCase(t,options);await h.start();h.attempts.length=0;h.setFault(kind,code);await h.tick();await h.settle();h.closed();assert.equal(h.proc.exitCode,1);assert.equal(h.waits.length,0);assert.equal(h.attempts.length,kind==='write'?0:2); // Khai báo h để lưu kết quả runnerCase.
}); // Kết thúc bài kiểm thử.
test('Final state publication error during requested shutdown does not lose result, credential wipe or lock release',async t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=runnerCase(t);await h.start();h.setFault('rename','EPERM');await h.shutdown();h.closed();assert.equal(h.proc.exitCode,1);assert.equal(h.result().stop_reason,'parent shutdown');assert.match(h.result().error,/EPERM/); // Khai báo h để lưu kết quả runnerCase.
 const stages=h.cleanup().map(x=>x.stage);assert.ok(stages.includes('state.publish.error'));assert.ok(!stages.includes('state.publish.done'));assert.ok(stages.includes('result.write.done'));assert.equal(stages.at(-1),'stop.done'); // Khai báo stages để lưu kết quả .map.
}); // Kết thúc bài kiểm thử.
test('A result-file error after failed final publication is handled without retaining lock or IPC',async t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=runnerCase(t);await h.start();h.setFault('rename','EPERM');h.failResult();await h.shutdown();h.closed();assert.equal(h.proc.exitCode,1);assert.ok(h.errors.some(x=>/result write failure/.test(x))); // Khai báo h để lưu kết quả runnerCase.
 const stages=h.cleanup().map(x=>x.stage);assert.ok(stages.includes('result.write.begin'));assert.ok(!stages.includes('result.write.done'));assert.ok(stages.includes('ownership.release.done'));assert.ok(stages.includes('ipc.disconnect.done'));assert.equal(stages.at(-1),'stop.error'); // Khai báo stages để lưu kết quả .map.
}); // Kết thúc bài kiểm thử.
test('Normal HiveMQ publication and requested shutdown remain successful without Local retries',async t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=runnerCase(t,{profile:'hivemq'});await h.start();await h.tick();await h.shutdown();h.closed();assert.equal(h.proc.exitCode,undefined);assert.equal(h.waits.length,0); // Khai báo h để lưu kết quả runnerCase.
}); // Kết thúc bài kiểm thử.
test('Requested shutdown may cancel pending inspect without turning normal cancellation into exit1',async t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=runnerCase(t,{inspectPending:true});await h.start();await h.shutdown();h.closed();assert.equal(h.proc.exitCode,0);assert.equal(h.result().stop_reason,'parent shutdown'); // Khai báo h để lưu kết quả runnerCase.
}); // Kết thúc bài kiểm thử.
test('Inspect cancellation after fatal heartbeat cannot overwrite EPERM or turn exit1 into exit0',async t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=runnerCase(t,{inspectPending:true});await h.start();h.setFault('rename','EPERM');await h.tick();await h.settle();h.closed();assert.equal(h.proc.exitCode,1);assert.match(h.result().error,/EPERM/);assert.equal(h.result().stop_reason,'state publication error'); // Khai báo h để lưu kết quả runnerCase.
}); // Kết thúc bài kiểm thử.

test('Local SIGINT cleanup logs ordered fixed metadata without credentials',async t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=runnerCase(t);await h.start();h.proc.emit('SIGINT');await flush();await h.settle();h.closed(); // Khai báo h để lưu kết quả runnerCase.
 const marks=h.cleanup();assert.deepEqual(marks.map(x=>x.stage),[ // Khai báo marks để lưu kết quả h.cleanup.
  'stop.enter','heartbeat.cleared','bridge.dispose.begin','bridge.dispose.done','session.drain.begin','session.drain.done', // Cung cấp chuỗi "stop.enter" cho cấu hình hoặc phép kiểm.
  'session.close.begin','session.close.done','mqtt.end.begin','mqtt.end.done','mqtt.end.finally', // Cung cấp chuỗi "session.close.begin" cho cấu hình hoặc phép kiểm.
  'credentials.clear.begin','credentials.clear.done','state.publish.begin','state.publish.done','result.write.begin','result.write.done', // Cung cấp chuỗi "credentials.clear.begin" cho cấu hình hoặc phép kiểm.
  'ownership.release.begin','ownership.release.done','ipc.disconnect.begin','ipc.disconnect.done','stop.done' // Cung cấp chuỗi "ownership.release.begin" cho cấu hình hoặc phép kiểm.
 ]); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 marks.forEach((m,i)=>{assert.equal(m.step,i+1);assert.equal(m.pid,123);assert.ok(Number.isFinite(Date.parse(m.at)));assert.ok(Object.keys(m).every(k=>['at','pid','step','stage','reason','already_closing'].includes(k)));}); // Gọi marks.forEach để tiếp tục bước xử lý.
 assert.equal(marks[0].reason,'SIGINT');assert.equal(marks[0].already_closing,false);assert.ok(!JSON.stringify(marks).includes('unit-test-only'));assert.equal(h.result().stop_reason,'SIGINT');assert.equal(h.proc.exitCode,undefined); // Xác nhận lý do bằng chuỗi "SIGINT".
 assert.deepEqual(h.events,['bridge.dispose','session.close','client.end','release','disconnect']); // Đối chiếu toàn bộ cấu trúc events với danh sách 5 mục.
}); // Kết thúc bài kiểm thử.
test('Local cleanup log locates an outstanding MQTT end await without advancing it',async t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=runnerCase(t);await h.start();let finish; // Khai báo h để lưu kết quả runnerCase.
 h.client.end=(force,cb)=>{assert.equal(force,true);h.events.push('client.end');finish=()=>{h.client.connected=false;cb();};}; // Cập nhật end bằng hàm xử lý.
 h.proc.emit('SIGINT');await flush();assert.equal(h.cleanup().at(-1).stage,'mqtt.end.begin');assert.ok(fs.existsSync(h.lock));assert.equal(h.result(),null); // Gọi h.proc.emit để tiếp tục bước xử lý.
 finish();await flush();await h.settle();h.closed();assert.equal(h.cleanup().at(-1).stage,'stop.done');assert.equal(h.proc.exitCode,undefined); // Đóng tài nguyên và ghi kết quả kết thúc phiên.
}); // Kết thúc bài kiểm thử.
test('Cleanup log append failure cannot change stop order, exit status or resource release',async t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=runnerCase(t);await h.start();h.failCleanupLog();await h.shutdown();h.closed(); // Khai báo h để lưu kết quả runnerCase.
 assert.equal(h.cleanupAttempts.length,22);assert.equal(h.cleanup().length,0);assert.equal(h.proc.exitCode,undefined);assert.equal(h.result().stop_reason,'parent shutdown');assert.equal(h.errors.length,0); // Xác nhận độ dài dữ liệu bằng 22.
 assert.deepEqual(h.events,['bridge.dispose','session.close','client.end','release','disconnect']); // Đối chiếu toàn bộ cấu trúc events với danh sách 5 mục.
}); // Kết thúc bài kiểm thử.
test('HiveMQ shutdown adds no cleanup log writes',async t=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=runnerCase(t,{profile:'hivemq'});await h.start();await h.shutdown();h.closed(); // Khai báo h để lưu kết quả runnerCase.
 assert.equal(h.cleanupAttempts.length,0);assert.equal(h.cleanup().length,0);assert.equal(h.proc.exitCode,undefined); // Xác nhận độ dài dữ liệu bằng 0.
 assert.deepEqual(h.events,['bridge.dispose','session.close','client.end','release','disconnect']); // Đối chiếu toàn bộ cấu trúc events với danh sách 5 mục.
}); // Kết thúc bài kiểm thử.
