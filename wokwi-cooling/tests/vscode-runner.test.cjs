const test=require('node:test'),assert=require('node:assert/strict');
const {bridgeSnapshot}=require('../scripts/open-vscode.cjs');
const snapshot=extra=>bridgeSnapshot({state:{boot:'a',mode:'MODEL',reason:'model sensor control'},session:{boot:'a',connected:true,latest:{seq:7,received_at_ms:10000}},phase:'running',lastMqtt:{boot_id:'a',seq:7},now:10500,...extra});
test('heartbeat identifies fresh matching Serial/MQTT/core boot',()=>{
 const s=snapshot();assert.equal(s.boot,'a');assert.equal(s.reason,'model sensor control');assert.equal(s.serial_seq,7);
});
test('heartbeat cannot label an old core/MQTT state as a new Serial boot',()=>{
 const s=snapshot({session:{boot:'b',connected:true,latest:{seq:1,received_at_ms:10000}}});assert.equal(s.boot,null);assert.match(s.reason,/confirming/);
 const mqtt=snapshot({lastMqtt:{boot_id:'old',seq:7}});assert.equal(mqtt.boot,null);
});
test('stale or disconnected Serial clears live boot even if core cached MODEL',()=>{
 assert.equal(snapshot({now:12001}).boot,null);
 assert.equal(snapshot({session:{boot:'a',connected:false,latest:{seq:7,received_at_ms:10000}}}).boot,null);
});

