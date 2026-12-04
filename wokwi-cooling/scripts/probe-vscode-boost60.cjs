// One Dashboard BOOST60 command; observe the real VS Code sensor feedback loop.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{fork}=require('node:child_process');
const mqtt=require('mqtt'),{chromium}=require('playwright');
const {verifyBuild,TelnetReceiver,parseData}=require('./read-vscode-serial.cjs');
const {waitForMqtt}=require('./mqtt-ready.cjs'),cfg=require('../config.json'),root=path.resolve(__dirname,'..');
async function main(){
 const verified=verifyBuild(),directory=path.join(root,'evidence/vscode-boost60',new Date().toISOString().replace(/[-:.]/g,''));fs.mkdirSync(directory,{recursive:true});
 const report={started:new Date().toISOString(),status:'RUNNING',verified_build:verified,snapshots:[],browser_errors:[],button_clicks:0};
 let child,browser,page,observer,waiting,ready,view,problem,stopping=false,exited=false;
 const messages=[];
 const delay=ms=>new Promise(r=>setTimeout(r,ms));
 const until=async(predicate,timeout,label)=>{const start=Date.now();while(!predicate()){if(problem)throw problem;if(Date.now()-start>timeout)throw Error('Timed out: '+label);await delay(100);}if(problem)throw problem;};
 const lines=name=>fs.existsSync(path.join(ready.directory,name))?fs.readFileSync(path.join(ready.directory,name),'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];
 const capture=async phase=>{
  const v=view?structuredClone(view):null;if(!v||v.boot_id!==ready.boot||!v.online)return null;
  const heartbeat=JSON.parse(fs.readFileSync(path.join(root,'runtime/bridge-state.json')));
  if(heartbeat.boot!==ready.boot||heartbeat.fault||Date.now()-heartbeat.at>=1500||!['model sensor control','waiting DS18B20 readback'].includes(heartbeat.reason))return null;
  const telemetry=lines('mqtt.jsonl').find(x=>!x.retain&&x.topic===cfg.topicRoot+'/telemetry'&&x.payload.boot_id===ready.boot&&x.payload.seq===v.chart_last?.seq)?.payload;
  const serial=new TelnetReceiver().decode(fs.readFileSync(path.join(ready.directory,'wire.bin'))).toString('utf8').split(/\r?\n/).map(parseData).find(f=>f?.boot===ready.boot&&f.seq===v.chart_last?.seq);
  if(!telemetry||!serial)return null;
  assert.equal(v.temperature,telemetry.ds18b20_temperature);assert.equal(serial.sensor,v.temperature);assert.equal(v.control_temperature,v.temperature);assert.equal(v.pwm_raw,serial.pwm_raw);assert.equal(v.pwm_raw,telemetry.pwm_raw);assert.equal(v.chip_model,telemetry.chip_temperature);assert.equal(v.state,serial.state);
  const text=await page.locator('[data-testid="temperature"]').textContent();if(!text.includes(v.temperature.toFixed(1)))return null;
  return {phase,at:new Date().toISOString(),view:v,heartbeat,mqtt:telemetry,serial};
 };
 try{
  observer=mqtt.connect(`mqtt://${cfg.broker}:${cfg.brokerPort}`,{clientId:'cnc-boost60-observer-'+Date.now(),reconnectPeriod:1000});observer.on('error',()=>{});
  observer.on('message',(topic,bytes,packet)=>{let payload;try{payload=JSON.parse(bytes);}catch{return;}const row={at:new Date().toISOString(),topic,retain:!!packet.retain,payload};messages.push(row);fs.appendFileSync(path.join(directory,'mqtt-observer.jsonl'),JSON.stringify(row)+'\n');});
  await waitForMqtt(observer);await observer.subscribeAsync([cfg.topicRoot+'/cmd/#',cfg.topicRoot+'/ack'],{qos:1});
  child=fork(path.join(__dirname,'run.cjs'),['--vscode'],{cwd:path.resolve(root,'..'),stdio:['ignore','pipe','pipe','ipc'],windowsHide:true});
  for(const stream of [child.stdout,child.stderr])stream.on('data',b=>fs.appendFileSync(path.join(directory,'launcher.log'),b));
  child.on('exit',code=>{exited=true;report.launcher_exit_code=code;if(!stopping)problem=Error('Launcher exited: '+code);});child.on('message',m=>{if(m?.type==='vscode-waiting')waiting=m;if(m?.type==='vscode-ready')ready=m;});
  await until(()=>waiting,120000,'Node-RED and VS Code runner');report.runner=waiting;
  browser=await chromium.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});page=await browser.newPage({viewport:{width:1400,height:1000}});page.on('pageerror',e=>report.browser_errors.push(e.message));
  page.on('websocket',socket=>socket.on('framereceived',event=>{if(typeof event.payload!=='string')return;try{const start=event.payload.indexOf('[');if(start<0)return;const visit=(v,depth=0)=>{if(!v||typeof v!=='object'||depth>8)return;if(v.device_id===cfg.deviceId&&typeof v.boot_id==='string'&&'bridge_status'in v){view={boot_id:v.boot_id,online:v.online,connection:v.connection,sensor_drive:v.sensor_drive,bridge_status:v.bridge_status,temperature:v.ds18b20_temperature,control_temperature:v.control_temperature,chip_model:v.chip_temperature,pwm_raw:v.pwm_raw,state:v.state,mode:v.mode,heat_watts:v.heat_watts,cnc_load:v.cnc_load,commands:v.commands,chart_last:v.chart?.at(-1)};fs.appendFileSync(path.join(directory,'frontend-views.jsonl'),JSON.stringify({at:new Date().toISOString(),view})+'\n');return;}for(const item of Object.values(v))visit(item,depth+1);};visit(JSON.parse(event.payload.slice(start)));}catch{}}));
  await page.goto(`http://127.0.0.1:${cfg.nodeRedPort}/dashboard/cnc`,{waitUntil:'domcontentloaded'});
  console.log('BOOST60_WAITING: Start Wokwi in firmware VS Code and open ds1 popup.');await until(()=>ready,180000,'VS Code ready');report.boot_id=ready.boot;
  let before;const initial=Date.now();while(!before){if(Date.now()-initial>60000)throw Error('No valid AUTO baseline');const s=await capture('before');if(s&&s.serial.state==='AUTO'&&s.mqtt.sensor_drive==='MODEL'&&s.mqtt.heat_watts===50&&s.mqtt.cnc_load==='NORMAL_LOAD'&&s.serial.sensor>36.5&&s.serial.pwm_raw<255&&lines('core-bridge.jsonl').filter(e=>e.type==='readback').length>=3)before=s;await delay(200);}
  report.snapshots.push(before);await page.screenshot({path:path.join(directory,'before.png'),fullPage:true});
  report.clicked_at=new Date().toISOString();await page.locator('[data-testid="boost60"]').click();report.button_clicks=1;console.log('BOOST60_CLICKED: '+JSON.stringify({boot:ready.boot,seq:before.serial.seq,sensor:before.serial.sensor,chip_model:before.mqtt.chip_temperature,pwm:before.serial.pwm_raw}));
  const end=Date.now()+180000;let during=false,after=false,firstAuto=null,lastSeq=before.serial.seq;
  while(Date.now()<end&&!after){if(problem)throw problem;const s=await capture(firstAuto?'post-auto':'observing');if(s&&s.serial.seq>lastSeq){lastSeq=s.serial.seq;report.snapshots.push(s);console.log(JSON.stringify({seq:lastSeq,sensor:s.serial.sensor,chip_model:s.mqtt.chip_temperature,pwm:s.serial.pwm_raw,state:s.serial.state,remaining:s.serial.boost_ms}));
    if(s.serial.state==='BOOST'){assert.equal(s.serial.pwm_raw,255);assert.ok(s.serial.boost_ms>0&&s.serial.boost_ms<=60000);if(!during){during=true;await page.screenshot({path:path.join(directory,'during.png'),fullPage:true});}}
    if(during&&s.serial.state==='AUTO'&&s.serial.boost_ms===0&&s.serial.seq>before.serial.seq+60){
     if(!firstAuto){firstAuto=s;report.expiry_auto_seq=s.serial.seq;await page.screenshot({path:path.join(directory,'expiry-auto.png'),fullPage:true});}
     if(s.serial.uptime_ms-firstAuto.serial.uptime_ms>=20000){after=true;await page.screenshot({path:path.join(directory,'after.png'),fullPage:true});}
    }
   }await delay(250);}
  assert.ok(during,'No BOOST telemetry');assert.ok(after,'No expiry to AUTO plus 20 seconds');
  const post=report.snapshots.filter(s=>s.serial.seq>=firstAuto.serial.seq);assert.ok(post.length>=15,'Insufficient fresh AUTO samples');assert.ok(post.every(s=>s.serial.state==='AUTO'&&s.serial.boost_ms===0&&s.mqtt.sensor_drive==='MODEL'&&s.mqtt.heat_watts===50));
  assert.ok(new Set(post.map(s=>s.serial.sensor)).size>=3,'Sensor froze after AUTO');
  const postReadbacks=lines('core-bridge.jsonl').filter(e=>e.type==='readback'&&e.seq>firstAuto.serial.seq);assert.ok(postReadbacks.length>=3,'Missing fresh DS readbacks after AUTO');report.post_auto={first_seq:firstAuto.serial.seq,last_seq:post.at(-1).serial.seq,duration_ms:post.at(-1).serial.uptime_ms-firstAuto.serial.uptime_ms,readbacks:postReadbacks.length,distinct_sensor_values:new Set(post.map(s=>s.serial.sensor)).size,first_sensor:firstAuto.serial.sensor,last_sensor:post.at(-1).serial.sensor};
  const commands=messages.filter(m=>!m.retain&&m.topic.startsWith(cfg.topicRoot+'/cmd/')&&m.at>=report.clicked_at);const ids=[...new Set(commands.map(m=>m.payload.id))];assert.equal(ids.length,1);const command=commands[0];assert.equal(command.topic,cfg.topicRoot+'/cmd/boost');assert.equal(command.payload.duration,60);assert.equal(command.payload.boot_id,ready.boot);assert.equal(command.payload.device_id,cfg.deviceId);report.command=command;
  const ack=messages.find(m=>!m.retain&&m.topic===cfg.topicRoot+'/ack'&&m.payload.id===command.payload.id&&m.payload.boot_id===ready.boot);assert.ok(ack?.payload.accepted,'Missing accepted same-Boot ACK');report.ack=ack;
  const boosted=report.snapshots.filter(s=>s.serial.state==='BOOST');assert.ok(boosted.length>=3);const minimum=Math.min(...boosted.map(s=>s.serial.sensor));assert.ok(minimum<before.serial.sensor-0.3,'DS18B20 did not measurably cool');report.sensor_drop_c=before.serial.sensor-minimum;
  const last=report.snapshots.at(-1);assert.ok(last.view.commands.some(c=>c.id===command.payload.id&&c.status==='ACCEPTED'&&c.execution==='CONFIRMED'),'Monitor did not confirm command execution');
  assert.deepEqual(verifyBuild(),verified);assert.deepEqual(report.browser_errors,[]);report.status='PASS_BOOST60_VSCODE_DS18B20_DASHBOARD';
 }catch(e){report.status='FAIL_BOOST60_VSCODE_DS18B20_DASHBOARD';report.error=e.message;
 }finally{
  stopping=true;if(child?.connected)child.send('shutdown');const start=Date.now();while(child&&!exited&&Date.now()-start<20000)await delay(100);report.launcher_stopped=exited;
  if(child&&!exited){report.status='FAIL_BOOST60_VSCODE_DS18B20_DASHBOARD';report.cleanup_error='Launcher did not stop';child.disconnect();}
  if(browser)await browser.close();if(observer)await new Promise(r=>observer.end(true,r));report.finished=new Date().toISOString();report.simulation_stopped_at_end=false;
  fs.writeFileSync(path.join(directory,'result.json'),JSON.stringify(report,null,2)+'\n');fs.writeFileSync(path.join(root,'evidence/vscode-boost60/latest.json'),JSON.stringify({status:report.status,result:path.join(directory,'result.json')},null,2)+'\n');console.log(JSON.stringify({status:report.status,boot:report.boot_id,directory,sensor_drop_c:report.sensor_drop_c,error:report.error,launcher_stopped:exited}));process.exitCode=report.status.startsWith('PASS')?0:1;
 }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
