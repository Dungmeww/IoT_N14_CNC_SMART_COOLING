const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs'), vm=require('vm'),crypto=require('crypto');
const code=fs.readFileSync('src/engine.js','utf8');
const ROOT='n14/cnc/476196575269685249';
function harness(){
  let time=100000,seq=0;const cache={},flow={};
  const fn=vm.compileFunction(code,['msg','context','flow','crypto','Buffer','Date']);
  const run=msg=>fn(msg,{get:k=>cache[k],set:(k,v)=>cache[k]=v},{get:k=>flow[k],set:(k,v)=>flow[k]=v},crypto,Buffer,class extends Date{constructor(...a){super(...(a.length?a:[time]));}static now(){return time;}});
  const telemetry=(temperature=25,extra={},retain=false)=>run({topic:ROOT+'/telemetry',retain,payload:JSON.stringify({schema:1,device_id:'n14-cnc-01',boot_id:'boot1',seq:++seq,uptime_ms:seq*1000,temperature,filtered:temperature,pwm:30.2,pwm_raw:77,mode:'AUTO',state:'AUTO',sensor_ok:true,...extra})});
  const ack=(id,extra={})=>run({topic:ROOT+'/ack',payload:{device_id:'n14-cnc-01',boot_id:'boot1',id,accepted:true,duplicate:false,...extra}});
  run({kind:'broker',status:{fill:'green'}});
  return {run,telemetry,ack,advance:ms=>time+=ms,cache,flow};
}
test('valid telemetry, exact BOOST/AUTO topic/payload, UUID unique, retain false',()=>{
 const h=harness();assert.equal(h.telemetry()[0].payload.online,true);
 const a=h.run({kind:'manual',payload:'BOOST'}),b=h.run({kind:'manual',payload:'AUTO'});
 const p=JSON.parse(a[1][0].payload),q=JSON.parse(b[1][0].payload);
 assert.deepEqual(p,{id:p.id,device_id:'n14-cnc-01',command:'BOOST',duration:10});
 assert.deepEqual(q,{id:q.id,device_id:'n14-cnc-01',mode:'AUTO'});
 assert.notEqual(p.id,q.id);assert.ok(p.id.length<=64);assert.equal(a[1][0].topic,ROOT+'/cmd/boost');assert.equal(b[1][0].topic,ROOT+'/cmd/mode');assert.equal(a[1][0].retain,false);
 assert.equal(a[0].payload.commands[0].status,'WAITING');
});
test('invalid JSON, type/range/device/schema, NaN, retained and replay never update valid time',()=>{
 for(const extra of [{temperature:'60'},{temperature:null},{temperature:126},{temperature:-127},{temperature:NaN},{filtered:null},{pwm:101},{pwm_raw:3.3},{mode:'MANUAL'},{sensor_ok:'true'},{device_id:'other'},{schema:2},{seq:0.5},{boot_id:''}]){
  const h=harness();h.telemetry();h.advance(1000);const r=h.telemetry(61,extra);assert.equal(r[0].payload.online,false,JSON.stringify(extra));assert.equal(r[1],null);assert.equal(r[0].payload.age_ms,1000);
 }
 const h=harness();h.telemetry();assert.equal(h.run({topic:ROOT+'/telemetry',payload:'{broken'})[0].payload.online,false);
 assert.equal(h.telemetry(80,{},true)[1],null);assert.equal(h.telemetry(25,{seq:1})[0].payload.online,false);
});
test('sensor fault remains connected, no temperature/rule, recovers',()=>{
 const h=harness();const r=h.telemetry(null,{sensor_ok:false,filtered:null,state:'SENSOR_FAULT',pwm:100,pwm_raw:255});
 assert.equal(r[0].payload.online,true);assert.equal(r[0].payload.sensor,'FAULT');assert.equal(r[0].payload.temperature,null);assert.equal(r[1],null);assert.equal(h.telemetry()[0].payload.sensor,'OK');
});
test('stale/offline/broker reconnect hide values; retained online cannot revive telemetry',()=>{
 const h=harness();h.telemetry();h.advance(5001);let r=h.run({kind:'tick'});assert.equal(r[0].payload.connection,'STALE');assert.equal(r[0].payload.pwm,null);
 assert.equal(h.run({kind:'manual',payload:'BOOST'})[1],null);
 assert.equal(h.run({topic:ROOT+'/status',retain:true,payload:{device_id:'n14-cnc-01',online:true}})[0].payload.online,false);
 h.telemetry();assert.equal(h.run({kind:'broker',status:{fill:'red'}})[0].payload.online,false);
 assert.equal(h.run({kind:'broker',status:{fill:'green'}})[0].payload.online,false);h.telemetry();
 assert.equal(h.run({topic:ROOT+'/status',payload:{device_id:'n14-cnc-01',online:false}})[0].payload.online,false);
});
test('60/57 hysteresis: one BOOST, no spam through faults, timeout, reboot; rearm only <=57',()=>{
 const h=harness();assert.equal(h.telemetry(59.9)[1],null);assert.equal(h.telemetry(60)[1].length,1);
 for(const t of [60,65,58,57.1])assert.equal(h.telemetry(t)[1],null);
 h.telemetry(null,{sensor_ok:false,filtered:null,state:'SENSOR_FAULT'});assert.equal(h.telemetry(65,{boot_id:'boot2',seq:1})[1],null);
 assert.equal(h.flow.cncAlarmLatch,true);h.telemetry(57,{boot_id:'boot2'});assert.equal(h.flow.cncAlarmLatch,false);assert.equal(h.telemetry(60,{boot_id:'boot2'})[1].length,1);
});
test('ACK matching, accepted, duplicate, rejection, wrong boot/device, orphan, timeout and late ACK',()=>{
 const h=harness();h.telemetry();const send=()=>h.run({kind:'manual',payload:'BOOST'})[0].payload.commands[0].id;
 const id=send();assert.equal(h.ack(id,{boot_id:'wrong'})[0].payload.commands[0].status,'WAITING');
 assert.equal(h.ack(id,{device_id:'wrong'})[0].payload.commands[0].status,'WAITING');
 assert.equal(h.ack('orphan')[2][0].payload.includes('unmatched_ack'),true);
 assert.equal(h.ack(id)[0].payload.commands[0].status,'ACCEPTED');assert.equal(h.ack(id,{duplicate:true})[0].payload.commands[0].status,'DUPLICATE');
 const id2=send();assert.equal(h.ack(id2,{accepted:false})[0].payload.commands[0].status,'REJECTED');
 const id3=send();h.advance(8001);const r=h.ack(id3);assert.equal(r[0].payload.commands[0].status,'TIMEOUT');assert.ok(r[0].payload.commands[0].lateAck);assert.equal(r[1],null);
});
test('new boot accepted, old boot blocked; histories include alarm, command, ack as JSONL',()=>{
 const h=harness();h.telemetry();h.telemetry(25,{boot_id:'boot2',seq:1});assert.equal(h.telemetry(25,{boot_id:'boot1',seq:100})[0].payload.online,false);
 const x=h.telemetry(60,{boot_id:'boot2'});assert.ok(x[2].map(m=>JSON.parse(m.payload).kind).includes('alarm'));const id=x[0].payload.commands[0].id;assert.ok(h.ack(id,{boot_id:'boot2'})[2].some(m=>JSON.parse(m.payload).kind==='ack'));
});
test('export graph uses separate tab, FlowFuse, exact subscriptions, no credential/TLS, watchdog and file log',()=>{
 const f=require('../scripts/build').build();assert.equal(f.filter(n=>n.type==='tab').length,1);
 for(const n of f)for(const ports of n.wires||[])for(const id of ports)assert.ok(f.some(v=>v.id===id),id);
 const mqtt=f.find(n=>n.type==='mqtt-broker');assert.equal(mqtt.broker,'broker.hivemq.com');assert.equal(mqtt.usetls,false);
 assert.deepEqual(f.filter(n=>n.type==='mqtt in').map(n=>n.topic).sort(),['ack','status','telemetry'].map(t=>ROOT+'/'+t));
 assert.equal(f.find(n=>n.type==='mqtt out').retain,'false');assert.ok(f.some(n=>n.type==='file'));
});
