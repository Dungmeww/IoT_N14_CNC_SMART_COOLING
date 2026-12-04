// Focused live diagnostic: actual Wokwi simulation + public HiveMQ, no synthetic device frames.
// All diagram/source changes are unsaved editor edits in the existing FINAL project.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const mqtt=require('mqtt'),{chromium}=require('playwright');
const cfg=require('../config.json'),root=path.resolve(__dirname,'..');
const {loadWorkspaceFiles,readCloudFiles,serialPanel}=require('../scripts/session-files.cjs');
const dir=path.join(root,'evidence','sensorfault-reboot-'+Date.now());fs.mkdirSync(dir,{recursive:true});
const report={started:new Date().toISOString(),projectUrl:cfg.finalProjectUrl,source:'Actual Wokwi simulation + public HiveMQ; no synthetic telemetry; unsaved editor changes only',checks:[],messages:[],networkSerial:[],directory:dir};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn,label,timeout=120000){const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return true;await pause(100);}report.timeouts??=[];report.timeouts.push(label);return false;}
let browser,page,client,simulationStarted=false,serialSeen=new Set(),serialSnapshots=[];
const serial=async()=>serialPanel(page).innerText().catch(()=> '');
async function captureSerial(phase){
 const text=await serial();
 const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 for(const line of lines){
  if(/^\[(WIFI|MQTT|TELEMETRY|BOOT)\]/.test(line)&&!serialSeen.has(phase+'|'+line)){
   serialSeen.add(phase+'|'+line);report.networkSerial.push({phase,at:new Date().toISOString(),line});
  }
 }
 serialSnapshots.push({phase,at:new Date().toISOString(),text:text.slice(-5000)});
}
const latest=()=>report.messages.filter(m=>m.topic===cfg.topicRoot+'/telemetry'&&!m.retain&&m.payload.source==='WOKWI').at(-1)?.payload;
async function start(){await page.getByRole('button',{name:'Start the simulation',exact:true}).click();simulationStarted=true;}
async function stop(){if(!simulationStarted)return;await page.getByRole('button',{name:'Stop the simulation',exact:true}).click({timeout:10000});await page.getByRole('button',{name:'Start the simulation',exact:true}).waitFor({timeout:20000});simulationStarted=false;}
async function observe(phase,condition,timeout){const end=Date.now()+timeout;let next=Date.now();while(Date.now()<end){await captureSerial(phase);if(condition())return true;if(Date.now()>=next){console.log(`Waiting ${phase}: ${report.messages.length} MQTT messages, boot=${latest()?.boot_id||'none'}, serial network lines=${report.networkSerial.filter(x=>x.phase===phase).length}`);next=Date.now()+15000;}await pause(500);}return false;}
(async()=>{try{
 client=mqtt.connect(`mqtt://${cfg.broker}:${cfg.brokerPort}`,{clientId:'n14-sensorfault-diag-'+Date.now(),reconnectPeriod:1000,connectTimeout:12000});
 client.on('error',e=>{report.mqttClientError={code:e.code,message:e.message};});
 client.on('message',(topic,b,packet)=>{try{report.messages.push({at:Date.now(),topic,retain:packet.retain,payload:JSON.parse(b)});}catch(e){report.invalidMessages=(report.invalidMessages||0)+1;}});
 await new Promise((resolve,reject)=>{client.once('connect',resolve);client.once('error',reject);});
 await client.subscribeAsync(cfg.topicRoot+'/#',{qos:1});report.checks.push('PASS HiveMQ test subscriber connected before Wokwi start');
 await pause(4000);
 const otherTelemetry=report.messages.find(m=>m.topic===cfg.topicRoot+'/telemetry'&&!m.retain&&m.payload.source==='WOKWI');
 if(otherTelemetry)throw Error('Refusing to start a second simulator: a Wokwi publisher is already active on the FINAL MQTT topic');
 report.checks.push('PASS no other Wokwi publisher active on the FINAL MQTT topic before starting');

 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:process.env.WOKWI_HEADLESS==='1'});
 page=await browser.newPage({viewport:{width:1500,height:1100}});page.setDefaultTimeout(30000);
 await page.goto(cfg.finalProjectUrl,{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForFunction(()=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith('sketch.ino')),null,{timeout:60000});
 const cloud=await readCloudFiles(page),known=JSON.parse(fs.readFileSync(path.join(root,'cloud-final.json'),'utf8'));
 assert.equal(page.url().split('?')[0],known.projectUrl);assert.deepEqual(cloud.map(({name,sha256})=>({name,sha256})),known.sourceFiles.map(({name,sha256})=>({name,sha256})),'Refuse local edits if saved Cloud baseline changed');
 report.cloudFilesBefore=cloud;report.checks.push('PASS exact FINAL project URL and saved Cloud baseline hashes checked before unsaved test edits');
 const stopButton=page.getByRole('button',{name:'Stop the simulation',exact:true});if(await stopButton.count())await stopButton.click();
 await loadWorkspaceFiles(page);await start();
 const healthy=await observe('healthy-start',()=>Boolean(latest()?.sensor_ok&&latest()?.temperature===25),180000);
 assert.ok(healthy,'No MQTT telemetry from healthy Wokwi boot');
 report.healthyBoot=latest().boot_id;report.checks.push('PASS healthy ESP32 boot publishes actual SENSOR telemetry to HiveMQ');

 await stop();
 const faultDiagram=JSON.parse(fs.readFileSync(path.join(root,'firmware/diagram.json'),'utf8'));
 const wires=faultDiagram.connections.filter(c=>c.some(p=>typeof p==='string'&&(p.startsWith('ds1:')||p.startsWith('pullup:'))));
 assert.equal(wires.length,5,'Expected all five sensor/pull-up links for fault injection');
 faultDiagram.connections=faultDiagram.connections.filter(c=>!c.some(p=>typeof p==='string'&&(p.startsWith('ds1:')||p.startsWith('pullup:'))));
 report.sensorFaultInjection={method:'remove the five DS18B20/pull-up wires in the unsaved diagram, stop/start the actual Wokwi simulation',connectionsRemoved:wires.length};
 await loadWorkspaceFiles(page,{overrides:{'diagram.json':JSON.stringify(faultDiagram,null,2)+'\n'}});await start();
 const fault=await observe('sensor-fault-boot',()=>{const p=latest();return Boolean(p&&p.boot_id!==report.healthyBoot&&p.sensor_ok===false&&p.ds18b20_ok===false&&p.state==='SENSOR_FAULT'&&p.pwm_raw===255);},120000);
 if(fault){report.sensorFaultBoot=latest().boot_id;report.sensorFaultTelemetry={...latest()};report.checks.push('PASS reboot with disconnected DS18B20 publishes SENSOR_FAULT/PWM255 telemetry to HiveMQ');}
 else report.diagnosis='Wokwi serial and broker events captured through 120s timeout after sensor-fault boot';
 report.sensorFaultSerialTail=(await serial()).slice(-12000);
 report.sensorFaultSerialEvidence={
  state:(report.sensorFaultSerialTail.match(/state=SENSOR_FAULT/g)||[]).length>0,
  faultTone650:report.sensorFaultSerialTail.includes('pattern=SENSOR_FAULT tone=650Hz'),
  faultTone1300:report.sensorFaultSerialTail.includes('pattern=SENSOR_FAULT tone=1300Hz'),
  wifiConnected:report.networkSerial.some(x=>x.phase==='sensor-fault-boot'&&x.line.startsWith('[WIFI] Connected')),
  mqttConnected:report.networkSerial.some(x=>x.phase==='sensor-fault-boot'&&x.line.startsWith('[MQTT] Connected')),
  telemetrySent:report.networkSerial.some(x=>x.phase==='sensor-fault-boot'&&x.line.startsWith('[TELEMETRY] Sent'))
 };
 report.sensorFaultSerialEvidence.reconnectAttempts=report.networkSerial.filter(x=>x.phase==='sensor-fault-boot'&&x.line.includes('[WIFI] Reconnect attempt=')).length;
 if(report.sensorFaultSerialEvidence.state&&report.sensorFaultSerialEvidence.faultTone650&&report.sensorFaultSerialEvidence.faultTone1300)
  report.checks.push('PASS SENSOR_FAULT state and distinct 650/1300Hz tones confirmed in Wokwi serial');
 if(!fault){
  const e=report.sensorFaultSerialEvidence;
  report.diagnosis=!e.wifiConnected
   ? `No MQTT telemetry because the ESP32 did not associate with Wokwi Wi-Fi during the 120s fault boot (${e.reconnectAttempts} reconnect attempt(s)); no MQTT connect/publish or Node-RED request occurred.`
   : !e.mqttConnected
    ? 'Wi-Fi associated, but the ESP32 did not establish MQTT during the 120s fault boot.'
    : !e.telemetrySent
     ? 'Wi-Fi and MQTT connected, but the firmware did not report telemetry publishes during the 120s fault boot.'
     : 'Firmware reported telemetry publishes, but the test subscriber did not receive them during the 120s fault boot.';
 }
 await page.screenshot({path:path.join(dir,'sensor-fault-snapshot.png'),fullPage:true}).catch(()=>{});

 await stop();await loadWorkspaceFiles(page);await start();
 const restored=await observe('restored-sensor-boot',()=>{const p=latest();return Boolean(p&&p.boot_id!==report.healthyBoot&&p.sensor_ok===true&&p.temperature===25&&p.state==='AUTO'&&p.pwm_raw===77);},180000);
 if(restored){report.restoredBoot=latest().boot_id;report.restoredTelemetry={...latest()};report.checks.push('PASS restored wiring and reboot publishes healthy SENSOR/AUTO/PWM77 telemetry to HiveMQ');}
 else report.diagnosis+='; after restoring the sensor, healthy telemetry also did not return within 180s';
 report.restoredSerialTail=(await serial()).slice(-12000);
 // Read saved Cloud source in a fresh page; the current editor models intentionally hold unsaved test files.
 await stop();
 await page.close();page=await browser.newPage({viewport:{width:1500,height:1100}});page.setDefaultTimeout(30000);
 await page.goto(cfg.finalProjectUrl,{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForFunction(()=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith('sketch.ino')),null,{timeout:60000});
 report.cloudFilesAfter=await readCloudFiles(page);assert.deepEqual(report.cloudFilesAfter,report.cloudFilesBefore,'Fresh Cloud page must retain the saved baseline source');
 report.checks.push('PASS saved Cloud files unchanged by diagnostic');
 report.result=fault&&restored?'PASS':'INCOMPLETE';
}catch(e){report.result='INCOMPLETE';report.error=e.stack;process.exitCode=1;console.error(e.stack);if(page){report.body=(await page.locator('body').innerText().catch(()=>'' )).slice(-12000);}}
finally{
 try{await captureSerial('cleanup');await stop();}catch(e){report.cleanupError=e.message;report.result='INCOMPLETE';process.exitCode=1;}
 if(browser)await browser.close().catch(()=>{});if(client)await client.endAsync(true).catch(()=>{});
 report.ended=new Date().toISOString();fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(dir,'serial-snapshots.json'),JSON.stringify(serialSnapshots,null,2));
 console.log(JSON.stringify({...report,serialSnapshots:`${serialSnapshots.length} snapshots in ${path.join(dir,'serial-snapshots.json')}`},null,2));
}})();
