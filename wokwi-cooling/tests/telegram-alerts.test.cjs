'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {buildWokwiFlow}=require('../scripts/build-flow.cjs');
const code=fs.readFileSync(path.join(__dirname,'../node-red/telegram-alerts.js'),'utf8');
function harness({statusCode=200,requestThrows=false}={}){
 let now=100000,cache={},sent=[],statuses=[];
 const https={request:(options,callback)=>{
   if(requestThrows)throw Error('network failure');
   const req={on(){return req;},end(body){sent.push({options,body:JSON.parse(body)});callback({statusCode,resume(){}});},destroy(){}};
   return req;
 }};
 const fn=vm.compileFunction(code,['msg','context','env','node','telegramHttps','Buffer','Date']);
 const context={get:k=>cache[k],set:(k,v)=>cache[k]=v};
 const date=class extends Date{static now(){return now;}};
 const run=view=>fn({payload:view},context,{get:()=> 'unit-test-token'},
   {status:v=>statuses.push(v)},https,Buffer,date);
 const view=(extra={})=>({online:true,connection:'ONLINE',boot_id:'boot1',last_valid:'2026-01-01T00:00:01Z',age_ms:100,stale_ms:5000,ds18b20_ok:true,ds18b20_temperature:45,commands:[],...extra});
 return {run,view,sent,statuses,advance:ms=>now+=ms};
}
test('Local branch is separate; HiveMQ flow and MQTT command wire stay intact',()=>{
 const old=buildWokwiFlow(),local=buildWokwiFlow({telegramAlerts:true});
 assert.equal(old.some(n=>n.id==='wokwi_telegram_alerts'),false);
 assert.equal(local.length,old.length+2);
 const a=local.find(n=>n.id==='wokwi_n14_engine'),b=old.find(n=>n.id==='wokwi_n14_engine');
 assert.deepEqual(a.wires[1],b.wires[1]);assert.deepEqual(a.wires[2],b.wires[2]);
 assert.deepEqual(a.wires[0],b.wires[0].concat('wokwi_telegram_alerts','wokwi_telegram_control'));
 assert.equal(local.find(n=>n.id==='wokwi_telegram_alerts').wires[0].length,0);
 assert.equal(JSON.stringify(local).includes('TELEGRAM_BOT_TOKEN='),false);
});
test('high DS18B20 alerts at 60 once; recovery at 57; stale or invalid readings ignored',()=>{
 const h=harness();h.run(h.view({ds18b20_temperature:59.99}));assert.equal(h.sent.length,0);
 h.run(h.view({ds18b20_temperature:60}));
 assert.equal(h.sent.length,1);assert.match(h.sent[0].body.text,/60\.0/);
 h.run(h.view({ds18b20_temperature:65}));h.run(h.view({ds18b20_temperature:57.01}));
 assert.equal(h.sent.length,1);
 h.run(h.view({online:false,connection:'STALE',age_ms:5001,ds18b20_temperature:56}));
 assert.equal(h.sent.length,2);assert.match(h.sent[1].body.text,/mất kết nối/);
 h.run(h.view({ds18b20_ok:false,ds18b20_temperature:56}));assert.equal(h.sent.length,2);
 h.run(h.view({ds18b20_temperature:57}));assert.equal(h.sent.length,3);assert.match(h.sent[2].body.text,/bình thường/);
 h.run(h.view({ds18b20_temperature:57}));assert.equal(h.sent.length,3);
});
test('invalid/stale high values ignored; new hot episode respects cooldown',()=>{
 const h=harness();h.run(h.view({ds18b20_temperature:60,ds18b20_ok:false}));
 h.run(h.view({ds18b20_temperature:60,age_ms:5000}));assert.equal(h.sent.length,0);
 h.run(h.view({ds18b20_temperature:60}));h.run(h.view({ds18b20_temperature:57}));assert.equal(h.sent.length,2);
 h.run(h.view({ds18b20_temperature:60}));assert.equal(h.sent.length,2);
 h.run(h.view({ds18b20_temperature:57}));h.advance(60000);
 h.run(h.view({ds18b20_temperature:60}));assert.equal(h.sent.length,4);
});
test('LWT and stale timeout share one outage; recovery needs two fresh samples',()=>{
 const h=harness();h.run(h.view());
 h.run(h.view({online:false,connection:'DEVICE_OFFLINE'}));
 h.run(h.view({online:false,connection:'STALE',age_ms:6000}));
 assert.equal(h.sent.length,1);
 h.run(h.view({last_valid:'2026-01-01T00:00:02Z'}));assert.equal(h.sent.length,1);
 h.run(h.view({last_valid:'2026-01-01T00:00:02Z'}));assert.equal(h.sent.length,1);
 h.run(h.view({last_valid:'2026-01-01T00:00:03Z'}));assert.equal(h.sent.length,2);
 assert.match(h.sent[1].body.text,/kết nối lại ổn định/);
});
test('BOOST needs accepted ACK for same UUID and Boot; pending and duplicates ignored',()=>{
 const h=harness();const c={id:'12345678-abcd',action:'BOOST',status:'WAITING',boot:'boot1',expected:{duration:10}};
 h.run(h.view({commands:[c]}));assert.equal(h.sent.length,0);
 c.status='ACCEPTED';c.ackAt=100000;c.ack={id:c.id,boot_id:'boot2',accepted:true,duplicate:false};
 h.run(h.view({commands:[c]}));assert.equal(h.sent.length,0);
 c.ack.boot_id='boot1';h.run(h.view({commands:[c]}));
 assert.equal(h.sent.length,1);assert.match(h.sent[0].body.text,/BOOST10/);
 h.run(h.view({commands:[c]}));assert.equal(h.sent.length,1);
 const other={...c,id:'12345678-efgh',expected:{duration:60},ack:{id:'12345678-efgh',boot_id:'boot1',accepted:true,duplicate:true}};
 h.run(h.view({commands:[other]}));assert.equal(h.sent.length,1);
 other.ack.duplicate=false;h.run(h.view({commands:[other]}));assert.equal(h.sent.length,2);assert.match(h.sent[1].body.text,/BOOST60/);
});
test('Telegram API errors stay inside notification branch',()=>{
 const a=harness({statusCode:401});assert.equal(a.run(a.view({ds18b20_temperature:70})),null);
 assert.equal(a.statuses.at(-1).text,'Telegram API error');
 const b=harness({requestThrows:true});assert.equal(b.run(b.view({ds18b20_temperature:70})),null);
 assert.equal(b.statuses.at(-1).text,'Telegram request error');
});
