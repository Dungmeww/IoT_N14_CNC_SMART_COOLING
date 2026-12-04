const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),{EventEmitter}=require('node:events');
const {AcceptanceRecorder}=require('../scripts/acceptance-recorder.cjs');
const fixture=(seq,extra={})=>({schema:1,source:'WOKWI',firmware_revision:'ds-loop-v1',device_id:'unit-device',boot_id:'unit-boot',seq,uptime_ms:seq*1000,chip_temperature:46,pwm_raw:128,heat_watts:50,state:'AUTO',mode:'AUTO',sensor_drive:'MODEL',control_source:'SENSOR',temperature_source:'DS18B20_WOKWI',sensor_ok:true,ds18b20_ok:true,temperature:45,ds18b20_temperature:45,boost_remaining_ms:0,...extra});
function setup(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cnc-recorder-unit-')),csv=path.join(dir,'unit.csv');let now=10000;
 const rec=new AcceptanceRecorder({dir,csv,deviceId:'unit-device',now:()=>now});
 return {dir,csv,rec,advance:ms=>now+=ms,send:(d,packet)=>rec.packet('unit/telemetry',Buffer.from(JSON.stringify(d)),packet),cleanup:()=>{assert.ok(path.resolve(dir).startsWith(path.resolve(os.tmpdir())+path.sep+'cnc-recorder-unit-'));for(const name of fs.readdirSync(dir))fs.unlinkSync(path.join(dir,name));fs.rmdirSync(dir);}};
}
test('recorder never treats retained, wrong-device, null or inconsistent sensor packets as fresh evidence',()=>{
 const h=setup();try{h.send(fixture(1),{retain:true});h.send(fixture(1,{device_id:'other'}));h.send(null);h.send(fixture(1,{temperature:99}));assert.equal(h.rec.fresh(),false);assert.equal(fs.readFileSync(h.csv,'utf8').trim().split('\n').length,1);h.send(fixture(1));assert.equal(h.rec.fresh(),true);h.advance(5000);assert.equal(h.rec.fresh(),false);}finally{h.cleanup();}
});
test('CSV preserves actual values, deduplicates boot+seq across restarts and rejects late old boots',()=>{
 const h=setup();try{h.send(fixture(1));h.send(fixture(1));h.send(fixture(2));h.send(fixture(1,{boot_id:'unit-next'}));h.send(fixture(3));assert.equal(h.rec.latest.boot_id,'unit-next');const before=fs.readFileSync(h.csv,'utf8');const second=new AcceptanceRecorder({dir:h.dir,csv:h.csv,deviceId:'unit-device'});second.packet('unit/telemetry',Buffer.from(JSON.stringify(fixture(1,{boot_id:'unit-next'}))));assert.equal(fs.readFileSync(h.csv,'utf8'),before);assert.equal(before.trim().split('\n').length,4);assert.ok(before.includes('unit-boot,1,1000,45,46,128,AUTO,0,50'));}finally{h.cleanup();}
});
test('real fault frames retain empty sensor cells; no zero or model substituted for missing DS',()=>{
 const h=setup();try{h.send(fixture(1,{sensor_ok:false,ds18b20_ok:false,temperature:null,ds18b20_temperature:null,state:'SENSOR_FAULT',pwm_raw:255}));assert.equal(h.rec.frames.length,1);assert.ok(fs.readFileSync(h.csv,'utf8').includes('1000,,46,255,SENSOR_FAULT'));h.send(fixture(2,{sensor_ok:false,temperature:null,state:'SENSOR_FAULT',pwm_raw:255}));assert.equal(h.rec.frames.length,2);assert.ok(fs.readFileSync(h.csv,'utf8').includes('2000,45,46,255,SENSOR_FAULT'));}finally{h.cleanup();}
});
test('only the boot verified from managed local Serial can append runtime CSV',()=>{
 const h=setup();try{h.rec.expectedBoot='unit-boot';h.send(fixture(1,{boot_id:'unverified'}));assert.equal(h.rec.frames.length,0);h.send(fixture(1));assert.equal(h.rec.frames.length,1);h.rec.expectedBoot='unit-next';h.send(fixture(2));assert.equal(h.rec.frames.length,1);h.send(fixture(1,{boot_id:'unit-next'}));assert.equal(h.rec.latest.boot_id,'unit-next');}finally{h.cleanup();}
});
test('launcher starts one Node-RED then one Wokwi and forwards opt-in test flag only when requested',()=>{
 const code=fs.readFileSync(path.join(__dirname,'../scripts/run.cjs'),'utf8');
 for(const flags of [[],['--manual'],['--acceptance','--unknown'],['--acceptance-stale'],['--acceptance-stability']]){
  const calls=[],children=[];const fork=(file,args)=>{calls.push({file,args});const c=new EventEmitter();children.push(c);return c;};
  vm.compileFunction(code,['require','process','console','__dirname'])(n=>n==='node:child_process'?{fork}:path,{argv:['node','run.cjs',...flags],on:()=>{}},{log:()=>{}},path.resolve(__dirname,'../scripts'));
  assert.equal(calls.length,1);children[0].emit('message','ready');assert.equal(calls.length,2);assert.ok(calls[1].file.endsWith('open.cjs'));assert.deepEqual(calls[1].args,flags.filter(f=>f!=='--unknown'));
 }
});
