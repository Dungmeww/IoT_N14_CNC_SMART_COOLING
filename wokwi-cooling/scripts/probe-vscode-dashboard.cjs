// Read-only frontend/runner acceptance. Never clicks a command control or publishes MQTT.
const fs=require('node:fs'),path=require('node:path'),{fork}=require('node:child_process');
const {chromium}=require('playwright'),{verifyBuild,TelnetReceiver,parseData}=require('./read-vscode-serial.cjs');
const cfg=require('../config.json'),root=path.resolve(__dirname,'..');
async function main(){
 const verified=verifyBuild(),id=new Date().toISOString().replace(/[-:.]/g,''),directory=path.join(root,'evidence/vscode-dashboard',id);fs.mkdirSync(directory,{recursive:true});
 const report={started:new Date().toISOString(),status:'RUNNING',verified_build:verified,snapshots:[],browser_errors:[],boost_sent:false};
 let child,browser,page,waiting,ready,frontendView,problem=null,stopping=false,exited=false;
 const until=async(predicate,timeout,label)=>{const start=Date.now();while(!predicate()){if(problem)throw problem;if(Date.now()-start>timeout)throw Error('Timed out: '+label);await new Promise(r=>setTimeout(r,150));}if(problem)throw problem;};
 try{
  child=fork(path.join(__dirname,'run.cjs'),['--vscode'],{cwd:path.resolve(root,'..'),stdio:['ignore','pipe','pipe','ipc'],windowsHide:true});
  child.stdout.on('data',b=>fs.appendFileSync(path.join(directory,'launcher.log'),b));child.stderr.on('data',b=>fs.appendFileSync(path.join(directory,'launcher.log'),b));
  child.on('exit',code=>{exited=true;report.launcher_exit_code=code;if(!stopping)problem=Error('Launcher exited before acceptance: '+code);});
  child.on('message',m=>{if(m?.type==='vscode-waiting')waiting=m;if(m?.type==='vscode-ready')ready=m;});
  await until(()=>waiting,120000,'checked Node-RED and VS Code runner');report.runner=waiting;
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  page=await browser.newPage({viewport:{width:1400,height:1000}});page.on('pageerror',e=>report.browser_errors.push(e.message));
  page.on('websocket',socket=>socket.on('framereceived',event=>{
   if(typeof event.payload!=='string')return;
   try{
    const start=event.payload.indexOf('[');if(start<0)return;
    const visit=(v,depth=0)=>{
     if(!v||typeof v!=='object'||depth>8)return;
     if(v.device_id===cfg.deviceId&&typeof v.boot_id==='string'&&'bridge_status'in v){
      frontendView={boot_id:v.boot_id,device_id:v.device_id,online:v.online,connection:v.connection,sensor_drive:v.sensor_drive,bridge_status:v.bridge_status,temperature:v.ds18b20_temperature,control_temperature:v.control_temperature,chip_model:v.chip_temperature,pwm_raw:v.pwm_raw,state:v.state,mode:v.mode,chart_last:v.chart?.at(-1)};
      fs.appendFileSync(path.join(directory,'frontend-views.jsonl'),JSON.stringify({at:new Date().toISOString(),view:frontendView})+'\n');return;
     }
     for(const item of Object.values(v))visit(item,depth+1);
    };visit(JSON.parse(event.payload.slice(start)));
   }catch{}
  }));
  await page.goto(`http://127.0.0.1:${cfg.nodeRedPort}/dashboard/cnc`,{waitUntil:'domcontentloaded'});
  console.log('DASHBOARD_WAITING: checked Node-RED is running; start Wokwi in VS Code and open ds1 popup.');
  await until(()=>ready,180000,'VS Code bridge ready');report.boot_id=ready.boot;
  const sample=async()=>{
   if(!frontendView)return null;
   const view={...frontendView};
   view.temperature_text=await page.locator('[data-testid="temperature"]').textContent();
   view.bridge_text=await page.locator('[data-testid="sensor-drive"]').textContent();
   if(!view.temperature_text.includes(Number(view.temperature).toFixed(1))||!view.bridge_text.includes(view.bridge_status))return null;
   return view;
  };
  const deadline=Date.now()+60000;
  while(report.snapshots.length<3){
   if(Date.now()>deadline)throw Error('Dashboard/bridge did not produce three fresh matching snapshots');
   const view=await sample(),heartbeat=JSON.parse(fs.readFileSync(path.join(root,'runtime/bridge-state.json')));
   const good=['model sensor control','waiting DS18B20 readback'];
   if(view?.online&&view.connection==='ONLINE'&&view.boot_id===ready.boot&&heartbeat.boot===ready.boot&&Date.now()-heartbeat.at<1500&&good.includes(view.bridge_status)&&good.includes(heartbeat.reason)&&view.sensor_drive==='MODEL'&&view.mode==='AUTO'&&view.chart_last?.seq>(report.snapshots.at(-1)?.view.chart_last.seq||0)+1){
    const mqtt=fs.readFileSync(path.join(ready.directory,'mqtt.jsonl'),'utf8').trim().split('\n').map(x=>JSON.parse(x)).find(x=>!x.retain&&x.topic===cfg.topicRoot+'/telemetry'&&x.payload.boot_id===ready.boot&&x.payload.seq===view.chart_last.seq)?.payload;
    const serial=new TelnetReceiver().decode(fs.readFileSync(path.join(ready.directory,'wire.bin'))).toString('utf8').split(/\r?\n/).map(parseData).find(f=>f?.boot===ready.boot&&f.seq===view.chart_last.seq);
    if(mqtt&&serial){
     if(view.temperature!==mqtt.ds18b20_temperature||view.control_temperature!==view.temperature||serial.sensor!==view.temperature||view.chip_model!==mqtt.chip_temperature||view.pwm_raw!==mqtt.pwm_raw)throw Error('Dashboard/Serial/MQTT values differ');
     report.snapshots.push({at:new Date().toISOString(),view,heartbeat,mqtt,serial});console.log(JSON.stringify({dashboard_boot:view.boot_id,serial_boot:serial.boot,bridge_boot:heartbeat.boot,seq:view.chart_last.seq,sensor:view.temperature,chip_model:view.chip_model,bridge_status:view.bridge_status}));
    }
   }
   await new Promise(r=>setTimeout(r,600));
  }
  await page.screenshot({path:path.join(directory,'dashboard.png'),fullPage:true});
  const response=await fetch(`http://127.0.0.1:${cfg.nodeRedPort}/flows`),body=await response.json(),nodes=Array.isArray(body)?body:body.flows;
  const deployed=nodes.find(n=>n.type==='function'),expected=JSON.parse(fs.readFileSync(path.join(root,'runtime/flows.json'))).find(n=>n.type==='function');
  if(deployed?.func!==expected.func)throw Error('Running Node-RED flow differs from runtime');report.runtime_flow_matches=true;
  if(JSON.stringify(verifyBuild())!==JSON.stringify(verified))throw Error('Pinned source/build changed');
  report.status='PASS_NODE_RED_DASHBOARD_VSCODE_SAME_BOOT';
 }catch(e){report.status='FAIL_NODE_RED_DASHBOARD_VSCODE_SAME_BOOT';report.error=e.message;
 }finally{
  stopping=true;if(child?.connected)child.send('shutdown');
  const start=Date.now();while(child&&!exited&&Date.now()-start<20000)await new Promise(r=>setTimeout(r,100));
  report.launcher_stopped=exited;
  if(!exited){report.status='FAIL_NODE_RED_DASHBOARD_VSCODE_SAME_BOOT';report.error='Launcher did not exit after owned children shutdown';child.disconnect();}
  if(browser)await browser.close();
  report.finished=new Date().toISOString();report.simulation_stopped_at_end=false;
  fs.writeFileSync(path.join(directory,'result.json'),JSON.stringify(report,null,2)+'\n');fs.writeFileSync(path.join(root,'evidence/vscode-dashboard/latest.json'),JSON.stringify({status:report.status,result:path.join(directory,'result.json')},null,2)+'\n');
  console.log(JSON.stringify({status:report.status,boot:report.boot_id,snapshots:report.snapshots.length,directory,launcher_stopped:report.launcher_stopped,error:report.error}));process.exitCode=report.status.startsWith('PASS')?0:1;
 }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
