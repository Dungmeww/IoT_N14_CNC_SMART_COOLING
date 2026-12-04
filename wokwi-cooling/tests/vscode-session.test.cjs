const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {EventEmitter}=require('node:events');
const {VscodeSession}=require('../scripts/vscode-session.cjs');
const {attachDs18b20Bridge}=require('../scripts/ds18b20-boost.cjs');
const cfg=require('../config.json');
const directory=()=>fs.mkdtempSync(path.resolve(__dirname,'../.tools/adapter-test-'));
const frame=(seq,extra={})=>({schema:1,device_id:cfg.deviceId,boot_id:'boot-a',seq,uptime_ms:seq*1000,source:'WOKWI',firmware_revision:'ds-loop-v1',control_source:'SENSOR',temperature_source:'DS18B20_WOKWI',sensor_drive:'MODEL',pwm_raw:128,pwm:50.2,chip_temperature:45.5,chip_temperature_source:'THERMAL_MODEL',heat_watts:50,ambient_temperature:25,sensor_ok:true,ds18b20_ok:true,temperature:45,filtered:45,ds18b20_temperature:45,state:'AUTO',mode:'AUTO',...extra});
function serial(session,d){session.acceptLine(`[DATA] sensor=${d.temperature.toFixed(2)}C sensor_ok=true chip_model=${d.chip_temperature.toFixed(2)}C pwm_raw=128 pwm=50.2% state=AUTO boost_ms=0 seq=${d.seq} uptime_ms=${d.uptime_ms} boot=${d.boot_id} heat_w=50.0`);}
const flush=()=>new Promise(r=>setImmediate(r));
test('fresh Serial must match MQTT boot/seq/uptime; stale identity is refused',()=>{
 let now=10000;const s=new VscodeSession({directory:directory(),now:()=>now});
 try{s.connected=true;s.acceptLine('[BOOT] id=boot-a reset_reason=1');serial(s,frame(2));assert.equal(s.checkSession(frame(2)),true);assert.equal(s.checkSession(frame(2,{boot_id:'other'})),false);assert.equal(s.checkSession(frame(3)),false);now+=2001;assert.equal(s.checkSession(frame(2)),false);s.acceptLine('[BOOT] id=boot-b reset_reason=1');assert.equal(s.latest,null);}finally{s.close();}
});
test('MANUAL revokes pending native permit; fresh MODEL cannot revive old generation',async()=>{
 const c=new EventEmitter();c.connected=true;c.subscribeAsync=async()=>[{qos:1}];
 let release,started;const firstStarted=new Promise(r=>started=r),calls=[];
 const s=new VscodeSession({directory:directory(),helper:async args=>{
  calls.push(args[5]);if(calls.length===1){started();await new Promise(r=>release=r);return {ok:false,error:'cancelled',write_applied:false};}
  return {ok:true,before:45,after:Number(args[2]),applied_at_ms:Date.now()};
 }});s.connected=true;s.acceptLine('[BOOT] id=boot-a reset_reason=1');
 const events=[];const b=await attachDs18b20Bridge(s,c,{...cfg,checkSession:(x,d)=>x.checkSession(d),write:(x,t,g)=>x.write(t,g),onEvent:e=>{s.bridgeEvent(e);events.push(e);}});
 const send=d=>{serial(s,d);c.emit('message',cfg.topicRoot+'/telemetry',Buffer.from(JSON.stringify(d)),{});};
 const cmd=(id,source)=>c.emit('message',cfg.topicRoot+'/cmd/simulation',Buffer.from(JSON.stringify({id,device_id:cfg.deviceId,boot_id:'boot-a',control_source:source})),{});
 try{
  send(frame(1));send(frame(2));await firstStarted;
  const old=JSON.parse(fs.readFileSync(s.guardPath));assert.equal(old.allowed,true);
  cmd('manual','MANUAL');assert.equal(JSON.parse(fs.readFileSync(s.guardPath)).allowed,false);
  send(frame(3,{sensor_drive:'MANUAL',last_command_id:'manual'}));cmd('model','MODEL');
  send(frame(4,{last_command_id:'model'}));send(frame(5,{last_command_id:'model'}));await flush();
  const cancelled=JSON.parse(fs.readFileSync(s.guardPath));assert.equal(cancelled.permit_id,old.permit_id);assert.equal(cancelled.allowed,false);
  release();await flush();await flush();assert.equal(b.state.fault,false);assert.equal(calls.length,1);
  send(frame(6,{last_command_id:'model'}));await flush();await flush();assert.equal(calls.length,2);assert.notEqual(calls[1],old.permit_id);
 }finally{b.dispose();s.close();}
});

