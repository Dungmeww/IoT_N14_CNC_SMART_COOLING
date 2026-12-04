const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
// Execute the exact equation extracted from the C++ source. This checks numerical
// behavior locally; it is explicitly NOT an ESP32 toolchain build.
const header=fs.readFileSync(path.join(__dirname,'../firmware/thermal-model.h'),'utf8');
const equation=header.match(/const float k=[\s\S]*?chipTemperature=([^;]+);/)[0]
 .replace(/const float /g,'const ').replace(/\(float\)/g,'').replace(/(\d(?:[\d.]*))f\b/g,'$1').replace(/expf\(/g,'Math.exp(');
const step=new Function('chipTemperature','pwmRaw','seconds','ambientTemperature','heatWatts','capacityJPerC','passiveWPerC','fanWPerC',equation+'return chipTemperature;');
const thermal=require('../config.json').thermal;
const model=(t,p,dt,q=50)=>dt<=0?t:step(t,p,dt,thermal.ambientC,q,thermal.capacityJPerC,thermal.passiveWPerC,thermal.fanWPerC);
test('thermal equation responds to actual PWM, elapsed time, load and ambient equilibrium',()=>{
 const low=model(45,77,1),boost=model(45,255,1);assert.ok(boost<low);assert.ok(boost<45);assert.ok(model(45,255,2)<boost);
 assert.equal(model(45,255,0),45);assert.ok(model(45,255,1,225)>45);assert.ok(model(45,255,1,5)<boost);
 assert.ok(Math.abs(model(model(45,255,0.4),255,0.6)-boost)<1e-10);
 assert.ok(Math.abs((45-boost)-1)>0.1,'no fixed -1C/sec decrement');assert.ok(model(45,255,1e-6)>44.999);
});
test('firmware integrates only one model, samples DS18B20 exclusively, preserves controller and dedup',()=>{
 const {buildFirmware}=require('../scripts/build-firmware.cjs');const source=buildFirmware();
 assert.equal((source.match(/chip\.step\(/g)||[]).length,1);assert.ok(source.includes('if(sensorDriveModel) chip.step(cnc.duty,'));
 assert.ok(source.includes('cnc.sample(t,now)'));assert.ok(!source.includes('cnc.sample(controlSource'));
 assert.ok(source.includes('chip.chipTemperature=dsTemperature'));assert.ok(source.includes('if(!duplicate)'));
 assert.ok(source.includes('last_command_id'));assert.ok(source.includes('sensor_drive'));
});
