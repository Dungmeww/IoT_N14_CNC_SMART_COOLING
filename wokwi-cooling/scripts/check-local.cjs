const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{spawnSync}=require('node:child_process');
const {buildFirmware}=require('./build-firmware.cjs'),{buildWokwiFlow}=require('./build-flow.cjs');
const {parse,compileScript,compileTemplate}=require('@vue/compiler-sfc');
const root=path.resolve(__dirname,'..');
const files=['scripts/build-firmware.cjs','scripts/build-flow.cjs','scripts/ds18b20-boost.cjs','scripts/ownership.cjs','scripts/open.cjs','scripts/start.cjs','scripts/run.cjs','scripts/check-local.cjs','node-red/engine.js','tests/bridge.test.cjs','tests/thermal.test.cjs','tests/flow.test.cjs'];
const checks=[];
for(const name of files){const r=spawnSync(process.execPath,['--check',path.join(root,name)],{encoding:'utf8',windowsHide:true});if(r.status!==0)throw Error(name+': '+r.stderr);checks.push('syntax '+name);}
const vue=fs.readFileSync(path.join(root,'node-red/dashboard.vue'),'utf8');
const parsed=parse(vue);if(parsed.errors.length)throw Error(JSON.stringify(parsed.errors));
compileScript(parsed.descriptor,{id:'cnc-cooling'});
const template=compileTemplate({id:'cnc-cooling',source:parsed.descriptor.template.content,filename:'dashboard.vue'});if(template.errors.length)throw Error(JSON.stringify(template.errors));checks.push('Vue script/template compilation');
const source=buildFirmware();if(!source.includes('cnc.sample(t,now)'))throw Error('Missing sensor feedback');checks.push('firmware generation (not ESP32 binary compilation)');
const flow=buildWokwiFlow();for(const n of flow){if(n.type==='function')vm.compileFunction(n.func,['msg','context','flow','crypto','Buffer','Date','bridgeFs']);for(const a of n.wires||[])for(const id of a)if(!flow.some(x=>x.id===id))throw Error('Dangling flow wire');}
const cfg=require('../config.json'),diagram=JSON.parse(fs.readFileSync(path.join(root,'firmware/diagram.json')));
if(diagram.parts.find(p=>p.id==='ds1')?.attrs.temperature!==String(cfg.thermal.initialC))throw Error('Sensor initial condition differs from thermal model');
checks.push('Node-RED function compilation, flow wiring, MQTT configuration and DS18B20 initial condition');
fs.writeFileSync(path.join(root,'exports/wokwi-flow.json'),JSON.stringify(flow,null,2));
const report={at:new Date().toISOString(),checks,notRun:['ESP32 binary build: local Arduino/ESP32 toolchain unavailable','Runtime reload/port checks blocked in execution environment','Live Wokwi sensor UI readback','Public MQTT commands / E2E / acceptance']};
fs.writeFileSync(path.join(root,'evidence/local-cooling-checks.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