// Exercise the existing entry point without sockets, credentials or a simulator.
// Only state/result/ownership files in this test's temporary directory are real.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{EventEmitter}=require('node:events');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function runnerCase(t,{profile='local',platform='win32',live=true,inspectPending=false}={}){
 const parent=path.resolve(__dirname,'../.tools'),dir=fs.mkdtempSync(path.join(parent,'state-test-'));
 const runtime=path.join(dir,'runtime'),logs=path.join(dir,'logs'),lock=path.join(dir,'owned.lock');
 fs.mkdirSync(runtime);fs.mkdirSync(logs);
 const events=[],errors=[],messages=[],intervals=[],timeouts=[],waits=[],attempts=[],writes=[],cleanupAttempts=[];
 let fault=null,resultFault=false,cleanupFault=false,session,bridge,done=false,rejectInspect;
 const proc=Object.assign(new EventEmitter(),{argv:['node','runner',...(profile==='local'?['--profile','local','--build-id','unit-build']:[])],platform,pid:123,connected:true,
  send:m=>messages.push(m),disconnect:()=>{events.push('disconnect');proc.connected=false;}});
 const client=Object.assign(new EventEmitter(),{connected:true,subscribeAsync:async()=>[],end:(force,cb)=>{events.push('client.end');client.connected=false;cb();}});
 const stateFile=path.join(runtime,'bridge-state.json');
 const io=Object.create(fs);
 const fail=kind=>{if(fault?.kind===kind&&fault.remaining>0){fault.remaining--;throw Object.assign(Error('injected '+fault.code+' '+kind),{code:fault.code});}};
 io.writeFileSync=(file,data,...args)=>{writes.push(file);if(file===stateFile+'.new')fail('write');if(resultFault&&path.basename(file)==='result.json')throw Error('injected result write failure');return fs.writeFileSync(file,data,...args);};
 io.appendFileSync=(file,data,...args)=>{if(path.basename(file)==='cleanup.jsonl'){cleanupAttempts.push(JSON.parse(data));if(cleanupFault)throw Error('injected cleanup log failure');}return fs.appendFileSync(file,data,...args);};
 io.renameSync=(from,to)=>{if(to===stateFile){attempts.push(fs.readFileSync(from,'utf8'));fail('rename');}return fs.renameSync(from,to);};
 class Session extends EventEmitter {
  constructor(options){super();session=this;this.options=options;this.workspace=path.join(dir,'firmware');this.boot='unit-boot';this.connected=true;this.active=null;this.payloadBytesWritten=0;
   this.latest=live?{sensor_ok:true,seq:7,received_at_ms:Date.now()}:null;}
  start(){this.options.onEvent({type:'serial_boot',boot:this.boot});}
  // Prepared response only; no native helper or UI action is called.
  inspect(){return inspectPending?new Promise((resolve,reject)=>{rejectInspect=reject;}):Promise.resolve({ok:true,before:45});}
  checkSession(){return true;}
  close(){events.push('session.close');this.connected=false;rejectInspect?.(Error('inspect cancelled by close'));}
 }
 const modules={
  'node:fs':io,'node:path':path,mqtt:{connect:(url,options)=>{client.options=options;client.passwordReference=options.password;return client;}},
  './vscode-session.cjs':{VscodeSession:Session},'./ds18b20-boost.cjs':{attachDs18b20Bridge:async()=>{bridge={state:{mode:'MODEL',boot:'unit-boot',fault:false,busy:false},dispose:()=>events.push('bridge.dispose')};return bridge;}},
  './read-vscode-serial.cjs':{verifyBuild:()=>({unit_test_only:true})},'./mqtt-ready.cjs':{waitForMqtt:async()=>{}},
  './ownership.cjs':{acquire:()=>{fs.writeFileSync(lock,'test-owned');return()=>{events.push('release');fs.unlinkSync(lock);};},checkOtherSimulator:async()=>{}},
  '../config.json':require('../config.json'),
  './mqtt-profile.cjs':{profileNameFromArgs:()=>profile,loadMqttProfile:()=>({name:profile,broker:{windowsHost:'127.0.0.1',port:1883},topicRoot:'unit/topic',deviceId:'unit-device',paths:{logsDir:logs,runtimeDir:runtime}})},
  './mqtt-credentials.cjs':{withMqttCredential:async(name,role,cb)=>{if(profile!=='local')return cb(null);const password=Buffer.from('unit-test-only');try{return await cb({username:'unit-server',password});}finally{password.fill(0);}}}
 };
 const module={exports:{}},context={module,require:name=>{assert.ok(Object.hasOwn(modules,name),'Unexpected dependency: '+name);return modules[name];},__dirname:path.join(dir,'scripts'),process:proc,Buffer,console:{log:()=>{},error:m=>errors.push(m)},
  setInterval:(fn,ms)=>{const h={fn,ms,cleared:false};intervals.push(h);return h;},clearInterval:h=>{if(h)h.cleared=true;},setTimeout:(fn,ms)=>{const h={fn,ms};timeouts.push(h);return h;},
  Atomics:{wait:(a,i,v,ms)=>waits.push(ms)}};
 const source=fs.readFileSync(path.resolve(__dirname,'../scripts/open-vscode.cjs'),'utf8');
 vm.runInNewContext(source+'\nmodule.exports.testMain=main;',context);
 const h={proc,client,events,errors,messages,intervals,timeouts,waits,attempts,writes,lock,stateFile,cleanupAttempts,
  setFault:(kind,code,remaining=Infinity)=>{fault={kind,code,remaining};},failResult:()=>{resultFault=true;},
  failCleanupLog:()=>{cleanupFault=true;},
  cleanup:()=>{const file=fs.readdirSync(logs,{recursive:true}).find(f=>path.basename(f)==='cleanup.jsonl');return file?fs.readFileSync(path.join(logs,file),'utf8').trim().split('\n').map(JSON.parse):[];},
  start:async()=>{h.main=module.exports.testMain().finally(()=>{done=true;});await flush();assert.equal(timeouts[0]?.ms,3000);timeouts.shift().fn();await flush();await flush();},
  tick:async()=>{assert.equal(intervals.length,1);intervals[0].fn();await flush();await flush();},
  settle:async()=>{for(let n=0;n<10&&!done;n++){timeouts.shift()?.fn();await flush();}await h.main;},
  shutdown:async()=>{proc.emit('message','shutdown');await flush();await h.settle();},
  result:()=>{const result=fs.readdirSync(logs,{recursive:true}).find(f=>path.basename(f)==='result.json');return result?JSON.parse(fs.readFileSync(path.join(logs,result))):null;},
  closed:()=>{assert.equal(client.connected,false);assert.equal(proc.connected,false);assert.equal(fs.existsSync(lock),false);assert.ok(intervals.every(x=>x.cleared));if(client.passwordReference)assert.ok(client.passwordReference.every(v=>v===0));assert.equal(client.options.password,undefined);}
 };
 t.after(async()=>{if(!done){try{await h.shutdown();}catch{}}assert.equal(path.dirname(dir),parent);assert.ok(path.basename(dir).startsWith('state-test-'));fs.rmSync(dir,{recursive:true,force:true});});
 return h;
}

