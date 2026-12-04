// Dashboard MANUAL -> MODEL under AUTO; native manual edit is a test action, separate from bridge writes.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{fork}=require('node:child_process');
const mqtt=require('mqtt'),{chromium}=require('playwright');
const {verifyBuild,TelnetReceiver,parseData}=require('./read-vscode-serial.cjs');
const {nativeHelper}=require('./vscode-session.cjs');
const {waitForMqtt}=require('./mqtt-ready.cjs'),cfg=require('../config.json'),root=path.resolve(__dirname,'..');
async function main(){
 const verified=verifyBuild(),directory=path.join(root,'evidence/vscode-manual-model',new Date().toISOString().replace(/[-:.]/g,''));fs.mkdirSync(directory,{recursive:true});
 const report={started:new Date().toISOString(),status:'RUNNING',verified_build:verified,snapshots:[],browser_errors:[],source_selections:[],boost_sent:false};
 let child,browser,page,observer,waiting,ready,view,problem,stopping=false,exited=false;
 const messages=[];
 const delay=ms=>new Promise(r=>setTimeout(r,ms));
 const until=async(predicate,timeout,label)=>{const start=Date.now();while(!predicate()){if(problem)throw problem;if(Date.now()-start>timeout)throw Error('Timed out: '+label);await delay(100);}if(problem)throw problem;};
 const lines=name=>fs.existsSync(path.join(ready.directory,name))?fs.readFileSync(path.join(ready.directory,name),'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];
 const capture=async phase=>{
  const v=view?structuredClone(view):null;if(!v||v.boot_id!==ready.boot||!v.online)return null;
  const heartbeat=JSON.parse(fs.readFileSync(path.join(root,'runtime/bridge-state.json')));
  if(heartbeat.boot!==ready.boot||heartbeat.fault||Date.now()-heartbeat.at>=1500||!['model sensor control','waiting DS18B20 readback','manual sensor control'].includes(heartbeat.reason))return null;
  const telemetry=lines('mqtt.jsonl').find(x=>!x.retain&&x.topic===cfg.topicRoot+'/telemetry'&&x.payload.boot_id===ready.boot&&x.payload.seq===v.chart_last?.seq)?.payload;
  const serial=new TelnetReceiver().decode(fs.readFileSync(path.join(ready.directory,'wire.bin'))).toString('utf8').split(/\r?\n/).map(parseData).find(f=>f?.boot===ready.boot&&f.seq===v.chart_last?.seq);
  if(!telemetry||!serial)return null;
  assert.equal(v.temperature,telemetry.ds18b20_temperature);assert.equal(serial.sensor,v.temperature);assert.equal(v.control_temperature,v.temperature);assert.equal(v.pwm_raw,serial.pwm_raw);assert.equal(v.pwm_raw,telemetry.pwm_raw);assert.equal(v.chip_model,telemetry.chip_temperature);assert.equal(v.state,serial.state);
  const text=await page.locator('[data-testid="temperature"]').textContent();if(!text.includes(v.temperature.toFixed(1)))return null;
  return {phase,at:new Date().toISOString(),view:v,heartbeat,mqtt:telemetry,serial};
 };
 try{
  observer=mqtt.connect(`mqtt://${cfg.broker}:${cfg.brokerPort}`,{clientId:'cnc-manual-model-observer-'+Date.now(),reconnectPeriod:1000});observer.on('error',()=>{});
  observer.on('message',(topic,bytes,packet)=>{let payload;try{payload=JSON.parse(bytes);}catch{return;}const row={at:new Date().toISOString(),topic,retain:!!packet.retain,payload};messages.push(row);fs.appendFileSync(path.join(directory,'mqtt-observer.jsonl'),JSON.stringify(row)+'\n');});
  await waitForMqtt(observer);await observer.subscribeAsync([cfg.topicRoot+'/cmd/#',cfg.topicRoot+'/ack'],{qos:1});
  child=fork(path.join(__dirname,'run.cjs'),['--vscode'],{cwd:path.resolve(root,'..'),stdio:['ignore','pipe','pipe','ipc'],windowsHide:true});
  for(const stream of [child.stdout,child.stderr])stream.on('data',b=>fs.appendFileSync(path.join(directory,'launcher.log'),b));
  child.on('exit',code=>{exited=true;report.launcher_exit_code=code;if(!stopping)problem=Error('Launcher exited: '+code);});child.on('message',m=>{if(m?.type==='vscode-waiting')waiting=m;if(m?.type==='vscode-ready')ready=m;});
  await until(()=>waiting,120000,'Node-RED and VS Code runner');report.runner=waiting;
  browser=await chromium.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});page=await browser.newPage({viewport:{width:1400,height:1000}});page.on('pageerror',e=>report.browser_errors.push(e.message));
  page.on('websocket',socket=>socket.on('framereceived',event=>{if(typeof event.payload!=='string')return;try{const start=event.payload.indexOf('[');if(start<0)return;const visit=(v,depth=0)=>{if(!v||typeof v!=='object'||depth>8)return;if(v.device_id===cfg.deviceId&&typeof v.boot_id==='string'&&'bridge_status'in v){view={boot_id:v.boot_id,online:v.online,connection:v.connection,sensor_drive:v.sensor_drive,bridge_status:v.bridge_status,temperature:v.ds18b20_temperature,control_temperature:v.control_temperature,chip_model:v.chip_temperature,pwm_raw:v.pwm_raw,state:v.state,mode:v.mode,heat_watts:v.heat_watts,cnc_load:v.cnc_load,commands:v.commands,chart_last:v.chart?.at(-1)};fs.appendFileSync(path.join(directory,'frontend-views.jsonl'),JSON.stringify({at:new Date().toISOString(),view})+'\n');return;}for(const item of Object.values(v))visit(item,depth+1);};visit(JSON.parse(event.payload.slice(start)));}catch{}}));
  await page.goto(`http://127.0.0.1:${cfg.nodeRedPort}/dashboard/cnc`,{waitUntil:'domcontentloaded'});
  console.log('MANUAL_MODEL_WAITING: Start Wokwi in firmware VS Code and open ds1 popup.');await until(()=>ready,180000,'VS Code ready');report.boot_id=ready.boot;
  let before;const initial=Date.now();while(!before){if(Date.now()-initial>60000)throw Error('No valid AUTO baseline');const s=await capture('before');if(s&&s.serial.state==='AUTO'&&s.mqtt.sensor_drive==='MODEL'&&s.mqtt.heat_watts===50&&s.mqtt.cnc_load==='NORMAL_LOAD'&&s.serial.sensor>36.5&&s.serial.pwm_raw<255&&lines('core-bridge.jsonl').filter(e=>e.type==='readback').length>=3)before=s;await delay(200);}
  report.snapshots.push(before);await page.screenshot({path:path.join(directory,'before.png'),fullPage:true});
  const select=async source=>{report.source_selections.push({source,at:new Date().toISOString()});await page.locator('[data-testid="control-source-select"]').selectOption(source);console.log('DASHBOARD_SOURCE '+source);};
  const commandFor=source=>messages.find(m=>!m.retain&&m.topic===cfg.topicRoot+'/cmd/simulation'&&m.payload.control_source===source&&m.payload.boot_id===ready.boot&&m.at>=report.source_selections[0].at);
  const next=async(phase,predicate,timeout=25000)=>{const start=Date.now();while(Date.now()-start<timeout){if(problem)throw problem;const s=await capture(phase);if(s&&s.serial.seq>(report.snapshots.at(-1)?.serial.seq||0)&&predicate(s)){report.snapshots.push(s);console.log(JSON.stringify({phase,seq:s.serial.seq,sensor:s.serial.sensor,chip_model:s.mqtt.chip_temperature,drive:s.mqtt.sensor_drive,state:s.serial.state,bridge_status:s.heartbeat.reason}));return s;}await delay(150);}throw Error('Timed out: '+phase);};
  await select('MANUAL');
  const manual=await next('manual-confirmed',s=>s.mqtt.sensor_drive==='MANUAL'&&s.heartbeat.mode==='MANUAL'&&s.heartbeat.reason==='manual sensor control'&&s.mqtt.last_command_id===commandFor('MANUAL')?.payload.id);
  report.manual_confirmed_at=manual.at;report.manual_first_seq=manual.serial.seq;
  // Wait for earlier in-flight cancellation to finish; no production gate is changed.
  await until(()=>!JSON.parse(fs.readFileSync(path.join(ready.directory,'bridge-write-guard.json'))).allowed&&!JSON.parse(fs.readFileSync(path.join(root,'runtime/bridge-state.json'))).busy,15000,'bridge released MANUAL ownership');
  for(let i=0;i<2;i++)await next('manual-settled',s=>s.mqtt.sensor_drive==='MANUAL');
  report.manual_native_started=new Date().toISOString();
  const manualEdit=await nativeHelper(['set',path.join(root,'firmware'),'42',path.join(ready.directory,'bridge-write-guard.json'),ready.boot]);
  report.manual_native_write=manualEdit;fs.writeFileSync(path.join(directory,'manual-native-write.json'),JSON.stringify(manualEdit,null,2)+'\n');assert.ok(manualEdit.ok,manualEdit.error);assert.ok(Math.abs(manualEdit.after-42)<=.11);
  const held=await next('manual-42',s=>s.mqtt.sensor_drive==='MANUAL'&&Math.abs(s.serial.sensor-42)<=.3);report.manual_hold_start_seq=held.serial.seq;
  let lastManual=held;while(lastManual.serial.uptime_ms-held.serial.uptime_ms<8000)lastManual=await next('manual-hold',s=>s.mqtt.sensor_drive==='MANUAL'&&Math.abs(s.serial.sensor-42)<=.3);
  report.manual_hold={first_seq:held.serial.seq,last_seq:lastManual.serial.seq,duration_ms:lastManual.serial.uptime_ms-held.serial.uptime_ms,sensor:held.serial.sensor};
  const modelSelectAt=new Date().toISOString();report.manual_hold_end=modelSelectAt;
  assert.equal(lines('adapter.jsonl').filter(e=>['helper_start','helper_applied'].includes(e.type)&&e.at>=manual.at&&e.at<modelSelectAt).length,0,'Bridge wrote while MANUAL was confirmed');
  await page.screenshot({path:path.join(directory,'manual.png'),fullPage:true});
  await select('MODEL');const resumed=await next('model-resumed',s=>s.mqtt.sensor_drive==='MODEL'&&s.mqtt.last_command_id===commandFor('MODEL')?.payload.id&&s.heartbeat.mode==='MODEL');report.resumed_seq=resumed.serial.seq;
  let last=resumed;while(last.serial.uptime_ms-resumed.serial.uptime_ms<15000)last=await next('model-followup',s=>s.mqtt.sensor_drive==='MODEL');
  const post=report.snapshots.filter(s=>s.serial.seq>=resumed.serial.seq),readbacks=lines('core-bridge.jsonl').filter(e=>e.type==='readback'&&e.seq>resumed.serial.seq);
  assert.ok(readbacks.length>=3,'Missing resumed MODEL readbacks');assert.ok(new Set(post.map(s=>s.serial.sensor)).size>=3,'DS sensor did not update after MODEL');report.resumed_model={first_seq:resumed.serial.seq,last_seq:last.serial.seq,duration_ms:last.serial.uptime_ms-resumed.serial.uptime_ms,readbacks:readbacks.length,distinct_sensor_values:new Set(post.map(s=>s.serial.sensor)).size,first_sensor:resumed.serial.sensor,last_sensor:last.serial.sensor};
  await page.screenshot({path:path.join(directory,'after-model.png'),fullPage:true});
  const commands=messages.filter(m=>!m.retain&&m.topic.startsWith(cfg.topicRoot+'/cmd/')&&m.at>=report.source_selections[0].at);assert.equal(commands.length,2);report.commands=commands;report.acks=[];
  for(const [i,source]of ['MANUAL','MODEL'].entries()){const c=commands[i];assert.equal(c.topic,cfg.topicRoot+'/cmd/simulation');assert.equal(c.payload.control_source,source);assert.equal(c.payload.boot_id,ready.boot);assert.equal(c.payload.device_id,cfg.deviceId);const a=messages.find(m=>!m.retain&&m.topic===cfg.topicRoot+'/ack'&&m.payload.id===c.payload.id&&m.payload.boot_id===ready.boot);assert.ok(a?.payload.accepted,'Missing accepted ACK '+source);report.acks.push(a);assert.ok(last.view.commands.some(v=>v.id===c.payload.id&&v.status==='ACCEPTED'&&v.execution==='CONFIRMED'),'Missing Monitor confirmation '+source);}
  assert.ok(report.snapshots.every(s=>s.mqtt.mode==='AUTO'&&s.serial.state==='AUTO'&&s.serial.boost_ms===0&&s.mqtt.heat_watts===50),'Unexpected BOOST or changed load');
  assert.deepEqual(verifyBuild(),verified);assert.deepEqual(report.browser_errors,[]);report.status='PASS_MANUAL_MODEL_VSCODE_DS18B20_DASHBOARD';
 }catch(e){report.status='FAIL_MANUAL_MODEL_VSCODE_DS18B20_DASHBOARD';report.error=e.message;
 }finally{
  stopping=true;if(child?.connected)child.send('shutdown');const start=Date.now();while(child&&!exited&&Date.now()-start<20000)await delay(100);report.launcher_stopped=exited;
  if(child&&!exited){report.status='FAIL_MANUAL_MODEL_VSCODE_DS18B20_DASHBOARD';report.cleanup_error='Launcher did not stop';child.disconnect();}
  if(browser)await browser.close();if(observer)await new Promise(r=>observer.end(true,r));report.finished=new Date().toISOString();report.simulation_stopped_at_end=false;
  fs.writeFileSync(path.join(directory,'result.json'),JSON.stringify(report,null,2)+'\n');fs.writeFileSync(path.join(root,'evidence/vscode-manual-model/latest.json'),JSON.stringify({status:report.status,result:path.join(directory,'result.json')},null,2)+'\n');console.log(JSON.stringify({status:report.status,boot:report.boot_id,directory,manual_hold:report.manual_hold,resumed_model:report.resumed_model,error:report.error,launcher_stopped:exited}));process.exitCode=report.status.startsWith('PASS')?0:1;
 }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
