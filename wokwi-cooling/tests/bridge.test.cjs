const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {SensorBridgeGate,attachDs18b20Bridge,localSession,setTemperature}=require('../scripts/ds18b20-boost.cjs');
const cfg=require('../config.json');
const frame=(seq,extra={})=>({schema:1,device_id:cfg.deviceId,boot_id:'boot-a',seq,uptime_ms:seq*1000,source:'WOKWI',firmware_revision:'ds-loop-v1',control_source:'SENSOR',temperature_source:'DS18B20_WOKWI',sensor_drive:'MODEL',pwm_raw:77,pwm:30.2,chip_temperature:45,chip_temperature_source:'THERMAL_MODEL',heat_watts:50,ambient_temperature:25,sensor_ok:true,ds18b20_ok:true,temperature:45,filtered:45,ds18b20_temperature:45,state:'AUTO',mode:'AUTO',...extra});
test('a pause during a native write waits for two fresh frames and resumes without a latched fault',async()=>{
 const client=new EventEmitter();client.connected=true;client.subscribeAsync=async()=>[{qos:1}];
 let attempts=0;
 const bridge=await attachDs18b20Bridge({},client,{...cfg,onEvent:()=>{},checkSession:async()=>true,write:async()=>{
  attempts++;if(attempts===1)throw Error('The matched simulator is not running');return {after:45};
 }});
 const send=seq=>client.emit('message',cfg.topicRoot+'/telemetry',Buffer.from(JSON.stringify(frame(seq))),{});
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 try{
  send(1);send(2);await flush();assert.equal(attempts,1);assert.equal(bridge.state.fault,false);
  assert.match(bridge.state.reason,/paused or stopped/);
  send(3);await flush();assert.equal(attempts,1);
  send(4);await flush();assert.equal(attempts,2);assert.equal(bridge.state.fault,false);
  send(5);await flush();assert.equal(bridge.state.fault,false);
 }finally{bridge.dispose();}
});
test('gate needs two increasing frames; ignores duplicate/retained/wrong-device without refreshing age',()=>{
 let now=1000;const g=new SensorBridgeGate(cfg.deviceId,()=>now);g.connection(true);
 assert.equal(g.accept(frame(1)),null);assert.ok(g.accept(frame(2)));const at=g.received;
 now+=1000;assert.equal(g.accept(frame(2)),null);assert.equal(g.accept(frame(3),{retain:true}),null);assert.equal(g.accept(frame(3,{device_id:'other'})),null);assert.equal(g.received,at);
 now+=5001;assert.equal(g.canWrite(),false);assert.equal(g.accept(frame(3)),null);assert.ok(g.accept(frame(4)));
});
test('disconnect, boot changes, fault and manual invalidate in-flight token; old boot cannot resume',()=>{
 const g=new SensorBridgeGate(cfg.deviceId);g.connection(true);g.accept(frame(1));const f=g.accept(frame(2));assert.ok(g.canWrite(f.generation));
 g.connection(false);assert.equal(g.canWrite(f.generation),false);g.connection(true);assert.equal(g.accept(frame(2)),null);assert.equal(g.accept(frame(3)),null);assert.ok(g.accept(frame(4)));
 assert.equal(g.accept(frame(1,{boot_id:'boot-b'})),null);assert.ok(g.accept(frame(2,{boot_id:'boot-b'})));assert.equal(g.accept(frame(5)),null);assert.equal(g.canWrite(),false);
 assert.equal(g.accept(frame(3,{boot_id:'boot-b',sensor_drive:'MANUAL'})),null);assert.equal(g.canWrite(),false);
 assert.equal(g.accept(frame(4,{boot_id:'boot-b'})),null);assert.ok(g.accept(frame(5,{boot_id:'boot-b'})));
 assert.equal(g.accept(frame(6,{boot_id:'boot-b',sensor_ok:false})),null);assert.equal(g.canWrite(),false);
});
test('bridge writes model target once, stops on local mismatch, manual and MQTT loss',async()=>{
 const c=new EventEmitter();c.connected=true;c.subscribeAsync=async()=>[{qos:1}];let local=true,writes=[];
 const bridge=await attachDs18b20Bridge({},c,{...cfg,onEvent:()=>{},checkSession:async()=>local,write:async(_,t,guard)=>{if(await guard())writes.push(t);return {after:t};}});
 const send=(seq,extra={})=>{c.emit('message',cfg.topicRoot+'/telemetry',Buffer.from(JSON.stringify(frame(seq,extra))),{});};
 const flush=()=>new Promise(r=>setImmediate(r));
 try{
  send(1);send(2);await flush();assert.deepEqual(writes,[45]);send(2);await flush();assert.equal(writes.length,1);
  send(3,{sensor_drive:'MANUAL'});await flush();assert.equal(writes.length,1);
  send(4);await flush();assert.equal(writes.length,1);send(5);await flush();assert.equal(writes.length,2);
  local=false;send(6);await flush();assert.equal(writes.length,2);assert.match(bridge.state.reason,/mismatch/);
  c.connected=false;c.emit('close');send(7);await flush();assert.equal(writes.length,2);
 }finally{bridge.dispose();}assert.equal(c.listenerCount('message'),0);
});
test('bridge waits for real sensor echo and halts if sensor never reads UI target',async()=>{
 const c=new EventEmitter();c.connected=true;c.subscribeAsync=async()=>[{qos:1}];let now=10000,writes=0;
 const bridge=await attachDs18b20Bridge({},c,{...cfg,now:()=>now,onEvent:()=>{},checkSession:async()=>true,write:async()=>{writes++;return {after:42};}});
 const send=seq=>c.emit('message',cfg.topicRoot+'/telemetry',Buffer.from(JSON.stringify(frame(seq))),{}),flush=()=>new Promise(r=>setImmediate(r));
 try{send(1);send(2);await flush();assert.equal(writes,1);now+=1000;send(3);await flush();assert.equal(writes,1);assert.match(bridge.state.reason,/readback/);now+=3100;send(4);await flush();assert.equal(writes,1);assert.equal(bridge.state.fault,true);}finally{bridge.dispose();}
});
test('UI error latches bridge fault until MANUAL is confirmed',async()=>{
 const c=new EventEmitter();c.connected=true;c.subscribeAsync=async()=>[{qos:1}];let tries=0;
 const bridge=await attachDs18b20Bridge({},c,{...cfg,onEvent:()=>{},checkSession:async()=>true,write:async()=>{tries++;throw Error('missing slider');}});
 const send=(seq,extra={})=>c.emit('message',cfg.topicRoot+'/telemetry',Buffer.from(JSON.stringify(frame(seq,extra))),{}),flush=()=>new Promise(r=>setImmediate(r));
 try{send(1);send(2);await flush();assert.equal(bridge.state.fault,true);send(3);send(4);await flush();assert.equal(tries,1);assert.match(bridge.state.reason,/missing slider/);assert.doesNotMatch(bridge.state.reason,/^model sensor control$/);send(5,{sensor_drive:'MANUAL',sensor_ok:false});await flush();assert.equal(bridge.state.fault,true);send(6,{sensor_drive:'MANUAL'});await flush();assert.equal(bridge.state.fault,false);}finally{bridge.dispose();}
});
test('a controller fault/reset cancels the previous epoch readback deadline without a false UI fault',async()=>{
 const c=new EventEmitter();c.connected=true;c.subscribeAsync=async()=>[{qos:1}];let now=10000,writes=0;
 const bridge=await attachDs18b20Bridge({},c,{...cfg,now:()=>now,onEvent:()=>{},checkSession:async()=>true,write:async()=>{writes++;return {after:42};}});
 const send=(seq,extra={})=>c.emit('message',cfg.topicRoot+'/telemetry',Buffer.from(JSON.stringify(frame(seq,extra))),{}),flush=()=>new Promise(r=>setImmediate(r));
 try{send(1);send(2);await flush();assert.equal(writes,1);now+=3000;send(3,{sensor_ok:false,state:'SENSOR_FAULT',pwm_raw:255,pwm:100});await flush();now+=1200;send(4);await flush();assert.equal(bridge.state.fault,false,'old readback timeout must not latch after a safety epoch reset');send(5);await flush();assert.equal(writes,2,'only two new valid frames allow another write');}finally{bridge.dispose();}
});
test('confirmed MANUAL filter-reset frame releases request latch before immediate MODEL, without clearing a UI fault',async()=>{
 const c=new EventEmitter();c.connected=true;c.subscribeAsync=async()=>[{qos:1}];let writes=0;
 const bridge=await attachDs18b20Bridge({},c,{...cfg,onEvent:()=>{},checkSession:async()=>true,write:async()=>{writes++;return {after:45};}});
 const send=(seq,extra={})=>c.emit('message',cfg.topicRoot+'/telemetry',Buffer.from(JSON.stringify(frame(seq,extra))),{}),flush=()=>new Promise(r=>setImmediate(r));
 try{send(1);send(2);await flush();assert.equal(writes,1);c.emit('message',cfg.topicRoot+'/cmd/simulation',Buffer.from(JSON.stringify({device_id:cfg.deviceId,boot_id:'boot-a',id:'manual-confirm',control_source:'MANUAL'})),{});
  send(3,{sensor_drive:'MANUAL',last_command_id:'manual-confirm',sensor_ok:false,temperature:null,filtered:null,state:'SENSOR_FAULT',pwm_raw:255,pwm:100});await flush();send(4);send(5);await flush();assert.equal(writes,2,'valid control confirmation must release request latch even while filter is reset');assert.equal(bridge.state.fault,false);
 }finally{bridge.dispose();}
});
test('new MODEL supersedes pending MANUAL; duplicate, malformed and previous-boot requests cannot stop the active bridge',async()=>{
 const c=new EventEmitter();c.connected=true;c.subscribeAsync=async()=>[{qos:1}];let writes=0;
 const bridge=await attachDs18b20Bridge({},c,{...cfg,onEvent:()=>{},checkSession:async()=>true,write:async()=>{writes++;return {after:45};}});
 const send=(seq,extra={})=>c.emit('message',cfg.topicRoot+'/telemetry',Buffer.from(JSON.stringify(frame(seq,extra))),{}),flush=()=>new Promise(r=>setImmediate(r));
 const cmd=(id,drive,boot='boot-a')=>c.emit('message',cfg.topicRoot+'/cmd/simulation',Buffer.from(JSON.stringify({device_id:cfg.deviceId,boot_id:boot,id,control_source:drive})),{});
 try{send(1);send(2);await flush();cmd('m','MANUAL');cmd('a','MODEL');send(3,{last_command_id:'a'});send(4,{last_command_id:'a'});await flush();assert.equal(writes,2);cmd('a','MODEL');send(5,{last_command_id:'a'});await flush();assert.equal(writes,3);cmd('old','MANUAL','old-boot');cmd(12,'MANUAL');send(6,{last_command_id:'a'});await flush();assert.equal(writes,4);}finally{bridge.dispose();}
});
test('an awaited UI write is cancelled if mode changes while pending',async()=>{
 const c=new EventEmitter();c.connected=true;c.subscribeAsync=async()=>[{qos:1}];let release,wrote=false;
 const bridge=await attachDs18b20Bridge({},c,{...cfg,onEvent:()=>{},checkSession:async()=>true,write:async(_,t,guard)=>{await new Promise(r=>release=r);wrote=await guard();return null;}});
 const send=d=>c.emit('message',cfg.topicRoot+'/telemetry',Buffer.from(JSON.stringify(d)),{});
 try{send(frame(1));send(frame(2));await new Promise(r=>setImmediate(r));assert.ok(release);send(frame(3,{sensor_drive:'MANUAL'}));release();await new Promise(r=>setImmediate(r));assert.equal(wrote,false);}finally{bridge.dispose();}
});
test('fresh same-session telemetry does not starve an awaited sensor write',async()=>{
 const c=new EventEmitter();c.connected=true;c.subscribeAsync=async()=>[{qos:1}];let release,wrote=false;
 const bridge=await attachDs18b20Bridge({},c,{...cfg,onEvent:()=>{},checkSession:async()=>true,write:async(_,t,guard)=>{await new Promise(r=>release=r);wrote=await guard();return null;}});
 const send=seq=>c.emit('message',cfg.topicRoot+'/telemetry',Buffer.from(JSON.stringify(frame(seq))),{});
 try{send(1);send(2);await new Promise(r=>setImmediate(r));assert.ok(release);send(3);release();await new Promise(r=>setImmediate(r));assert.equal(wrote,true,'a fresh frame must not cancel the only active write');}finally{bridge.dispose();}
});
test('local running simulator must match MQTT boot and sequence',async()=>{
 let running=true;const page={url:()=>cfg.projectUrl,isClosed:()=>false,getByRole:()=>({isVisible:async()=>running}),locator:()=>({first(){return this;},textContent:async()=>'[DATA] sensor=45 seq=7\nuptime_ms=7000 boot=boot-a heat_w=50'})};
 assert.equal(await localSession(page,frame(7)),true);assert.equal(await localSession(page,frame(7,{boot_id:'other'})),false);assert.equal(await localSession(page,frame(2)),false);running=false;assert.equal(await localSession(page,frame(7)),false);
});
test('range adapter updates a large delta once, emits UI events, and obeys guard/project boundary',async()=>{
 const vm=require('node:vm');let events=[],writes=0;
 class Input{constructor(){this.min='-55';this.max='125';this.step='0.1';this._value='60';}get value(){return this._value;}set value(v){writes++;this._value=v;}dispatchEvent(e){events.push(e.type);}}
 const input=new Input(),slider={count:async()=>1,isVisible:async()=>true,waitFor:async()=>{},inputValue:async()=>input.value,evaluate:async(fn,arg)=>vm.runInNewContext('('+fn.toString()+')(element,arg)',{element:input,arg,HTMLInputElement:Input,Event:class{constructor(type){this.type=type;}}})};
 let url=cfg.projectUrl;const page={url:()=>url,locator:s=>s==='input[type="range"]'?slider:{count:async()=>1}};
 const result=await setTemperature(page,36.5,async()=>true);
 assert.equal(writes,1);assert.deepEqual(events,['input','change']);assert.equal(result.before,60);assert.ok(Math.abs(result.after-36.5)<1e-6);
 await setTemperature(page,40,async()=>false);assert.equal(writes,1);
 url='https://wokwi.com/projects/other';await assert.rejects(setTemperature(page,40,async()=>true),/project URL/);assert.equal(writes,1);
 await assert.rejects(setTemperature({...page,url:()=>cfg.projectUrl},126,async()=>true),/no clamping/);assert.equal(writes,1);
});