test('Local transient heartbeat rename EPERM retries the same atomic snapshot, then closes normally',async t=>{
 const h=runnerCase(t);await h.start();h.attempts.length=0;h.setFault('rename','EPERM',3);await h.tick();
 assert.equal(h.attempts.length,4);assert.equal(new Set(h.attempts).size,1);assert.deepEqual(h.waits,[5,10,20]);assert.equal(h.proc.exitCode,undefined);assert.equal(h.events.length,0);
 assert.ok(h.writes.every(file=>file!==h.stateFile));await h.shutdown();h.closed();assert.equal(h.proc.exitCode,undefined);assert.ok(h.result().finished);
});
test('Persistent heartbeat EPERM stops bridge, Serial and MQTT; final publication failure still releases ownership',async t=>{
 const h=runnerCase(t);await h.start();h.attempts.length=0;h.setFault('rename','EPERM');await h.tick();await h.settle();
 h.closed();assert.equal(h.proc.exitCode,1);assert.equal(h.attempts.length,8);assert.deepEqual(h.waits,[5,10,20,5,10,20]);
 assert.deepEqual(h.events,['bridge.dispose','session.close','client.end','release','disconnect']);assert.equal(h.result().stop_reason,'state publication error');assert.match(h.result().error,/EPERM/);
});
test('Initial state publication EPERM creates no heartbeat and still closes resources with exit1',async t=>{
 const h=runnerCase(t);h.setFault('rename','EPERM');await h.start();await h.settle();h.closed();assert.equal(h.proc.exitCode,1);assert.equal(h.intervals.length,0);assert.equal(h.attempts.length,8);assert.equal(h.result().stop_reason,'error');
});
for(const [options,kind,code]of [[{},'rename','EACCES'],[{},'write','EPERM'],[{profile:'hivemq'},'rename','EPERM'],[{platform:'linux'},'rename','EPERM']])test(JSON.stringify(options)+' '+kind+' '+code+' is not retried and failure exits safely',async t=>{
 const h=runnerCase(t,options);await h.start();h.attempts.length=0;h.setFault(kind,code);await h.tick();await h.settle();h.closed();assert.equal(h.proc.exitCode,1);assert.equal(h.waits.length,0);assert.equal(h.attempts.length,kind==='write'?0:2);
});
test('Final state publication error during requested shutdown does not lose result, credential wipe or lock release',async t=>{
 const h=runnerCase(t);await h.start();h.setFault('rename','EPERM');await h.shutdown();h.closed();assert.equal(h.proc.exitCode,1);assert.equal(h.result().stop_reason,'parent shutdown');assert.match(h.result().error,/EPERM/);
 const stages=h.cleanup().map(x=>x.stage);assert.ok(stages.includes('state.publish.error'));assert.ok(!stages.includes('state.publish.done'));assert.ok(stages.includes('result.write.done'));assert.equal(stages.at(-1),'stop.done');
});
test('A result-file error after failed final publication is handled without retaining lock or IPC',async t=>{
 const h=runnerCase(t);await h.start();h.setFault('rename','EPERM');h.failResult();await h.shutdown();h.closed();assert.equal(h.proc.exitCode,1);assert.ok(h.errors.some(x=>/result write failure/.test(x)));
 const stages=h.cleanup().map(x=>x.stage);assert.ok(stages.includes('result.write.begin'));assert.ok(!stages.includes('result.write.done'));assert.ok(stages.includes('ownership.release.done'));assert.ok(stages.includes('ipc.disconnect.done'));assert.equal(stages.at(-1),'stop.error');
});
test('Normal HiveMQ publication and requested shutdown remain successful without Local retries',async t=>{
 const h=runnerCase(t,{profile:'hivemq'});await h.start();await h.tick();await h.shutdown();h.closed();assert.equal(h.proc.exitCode,undefined);assert.equal(h.waits.length,0);
});
test('Requested shutdown may cancel pending inspect without turning normal cancellation into exit1',async t=>{
 const h=runnerCase(t,{inspectPending:true});await h.start();await h.shutdown();h.closed();assert.equal(h.proc.exitCode,0);assert.equal(h.result().stop_reason,'parent shutdown');
});
test('Inspect cancellation after fatal heartbeat cannot overwrite EPERM or turn exit1 into exit0',async t=>{
 const h=runnerCase(t,{inspectPending:true});await h.start();h.setFault('rename','EPERM');await h.tick();await h.settle();h.closed();assert.equal(h.proc.exitCode,1);assert.match(h.result().error,/EPERM/);assert.equal(h.result().stop_reason,'state publication error');
});

