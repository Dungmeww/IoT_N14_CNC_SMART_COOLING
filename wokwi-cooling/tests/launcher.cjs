// Actual startup scripts, Wokwi firmware and public MQTT. No synthetic device frames.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),assert=require('node:assert/strict');
const {spawn,spawnSync}=require('node:child_process'),mqtt=require('mqtt'),{chromium}=require('playwright');
const cfg=require('../config.json'),root=path.resolve(__dirname,'..'),workspace=path.dirname(root);
const dir=path.join(root,'evidence','launcher-'+Date.now());fs.mkdirSync(dir,{recursive:true});
const report={source:'ACTUAL start.cjs + open.cjs + ESP32 Wokwi + HiveMQ + Node-RED + Chrome; no synthetic telemetry',started:new Date().toISOString(),directory:dir,checks:[],messages:[]};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label,timeout=30000){const deadline=Date.now()+timeout;let next=Date.now()+15000;while(Date.now()<deadline){if(await fn())return;if(Date.now()>next){console.log('Waiting: '+label);next=Date.now()+15000;}await wait(150);}throw Error('Timeout: '+label);}
async function freePort(){const server=net.createServer();await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const port=server.address().port;await new Promise(r=>server.close(r));return port;}
let client,red,launcher,browser,collider,redLog='',launcherLog='';
const sample=()=>report.messages.filter(m=>m.topic===cfg.topicRoot+'/telemetry'&&!m.retain&&m.payload.source==='WOKWI').at(-1)?.payload;
async function start(script,port,onData){const child=spawn(process.execPath,[path.join(root,'scripts',script)],{cwd:workspace,windowsHide:true,env:{...process.env,WOKWI_RED_PORT:String(port),WOKWI_HEADLESS:'1'},stdio:['ignore','pipe','pipe','ipc']});child.stdout.on('data',b=>onData(b.toString()));child.stderr.on('data',b=>onData(b.toString()));child.on('error',e=>onData(e.stack));return child;}
async function stop(child){if(!child||child.exitCode!==null||child.signalCode!==null)return;if(child.connected)child.send('shutdown');try{await until(()=>child.exitCode!==null||child.signalCode!==null,'owned child shutdown',20000);}catch(e){spawnSync('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true});throw e;}}
async function launch(port){const at=redLog.length;red=await start('start.cjs',port,b=>redLog+=b);await until(()=>redLog.slice(at).includes('Started flows'),'actual Node-RED startup',60000);const offset=launcherLog.length;launcher=await start('open.cjs',port,b=>launcherLog+=b);await until(()=>launcherLog.slice(offset).includes('WOKWI_READY:')&&sample(),'actual interactive launcher (headless in test)',300000);}
async function command(page,button,suffix){const offset=report.messages.length;await page.getByTestId(button).click();await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/cmd/'+suffix),'dashboard '+button);const request=report.messages.slice(offset).find(m=>m.topic===cfg.topicRoot+'/cmd/'+suffix);assert.equal(request.retain,false);await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/ack'&&m.payload.id===request.payload.id&&m.payload.accepted),'device ACK '+button);return request;}
(async()=>{try{
 client=mqtt.connect(`mqtt://${cfg.broker}:${cfg.brokerPort}`,{clientId:'n14-launcher-test-'+Date.now(),reconnectPeriod:1000,connectTimeout:12000});
 client.on('error',e=>{report.mqttError={code:e.code,message:e.message};});
 client.on('message',(topic,b,packet)=>{try{report.messages.push({at:Date.now(),topic,retain:packet.retain,payload:JSON.parse(b)});}catch{}});
 await new Promise((r,j)=>{client.once('connect',r);client.once('error',j)});await client.subscribeAsync(cfg.topicRoot+'/#',{qos:1});
 const port=await freePort();await launch(port);
 const boot=sample().boot_id;assert.equal(sample().temperature,25);assert.equal(sample().mode,'AUTO');
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
 const page=await browser.newPage();await page.goto(`http://127.0.0.1:${port}/dashboard/cnc`);
 await until(async()=>!await page.getByTestId('boost').isDisabled(),'actual dashboard fresh');
 const before=sample().chip_temperature;await command(page,'boost','boost');
 await until(()=>sample().mode==='BOOST'&&sample().pwm_raw===255,'actual launcher BOOST');const first=sample().seq;
 await until(()=>sample().seq>=first+3,'BOOST sensor independence');
 assert.equal(sample().ds18b20_temperature,25);assert.ok(sample().chip_temperature<before);
 await command(page,'auto','mode');await until(()=>sample().mode==='AUTO','AUTO');
 report.checks.push('PASS actual npm launch targets load current files; BOOST cools the model while DS18B20 stays 25C without automatic slider edits');
 const previous=sample(),offset=report.messages.length;
 // A second connection using OUR currently running device client ID asks the broker
 // to close that device transport. It sends no telemetry or command packets.
 collider=mqtt.connect(`mqtt://${cfg.broker}:${cfg.brokerPort}`,{clientId:cfg.deviceId+'-'+boot,clean:true,reconnectPeriod:0,connectTimeout:10000});
 collider.on('error',e=>{report.disconnectProbeError=e.message;});
 await new Promise((r,j)=>{collider.once('connect',r);collider.once('error',j)});
 await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/status'&&m.payload.online===false),'actual ESP32 transport lost / last will');
 await until(async()=>await page.getByTestId('boost').isDisabled(),'dashboard disabled during transport loss',15000);
 await collider.endAsync(true);collider=null;
 await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/status'&&m.payload.online===true)&&sample().seq>previous.seq,'actual ESP32 MQTT reconnect',60000);
 assert.equal(sample().boot_id,boot);assert.equal(sample().sensor_ok,true);
 await until(async()=>!await page.getByTestId('boost').isDisabled(),'dashboard restored on fresh telemetry',30000);
 await command(page,'boost','boost');await until(()=>sample().mode==='BOOST','BOOST after reconnect');
 await command(page,'auto','mode');await until(()=>sample().mode==='AUTO','AUTO after reconnect');
 report.checks.push('PASS actual ESP32 MQTT transport disconnect/LWT and reconnect without reboot; dashboard locks and recovers; BOOST/AUTO/ACK work again');
 await stop(launcher);launcher=null;await stop(red);red=null;
 const firstBoot=sample().boot_id;
 await wait(5500);await launch(port);
 await until(()=>sample().boot_id!==firstBoot&&sample().sensor_ok===true&&sample().temperature===25,'whole-system fresh boot',120000);
 await until(async()=>!await page.getByTestId('boost').isDisabled(),'dashboard reconnect after whole-system restart',45000);
 assert.equal(sample().state,'AUTO');assert.equal(sample().mode,'AUTO');assert.equal(sample().pwm_raw,77);
 report.checks.push('PASS both actual launch scripts stop and restart on the same port; fresh ESP32 boot restores AUTO/SENSOR/PWM77 without replaying BOOST');
 report.result='PASS';
}catch(e){report.result='INCOMPLETE';report.error=e.stack;process.exitCode=1;console.error(e.stack);}
finally{
 if(collider)await collider.endAsync(true);
 if(browser)await browser.close();
 for(const child of [launcher,red])try{await stop(child);}catch(e){report.cleanupError=e.message;report.result='INCOMPLETE';process.exitCode=1;}
 if(client)await client.endAsync(true);
 report.ended=new Date().toISOString();fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));
 fs.writeFileSync(path.join(dir,'node-red.log'),redLog);fs.writeFileSync(path.join(dir,'launcher.log'),launcherLog);
 fs.writeFileSync(path.join(root,'evidence/latest-launcher.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({...report,messages:report.messages.length},null,2));
}})().catch(e=>{console.error(e);process.exitCode=1;});
