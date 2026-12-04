// Read-only Cloud source acceptance: never uploads or replaces any project file.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),mqtt=require('mqtt'),{chromium}=require('playwright');
const cfg=require('../config.json'),{readCloudFiles,verifySerial}=require('../scripts/session-files.cjs'),{buildWokwiFlow}=require('../scripts/build-flow.cjs');
const primary=process.argv.includes('--primary');
const {temperatureSlider}=require('../scripts/ds18b20-boost.cjs');
const projectUrl=process.argv.find(arg=>/^https:\/\//.test(arg))||(primary?cfg.finalProjectUrl:null);
if(!projectUrl||!/^https:\/\/wokwi\.com\/projects\/\d+$/.test(projectUrl)||projectUrl!==cfg.finalProjectUrl)throw Error('Only the configured existing Wokwi FINAL project URL is accepted');
const root=path.resolve(__dirname,'..'),workspace=path.dirname(root),dir=path.join(root,'evidence','cloud-final-'+Date.now());fs.mkdirSync(dir,{recursive:true});
const accepted=JSON.parse(fs.readFileSync(path.join(root,'evidence/latest-live.json'),'utf8'));
assert.equal(accepted.result,'PASS');
const expected=accepted.loadedFiles.map(({name,sha256})=>({name,sha256}));
const report={source:'SAVED WOKWI CLOUD FILES ONLY; fresh Chrome contexts, public HiveMQ and real Node-RED; no source injection or synthetic telemetry',primary,projectUrl,started:new Date().toISOString(),directory:dir,checks:[],messages:[]};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label,timeout=30000){const end=Date.now()+timeout;let next=Date.now()+15000;while(Date.now()<end){if(await fn())return;if(Date.now()>next){console.log('Waiting: '+label);next=Date.now()+15000;}await wait(200);}throw Error('Timeout: '+label);}
async function freePort(){const s=net.createServer();await new Promise((r,j)=>{s.once('error',j);s.listen(0,'127.0.0.1',r)});const p=s.address().port;await new Promise(r=>s.close(r));return p;}
let client,browser,wokwi,dash,child,redLog='';
const last=()=>report.messages.filter(m=>m.topic===cfg.topicRoot+'/telemetry'&&!m.retain&&m.payload.source==='WOKWI').at(-1)?.payload;
async function setSensorTemperature(value){
 const slider=await temperatureSlider(wokwi),step=await slider.evaluate(e=>Number(e.step)),current=Number(await slider.inputValue());
 const count=Math.round(Math.abs(value-current)/step);assert.ok(count<=2000);
 for(let i=0;i<count;i++)await slider.press(value>current?'ArrowRight':'ArrowLeft');
 await until(()=>last()?.control_source==='SENSOR'&&Math.abs(last()?.temperature-value)<0.15,`Cloud DS18B20 ${value}C`);
}
const buzzerLines=async()=> (await wokwi.locator('[class*="serial-monitor_serialMonitor"]').first().innerText()).split(/\r?\n/).filter(line=>line.includes('[BUZZER]'));
async function waitForBuzzerEvent(pattern,frequency,label,after=0){
 await until(async()=> (await buzzerLines()).slice(after).some(line=>line.includes(`pattern=${pattern} tone=${frequency}Hz`)),label);
}
async function waitForBuzzerQuiet(label){
 await until(async()=> ((await buzzerLines()).at(-1)||'').includes('pattern=OFF tone=0Hz'),label);
}
async function readAndVerify(){
 await wokwi.goto(projectUrl,{waitUntil:'domcontentloaded',timeout:60000});
 await wokwi.waitForFunction(()=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith('sketch.ino')),null,{timeout:60000});
 assert.ok((await wokwi.title()).includes(cfg.finalProjectTitle||'N14 – CNC Smart Cooling – FINAL'));
 const files=await readCloudFiles(wokwi);assert.deepEqual(files.map(({name,sha256})=>({name,sha256})),expected);
 return files;
}
async function action(button,value,suffix){
 const offset=report.messages.length;
 if(value)await dash.getByTestId(button).selectOption(value);else await dash.getByTestId(button).click();
 await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/cmd/'+suffix),'Cloud dashboard command');
 const command=report.messages.slice(offset).find(m=>m.topic===cfg.topicRoot+'/cmd/'+suffix);assert.equal(command.retain,false);
 await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/ack'&&m.payload.id===command.payload.id&&m.payload.boot_id===last().boot_id&&m.payload.accepted),'Cloud ESP32 command ACK');
 return command;
}
(async()=>{try{
 client=mqtt.connect(`mqtt://${cfg.broker}:${cfg.brokerPort}`,{clientId:'n14-cloud-check-'+Date.now(),reconnectPeriod:1000,connectTimeout:12000});
 client.on('error',e=>{report.mqttError={code:e.code,message:e.message,errors:e.errors?.map(x=>({code:x.code,address:x.address,port:x.port}))};});
 client.on('message',(topic,bytes,p)=>{try{report.messages.push({at:Date.now(),topic,retain:p.retain,payload:JSON.parse(bytes)});}catch{}});
 await new Promise((r,j)=>{client.once('connect',r);client.once('error',j)});await client.subscribeAsync(cfg.topicRoot+'/#',{qos:1});
 await wait(3000);if(report.messages.some(m=>m.topic===cfg.topicRoot+'/telemetry'&&!m.retain))throw Error('An existing Wokwi publisher is active; stop it before testing the Cloud project');
 const port=primary?Number(process.env.WOKWI_RED_PORT||cfg.nodeRedPort):await freePort();
 report.nodeRedUrl=`http://127.0.0.1:${port}`;
 if(primary){
  const res=await fetch(report.nodeRedUrl,{signal:AbortSignal.timeout(5000)});assert.equal(res.status,200);
 }else{
  fs.writeFileSync(path.join(dir,'flows.json'),JSON.stringify(buildWokwiFlow({logFile:path.join(dir,'history.jsonl')})));
  child=spawn(process.execPath,[path.join(workspace,'node_modules/node-red/red.js'),'-u',dir,'-s',path.join(root,'node-red/settings.cjs'),'-p',String(port)],{cwd:workspace,windowsHide:true});
  child.stdout.on('data',b=>redLog+=b);child.stderr.on('data',b=>redLog+=b);child.on('error',e=>redLog+=e.stack);
  await until(()=>redLog.includes('Started flows'),'Node-RED startup',60000);
 }
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:process.env.WOKWI_HEADLESS!=='0'});
 wokwi=await browser.newPage({viewport:{width:1500,height:1050}});
 report.firstCloudRead=await readAndVerify();report.checks.push('PASS new saved FINAL URL is public and its three Cloud file hashes match the accepted live firmware before any simulation');
 await wokwi.getByRole('button',{name:'Start the simulation',exact:true}).click();
 await until(()=>last()?.sensor_ok===true,'Cloud compile / ESP32 / real MQTT telemetry',300000);
 report.serial=await verifySerial(wokwi);assert.match(report.serial.text,/\[WIFI\] Connected/);assert.match(report.serial.text,/\[MQTT\] Connected/);
 assert.equal(last().temperature,25);assert.equal(last().control_source,'SENSOR');assert.equal(last().pwm_raw,77);
 report.checks.push('PASS saved Cloud firmware compiled, ESP32 booted, DS18B20 25C and Wi-Fi/MQTT connected without launcher injection');
 dash=await browser.newPage({viewport:{width:1500,height:1050}});await dash.goto(`http://127.0.0.1:${port}/dashboard/cnc`);
 await until(async()=>!await dash.getByTestId('boost').isDisabled(),'Cloud telemetry in Node-RED dashboard');
 const start={...last()};await until(()=>last().seq>=start.seq+3,'normal-load thermal warming');assert.ok(last().chip_temperature>start.chip_temperature);
 const before={...last()};await action('boost',null,'boost');await until(()=>last().mode==='BOOST'&&last().pwm_raw===255,'Cloud BOOST');
 const boostAt=last().uptime_ms;await until(()=>last().uptime_ms>=boostAt+3000,'Cloud thermal cooling during BOOST',45000);
 assert.ok(last().chip_temperature<before.chip_temperature);assert.equal(last().ds18b20_temperature,25);report.boostTrace={before,during:{...last()}};
 await action('auto',null,'mode');await until(()=>last().mode==='AUTO'&&last().pwm_raw===77,'Cloud AUTO');
 report.checks.push('PASS Cloud source -> HiveMQ -> Node-RED dashboard; BOOST/AUTO have device ACK, PWM effect and gradual thermal cooling with independent DS18B20');
 await action('control-source-select','THERMAL_SIM','simulation');await until(()=>last().control_source==='THERMAL_SIM'&&last().sensor_ok,'Cloud THERMAL_SIM');
 await until(async()=>await dash.getByTestId('control-source').innerText()==='THERMAL_SIM','Cloud active-source label');
 await action('cnc-load','HEAVY_LOAD','simulation');const initialModel=last().chip_temperature;
 await until(()=>last().state==='OVERHEAT'&&last().pwm_raw===255,'Cloud thermal OVERHEAT',90000);assert.ok(last().chip_temperature>initialModel);report.overheat={...last()};
 await action('cnc-load','IDLE','simulation');await until(()=>last().temperature<=57&&last().state==='AUTO','Cloud IDLE recovery',90000);report.idleRecovery={...last()};
 await action('control-source-select','SENSOR','simulation');await until(()=>last().control_source==='SENSOR'&&last().temperature===25,'Cloud SENSOR restored');
 report.checks.push('PASS saved thermal twin heats under HEAVY_LOAD into OVERHEAT/PWM255 and cools under IDLE through 57C; SENSOR remains DS18B20');
 await setSensorTemperature(45);assert.equal(last().state,'AUTO');await waitForBuzzerQuiet('Cloud buzzer off at 45C');
 let buzzerMark=(await buzzerLines()).length;
 await setSensorTemperature(55);await waitForBuzzerEvent('TEMP_WARN',2000,'Cloud periodic warning at 55C',buzzerMark);
 buzzerMark=(await buzzerLines()).length;
 await setSensorTemperature(60);assert.equal(last().state,'OVERHEAT');await waitForBuzzerEvent('OVERHEAT',2400,'Cloud overheat pattern at 60C',buzzerMark);
 buzzerMark=(await buzzerLines()).length;
 await setSensorTemperature(59);assert.equal(last().state,'OVERHEAT');await waitForBuzzerEvent('OVERHEAT',2400,'Cloud overheat latch at 59C',buzzerMark);
 buzzerMark=(await buzzerLines()).length;
 await setSensorTemperature(57);assert.equal(last().state,'AUTO');await waitForBuzzerEvent('TEMP_WARN',2000,'Cloud normal warning after latch releases at 57C',buzzerMark);
 await setSensorTemperature(45);assert.equal(last().state,'AUTO');await waitForBuzzerQuiet('Cloud buzzer stops after safe recovery');
 report.buzzerSerial=(await wokwi.locator('[class*="serial-monitor_serialMonitor"]').first().innerText()).split('\n').filter(line=>line.includes('[BUZZER]'));
 report.checks.push('PASS saved Cloud buzzer patterns: silent at 45C, short warning at 55C, OVERHEAT at 60/59C, latch release at 57C, silent again at 45C');
 await dash.screenshot({path:path.join(dir,'cloud-dashboard.png'),fullPage:true});
 const firstBoot=last().boot_id;await wokwi.getByRole('button',{name:'Stop the simulation',exact:true}).click();await wokwi.close();await wait(6500);
 wokwi=await browser.newPage({viewport:{width:1500,height:1050}});report.reopenedCloudRead=await readAndVerify();
 await wokwi.getByRole('button',{name:'Start the simulation',exact:true}).click();
 await until(()=>last()?.boot_id!==firstBoot&&last()?.temperature===25&&last()?.sensor_ok===true,'independent Cloud reopen / fresh ESP32 boot',180000);
 assert.equal(last().state,'AUTO');assert.equal(last().pwm_raw,77);
 report.checks.push('PASS closed project page, opened the URL in another fresh context, reverified all three hashes and ran the saved project again');
 await wokwi.screenshot({path:path.join(dir,'cloud-reopened-running.png'),fullPage:true});
 await wokwi.getByRole('button',{name:'Stop the simulation',exact:true}).click();await wait(6500);assert.equal(await dash.getByTestId('boost').isDisabled(),true);
 report.checks.push('PASS stopping the saved Cloud project hides stale telemetry and disables dashboard commands');report.result='PASS';
}catch(e){report.result='INCOMPLETE';report.error=e.stack;process.exitCode=1;console.error(e.stack);}
finally{
 if(wokwi&&!wokwi.isClosed())await wokwi.getByRole('button',{name:'Stop the simulation',exact:true}).click({timeout:3000}).catch(()=>{});
 if(browser)await browser.close();if(client)await client.endAsync(true);if(child)child.kill();
 report.ended=new Date().toISOString();fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(dir,'node-red.log'),redLog);
 fs.writeFileSync(path.join(root,primary?'evidence/latest-primary-cloud.json':'evidence/latest-cloud-final.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,messages:report.messages.length},null,2));
}})().catch(e=>{console.error(e);process.exitCode=1;});
