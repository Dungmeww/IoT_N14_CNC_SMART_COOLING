import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {Controller} from '../backend/controller.js';
import {ThermalPlant} from '../backend/thermal.js';
import {control,config} from '../backend/config.js';
import {validateTelemetry} from '../backend/protocol.js';
import {buildSimulationFlow} from '../scripts/build-flow.js';

test('AUTO uses legacy 40/50/60°C -> 30/70/100%, round to 8 bits',()=>{
  for(const [t,p] of [[20,30],[40,30],[45,50],[50,70],[55,85],[59,97]]){
    const c=new Controller();c.sample(t,1000);assert.equal(c.snapshot(1000).pwm_raw,Math.round(p*255/100));
  }
});
test('BOOST 10s, duplicate ID cannot extend, AUTO cancels, low temperature BOOST',()=>{
  const c=new Controller();c.sample(25,0);const before=c.snapshot(0);assert.equal(before.pwm_raw,77);
  c.command({id:'a',duration:10},'BOOST',0);assert.equal(c.snapshot(0).pwm_raw,255);
  assert.equal(c.command({id:'a',duration:10},'BOOST',5000).duplicate,true);assert.equal(c.boostUntil,10000);
  c.sample(25,9999);assert.equal(c.snapshot(9999).state,'BOOST');assert.equal(c.snapshot(10000).state,'AUTO');
  c.command({id:'b',duration:10},'BOOST',10000);c.command({id:'c'},'AUTO',10001);assert.equal(c.snapshot(10001).state,'AUTO');
  assert.throws(()=>c.command({id:'x',duration:121},'BOOST',0));
});
test('OVERHEAT 60/57 hysteresis and SENSOR_FAULT have priority; stale sensor',()=>{
  const c=new Controller();c.command({id:'b',duration:10},'BOOST',0);
  c.sample(60,0);assert.equal(c.snapshot(0).state,'OVERHEAT');assert.equal(c.snapshot(0).pwm_raw,255);
  c.sample(58,1);assert.equal(c.snapshot(1).state,'OVERHEAT');
  c.sample(-127,2);assert.equal(c.snapshot(2).state,'SENSOR_FAULT');assert.equal(c.snapshot(2).temperature,null);
  c.sample(57,3);assert.equal(c.snapshot(3).state,'BOOST');assert.equal(c.snapshot(2503).state,'SENSOR_FAULT');
  for(const t of [NaN,Infinity,null,'50',-127,126,-56]){c.sample(t,3000);assert.equal(c.snapshot(3000).pwm_raw,255);assert.equal(c.snapshot(3000).sensor_ok,false);}
});
test('thermal energy balance: no temperature jump from BOOST; cools for default load',()=>{
  const p=new ThermalPlant();const c=new Controller();c.sample(p.temperature,0);
  const initial=p.temperature;
  for(let i=0;i<20;i++){p.step(c.snapshot(i*250).pwm_raw,.25);c.sample(p.temperature,i*250);}
  assert.ok(p.temperature>initial,'temperature rises before BOOST');
  const before=p.temperature;c.command({id:'b',duration:10},'BOOST',5000);assert.equal(p.temperature,before);
  for(let i=0;i<40;i++)p.step(255,.25);
  assert.ok(p.temperature<before-2,'cooling over ten seconds');
  const after=p.temperature;for(let i=0;i<20;i++){c.sample(p.temperature,15000+i*250);p.step(c.snapshot(15000+i*250).pwm_raw,.25);}
  assert.ok(p.temperature>after,'warming toward AUTO equilibrium after BOOST');
});
test('large heat source can overwhelm BOOST; exact integration independent of step subdivision',()=>{
  const a=new ThermalPlant({initialC:50,heatWatts:1000}),b=new ThermalPlant({initialC:50,heatWatts:1000});
  a.step(255,10);for(let i=0;i<100;i++)b.step(255,.1);assert.ok(a.temperature>50);assert.ok(Math.abs(a.temperature-b.temperature)<1e-9);
  const p=new ThermalPlant({initialC:20,ambientC:25,heatWatts:0});p.step(255,10);assert.ok(p.temperature>20 && p.temperature<25);
  assert.throws(()=>p.configure({heatWatts:-1}));assert.throws(()=>p.configure({sensorFault:'false'}));
  p.configure({speed:2,ambientC:30,heatWatts:80,sensorFault:true});assert.equal(p.settings.speed,2);
});
test('protocol refuses simulated source presented as REAL and malformed PWM',()=>{
  const c=new Controller();c.sample(45,1000);
  const d={...c.snapshot(1000),schema:1,device_id:'smart-cooling-sim',source:'SIMULATION',boot_id:'boot',seq:1,uptime_ms:1000};
  assert.equal(validateTelemetry(d,'smart-cooling-sim','SIMULATION'),d);
  assert.throws(()=>validateTelemetry(d,'smart-cooling-sim','REAL'));
  assert.throws(()=>validateTelemetry({...d,pwm:100},'smart-cooling-sim','SIMULATION'));
});
test('simulation flow is separate, preserves legacy engine rules, requires source label, has no broken wire',()=>{
  const f=buildSimulationFlow(config());
  for(const n of f){assert.ok(n.id.startsWith('sim_'));for(const p of n.wires||[])for(const id of p)assert.ok(f.some(v=>v.id===id),id);}
  const engine=f.find(n=>n.id==='sim_n14_engine');vm.compileFunction(engine.func,['msg','context','flow','crypto','Buffer','Date']);
  assert.ok(engine.func.includes("d.source !== 'SIMULATION'"));assert.ok(engine.func.includes('d.temperature >= 60'));assert.ok(engine.func.includes('d.temperature <= 57'));
  assert.equal(control.boostSeconds,10);assert.equal(control.sensorTimeoutMs,2500);
  const original=fs.readFileSync(new URL('../docs/original-wokwi.ino',import.meta.url),'utf8');
  assert.ok(original.includes('t>=60'));assert.ok(original.includes('t<=57'));assert.ok(original.includes('now-lastSample>=2500'));
  assert.notEqual(config().realRoot,config().simRoot);
});