test('Local SIGINT cleanup logs ordered fixed metadata without credentials',async t=>{
 const h=runnerCase(t);await h.start();h.proc.emit('SIGINT');await flush();await h.settle();h.closed();
 const marks=h.cleanup();assert.deepEqual(marks.map(x=>x.stage),[
  'stop.enter','heartbeat.cleared','bridge.dispose.begin','bridge.dispose.done','session.drain.begin','session.drain.done',
  'session.close.begin','session.close.done','mqtt.end.begin','mqtt.end.done','mqtt.end.finally',
  'credentials.clear.begin','credentials.clear.done','state.publish.begin','state.publish.done','result.write.begin','result.write.done',
  'ownership.release.begin','ownership.release.done','ipc.disconnect.begin','ipc.disconnect.done','stop.done'
 ]);
 marks.forEach((m,i)=>{assert.equal(m.step,i+1);assert.equal(m.pid,123);assert.ok(Number.isFinite(Date.parse(m.at)));assert.ok(Object.keys(m).every(k=>['at','pid','step','stage','reason','already_closing'].includes(k)));});
 assert.equal(marks[0].reason,'SIGINT');assert.equal(marks[0].already_closing,false);assert.ok(!JSON.stringify(marks).includes('unit-test-only'));assert.equal(h.result().stop_reason,'SIGINT');assert.equal(h.proc.exitCode,undefined);
 assert.deepEqual(h.events,['bridge.dispose','session.close','client.end','release','disconnect']);
});
test('Local cleanup log locates an outstanding MQTT end await without advancing it',async t=>{
 const h=runnerCase(t);await h.start();let finish;
 h.client.end=(force,cb)=>{assert.equal(force,true);h.events.push('client.end');finish=()=>{h.client.connected=false;cb();};};
 h.proc.emit('SIGINT');await flush();assert.equal(h.cleanup().at(-1).stage,'mqtt.end.begin');assert.ok(fs.existsSync(h.lock));assert.equal(h.result(),null);
 finish();await flush();await h.settle();h.closed();assert.equal(h.cleanup().at(-1).stage,'stop.done');assert.equal(h.proc.exitCode,undefined);
});
test('Cleanup log append failure cannot change stop order, exit status or resource release',async t=>{
 const h=runnerCase(t);await h.start();h.failCleanupLog();await h.shutdown();h.closed();
 assert.equal(h.cleanupAttempts.length,22);assert.equal(h.cleanup().length,0);assert.equal(h.proc.exitCode,undefined);assert.equal(h.result().stop_reason,'parent shutdown');assert.equal(h.errors.length,0);
 assert.deepEqual(h.events,['bridge.dispose','session.close','client.end','release','disconnect']);
});
test('HiveMQ shutdown adds no cleanup log writes',async t=>{
 const h=runnerCase(t,{profile:'hivemq'});await h.start();await h.shutdown();h.closed();
 assert.equal(h.cleanupAttempts.length,0);assert.equal(h.cleanup().length,0);assert.equal(h.proc.exitCode,undefined);
 assert.deepEqual(h.events,['bridge.dispose','session.close','client.end','release','disconnect']);
});