const localOptions={profile:'local',buildId:'cooling-local-20261201T181156004Z'};
function ready(s){s.connected=true;s.acceptLine('[BOOT] id=boot-a reset_reason=1');serial(s,frame(2));}
function guardJson(s){return JSON.parse(fs.readFileSync(s.guardPath));}
function renameFault(t,s,when,code='EPERM'){
 const original=fs.renameSync;let attempts=0;
 const mock=t.mock.method(fs,'renameSync',(from,to)=>{
  if(to===s.guardPath){attempts++;if(when(JSON.parse(fs.readFileSync(from)),attempts))throw Object.assign(Error('injected '+code),{code});}
  return original(from,to);
 });
 return {restore:()=>mock.mock.restore(),attempts:()=>attempts};
}
test('Local retries transient rename EPERM before granting a native write; snapshot identity stays fixed',{skip:process.platform!=='win32'},async t=>{
 let calls=0;const s=new VscodeSession({...localOptions,directory:directory(),helper:async args=>{
  calls++;const g=guardJson(s);assert.equal(g.allowed,true);assert.equal(g.permit_id,args[5]);assert.equal(g.boot,'boot-a');assert.equal(g.seq,2);assert.equal(g.received_at_ms,received);
  return {ok:true,before:45,after:45.5};
 }});ready(s);const received=s.latest.received_at_ms;
 const f=renameFault(t,s,(g,n)=>g.allowed&&n<=3);
 try{assert.ok(await s.write(45.5,async()=>s.checkSession(frame(2))));assert.equal(calls,1);assert.equal(f.attempts(),5);assert.equal(s.active,null);assert.equal(guardJson(s).allowed,false);assert.equal(fs.existsSync(s.guardPath+'.new'),false);}
 finally{f.restore();s.close();}
});
test('Local persistent rename EPERM is bounded, grants nothing and does not strand active permit',{skip:process.platform!=='win32'},async t=>{
 let calls=0;const s=new VscodeSession({...localOptions,directory:directory(),helper:async()=>{calls++;return {ok:true};}});ready(s);
 const f=renameFault(t,s,()=>true);
 try{await assert.rejects(s.write(45.5,async()=>true),{code:'EPERM'});assert.equal(f.attempts(),8);assert.equal(calls,0);assert.equal(s.active,null);assert.equal(guardJson(s).allowed,false);assert.equal(JSON.parse(fs.readFileSync(s.guardPath+'.new')).allowed,false);}
 finally{f.restore();s.close();}
});
test('Retry cannot refresh stale Serial or revive its permit',{skip:process.platform!=='win32'},async t=>{
 let now=10000,calls=0;const s=new VscodeSession({...localOptions,directory:directory(),now:()=>now,helper:async()=>{calls++;return {ok:true};}});ready(s);
 const f=renameFault(t,s,(g,n)=>{if(g.allowed&&n===1){now+=2001;return true;}return false;});
 try{assert.equal(await s.write(45.5,async()=>s.checkSession(frame(2))),null);assert.equal(calls,0);assert.equal(guardJson(s).received_at_ms,10000);assert.equal(guardJson(s).allowed,false);assert.equal(s.active,null);}
 finally{f.restore();s.close();}
});
test('Guard publication failure aborts an in-flight Local helper before retrying any rename',async t=>{
 let started,signalSeen,completedWrites=0;const began=new Promise(r=>started=r);
 const s=new VscodeSession({...localOptions,directory:directory(),helper:async(args,{signal})=>{
  signalSeen=signal;started();await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('helper aborted')),{once:true}));completedWrites++;return {ok:true};
 }});ready(s);
 const pending=assert.rejects(s.write(45.5,async()=>true),/helper aborted/);await began;
 const f=renameFault(t,s,(g,n)=>!g.allowed&&n===1);
 try{assert.throws(()=>s.invalidate('MANUAL requested'),{code:'EPERM'});assert.equal(signalSeen.aborted,true);assert.equal(f.attempts(),1);await pending;assert.equal(completedWrites,0);assert.equal(s.active,null);assert.equal(guardJson(s).allowed,false);}
 finally{f.restore();s.close();}
});
for(const [profile,code]of [['local','EACCES'],['hivemq','EPERM']])test(profile+' does not retry '+code+' outside the Local rename policy',async t=>{
 let calls=0;const s=new VscodeSession({...(profile==='local'?localOptions:{}),directory:directory(),helper:async()=>{calls++;return {ok:true};}});ready(s);
 const f=renameFault(t,s,g=>g.allowed,code);
 try{await assert.rejects(s.write(45.5,async()=>true),{code});assert.equal(f.attempts(),2);assert.equal(calls,0);assert.equal(s.active,null);assert.equal(guardJson(s).allowed,false);}
 finally{f.restore();s.close();}
});
test('Initial guard EPERM leaves no watchdog running',{skip:process.platform!=='win32'},t=>{
 const dir=directory(),originalRename=fs.renameSync,originalInterval=global.setInterval,handles=[];let attempts=0;
 t.mock.method(fs,'renameSync',(from,to)=>{if(to===path.join(dir,'bridge-write-guard.json')){attempts++;throw Object.assign(Error('injected EPERM'),{code:'EPERM'});}return originalRename(from,to);});
 t.mock.method(global,'setInterval',(...args)=>{const h=originalInterval(...args);handles.push(h);return h;});
 try{assert.throws(()=>new VscodeSession({...localOptions,directory:dir}),{code:'EPERM'});assert.equal(attempts,4);assert.equal(handles.length,0);}
 finally{handles.forEach(clearInterval);}
});
test('Close still clears timers and destroys transport when guard rename remains denied',{skip:process.platform!=='win32'},t=>{
 const s=new VscodeSession({...localOptions,directory:directory()});ready(s);let destroyed=0;s.socket={destroy:()=>destroyed++};s.retry=setTimeout(()=>assert.fail('retry timer leaked'),1000);
 const f=renameFault(t,s,()=>true);
 try{assert.throws(()=>s.close(),{code:'EPERM'});assert.equal(s.closed,true);assert.equal(s.connected,false);assert.equal(s.watchdog._destroyed,true);assert.equal(s.retry._destroyed,true);assert.equal(destroyed,1);}
 finally{f.restore();s.close();}
});
