// Opt-in E2E inside the launcher's existing unsaved preview. Never generates
// telemetry, starts another ESP32, saves Cloud or deploys Node-RED flows.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {AcceptanceRecorder}=require('./acceptance-recorder.cjs');
const {setTemperature,localSession}=require('./ds18b20-boost.cjs');
const {serialPanel,loadWorkspaceFiles,verifySerial}=require('./session-files.cjs');
const {waitForMqtt}=require('./mqtt-ready.cjs');
const {createDashboard,consoleRecorder}=require('./acceptance-browser.cjs');
const {nodeRedProbe}=require('./acceptance-nodered.cjs');
const {readbackBudget,hasRecentReadback}=require('./acceptance-health.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function runAcceptance({page,client,cfg,bridge,bridgeEvents,root,startupSerial,isClosing=()=>false}){
 const dir=path.join(root,'evidence','acceptance-live-'+new Date().toISOString().replace(/[:.]/g,'-'));fs.mkdirSync(dir,{recursive:true});
 const report={started:new Date().toISOString(),source:'ACTUAL MQTT + ESP32 DS18B20 + managed Wokwi + Dashboard',directory:dir,checks:[],console:[],ready_for_demo:false};
 const selected=process.argv.includes('--acceptance-stability')?new Set(['fresh_session','stale_resume','stability10min','final_demo']):process.argv.includes('--acceptance-stale')?new Set(['fresh_session','stale_resume','final_demo']):null;report.selection=selected?[...selected]:'FULL';
 report.source_hashes=Object.fromEntries(['scripts/acceptance-live.cjs','scripts/acceptance-recorder.cjs','scripts/acceptance-browser.cjs','scripts/acceptance-nodered.cjs','scripts/acceptance-health.cjs','scripts/ds18b20-boost.cjs','scripts/open.cjs','scripts/run.cjs','firmware/sketch.ino','firmware/diagram.json','runtime/flows.json'].map(n=>[n,require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(root,n))).digest('hex')]));
 assert.equal(page.url().split(/[?#]/)[0],cfg.projectUrl);
 const expectedBoot=[...startupSerial.text.matchAll(/\[BOOT\] id=([\w-]+)/g)].at(-1)?.[1];assert.ok(expectedBoot,'Verified local Serial boot required');
 report.initial_boot=expectedBoot;report.project_url=page.url();report.owner_pid=process.pid;
 const csv=path.join(path.dirname(root),'THERMAL_TEST.csv');if(fs.existsSync(csv))fs.copyFileSync(csv,path.join(dir,'thermal-before.csv'));
 const rec=new AcceptanceRecorder({dir,csv,deviceId:cfg.deviceId,expectedBoot});
 const message=(...args)=>rec.packet(...args);client.on('message',message);
 let dash,diagramChanged=false;const diagram=fs.readFileSync(path.join(root,'firmware/diagram.json'),'utf8');
 const save=()=>fs.writeFileSync(path.join(dir,'results.json'),JSON.stringify(report,null,2));
 const log=s=>{console.log('ACCEPTANCE: '+s);fs.appendFileSync(path.join(dir,'progress.log'),new Date().toISOString()+' '+s+'\n');};
 const until=async(fn,label,timeout=30000)=>{const end=Date.now()+timeout;let next=Date.now()+15000;while(Date.now()<end){if(isClosing())throw Error('Owned launcher is stopping');if(await fn())return;if(Date.now()>next){log('waiting: '+label);next=Date.now()+15000;}await sleep(200);}throw Error('Timeout: '+label);};
 const serial=async()=>{assert.equal(page.url().split(/[?#]/)[0],cfg.projectUrl);return serialPanel(page).textContent({timeout:1500});};
 const snapshot=async name=>{
  fs.writeFileSync(path.join(dir,name+'-serial.txt'),await serial());await page.screenshot({path:path.join(dir,name+'-wokwi.png'),fullPage:true});
  if(dash){fs.writeFileSync(path.join(dir,name+'-dashboard.txt'),await dash.locator('body').innerText());await dash.screenshot({path:path.join(dir,name+'-dashboard.png'),fullPage:true});}
 };
 const check=async(id,fn)=>{if(selected&&!selected.has(id)){report.checks.push({id,status:'NOT RUN',reason:'Outside selected targeted regression'});save();return false;}log('RUN '+id);const start=Date.now();try{const detail=await fn();report.checks.push({id,status:'PASS',layer:'RUNTIME_E2E',at:new Date().toISOString(),elapsed_ms:Date.now()-start,detail});log('PASS '+id);return true;}catch(e){report.checks.push({id,status:'FAIL',layer:'RUNTIME_E2E',at:new Date().toISOString(),elapsed_ms:Date.now()-start,error:e.message});log('FAIL '+id+': '+e.message);try{await snapshot('failure-'+id);}catch(err){report.checks.at(-1).evidence_error=err.message;}return false;}finally{save();}};
 const blocked=(id,reason)=>{report.checks.push({id,status:'BLOCKED',layer:'RUNTIME_E2E',reason});save();};
 const sample=()=>{assert.ok(rec.fresh(),'Need fresh non-retained telemetry');return rec.latest;};
 const command=async(action,predicate)=>{
  const offset=rec.messages.length;await action();await page.bringToFront();let request;
  await until(()=>{request=rec.messages.slice(offset).find(m=>!m.retain&&m.topic.startsWith(cfg.topicRoot+'/cmd/')&&m.payload.device_id===cfg.deviceId);return request;},'Dashboard command',12000);
  assert.equal(request.payload.boot_id,sample().boot_id,'Command active boot');
  await until(()=>rec.messages.some(m=>!m.retain&&m.topic===cfg.topicRoot+'/ack'&&m.payload.id===request.payload.id&&m.payload.accepted===true),'device ACK',15000);
  await until(()=>rec.fresh()&&rec.frames.some(d=>d.received_at>=request.at&&d.boot_id===request.payload.boot_id&&d.last_command_id===request.payload.id&&predicate(d)),'telemetry execution confirmation',20000);return request;
 };
 const source=mode=>command(()=>dash.getByTestId('control-source-select').selectOption(mode),d=>d.sensor_drive===mode);
 const load=name=>command(()=>dash.getByTestId('cnc-load').selectOption(name),d=>d.cnc_load===name&&d.heat_watts===({IDLE:5,NORMAL_LOAD:50,HEAVY_LOAD:225})[name]);
 const auto=()=>command(()=>dash.getByTestId('auto').click(),d=>d.mode==='AUTO'&&d.boost_remaining_ms===0);
 const manualTemperature=async target=>{
  await source('MANUAL');await until(()=>rec.fresh()&&sample().sensor_ok&&!bridge.state.busy&&bridge.state.mode==='MANUAL','bridge releases sensor');
  const n=bridgeEvents.filter(e=>e.type==='sensor').length;
  const changed=await setTemperature(page,target,async()=>rec.fresh()&&rec.latest.sensor_drive==='MANUAL'&&!bridge.state.busy&&await localSession(page,rec.latest));assert.ok(changed,'Manual UI session guard');
  await until(()=>rec.fresh()&&rec.latest.sensor_drive==='MANUAL'&&rec.latest.sensor_ok&&Math.abs(rec.latest.ds18b20_temperature-target)<=0.3,'ESP reads manually changed DS',25000);
  assert.equal(bridgeEvents.filter(e=>e.type==='sensor').length,n,'No bridge write in MANUAL');
  await until(async()=>Math.abs(Number.parseFloat(await dash.getByTestId('temperature').innerText())-target)<=0.3,'Dashboard sensor matches actual DS');
 };
 const model=async()=>{const request=await source('MODEL');await until(()=>rec.fresh()&&rec.latest.sensor_ok&&rec.latest.sensor_drive==='MODEL'&&bridge.state.mode==='MODEL'&&!bridge.state.fault&&bridgeEvents.some(e=>e.type==='readback'&&e.boot===rec.latest.boot_id&&Date.parse(e.at)>=request.at),'MODEL new sensor readback after execution');};
 const boost=async(seconds,{cool=true}={})=>{
  const before={...sample()},begin=rec.frames.length;
  const request=await command(()=>dash.getByTestId(seconds===60?'boost60':'boost').click(),d=>d.mode==='BOOST'&&d.pwm_raw===255&&d.boost_remaining_ms>0&&d.boost_remaining_ms<=seconds*1000);
  await until(()=>rec.fresh()&&rec.latest.boot_id===before.boot_id&&rec.latest.uptime_ms>before.uptime_ms+seconds*1000&&rec.latest.mode==='AUTO'&&rec.latest.boost_remaining_ms===0,'BOOST '+seconds+' expires',seconds*7000+30000);
  const during=rec.frames.slice(begin).filter(d=>d.state==='BOOST');assert.ok(during.length>=2);assert.ok(during.every(d=>d.pwm_raw===255));assert.ok(during.at(-1).boost_remaining_ms<during[0].boost_remaining_ms);
  if(cool)assert.ok(sample().ds18b20_temperature<before.ds18b20_temperature-0.25,'Actual DS cools, not just chip model');
  await snapshot('boost-'+seconds+'-'+request.payload.id);return {id:request.payload.id,boot:before.boot_id,sensor_before:before.ds18b20_temperature,sensor_after:sample().ds18b20_temperature};
 };
 const restartPreview=async override=>{
  assert.equal(page.url().split(/[?#]/)[0],cfg.projectUrl);const previous=rec.latest?.boot_id;
  await page.getByRole('button',{name:'Stop the simulation',exact:true}).click();await loadWorkspaceFiles(page,{overrides:{'diagram.json':override}});
  await page.getByRole('button',{name:'Start the simulation',exact:true}).click();await verifySerial(page);
  await until(async()=>{const boot=[...(await serial()).matchAll(/\[BOOT\] id=([\w-]+)/g)].at(-1)?.[1];if(boot&&boot!==previous){rec.expectedBoot=boot;return true;}return false;},'verified local new Serial boot',30000);
  await until(()=>rec.fresh()&&rec.latest.boot_id!==previous,'new boot after preview restart',90000);return rec.latest.boot_id;
 };
 try{
  save();log('Subscribing the existing managed MQTT client; initial boot '+expectedBoot);
  const grants=await client.subscribeAsync(cfg.topicRoot+'/#',{qos:1});assert.ok(grants.every(g=>g.qos!==128));
  const recordConsole=consoleRecorder(report,e=>fs.appendFileSync(path.join(dir,'console-summary.jsonl'),JSON.stringify(e)+'\n'));
  const captureConsole=p=>{p.on('pageerror',e=>recordConsole('pageerror',e.message));p.on('console',m=>{if(m.type()==='error')recordConsole('console',m.text());});};captureConsole(page);
  const healthy=await check('fresh_session',async()=>{
   await until(()=>rec.fresh()&&rec.latest.sensor_ok,'fresh ESP32 telemetry, not retained',90000);assert.ok(await localSession(page,sample()),'Local Serial matches MQTT session');
   const runtime=await(await fetch('http://127.0.0.1:'+cfg.nodeRedPort+'/flows')).json(),nodes=Array.isArray(runtime)?runtime:runtime.flows;
   for(const expected of JSON.parse(fs.readFileSync(path.join(root,'runtime/flows.json'))).filter(n=>n.type==='function'))assert.equal(nodes.find(n=>n.id===expected.id)?.func,expected.func);
   ({page:dash}=await createDashboard(page,'http://127.0.0.1:'+cfg.nodeRedPort+'/dashboard/cnc'));captureConsole(dash);await until(()=>dash.getByTestId('boost').isEnabled(),'Dashboard fresh controls',20000);await snapshot('startup');return {boot:sample().boot_id,url:page.url()};
  });
  if(!healthy){for(const id of ['bridge_5_cycles','boost10','boost60','boost_repeated','refresh_boost','heavy_overheat','manual_hysteresis','sensor_fault','bridge_reconnect','esp_mqtt_reconnect','stale_resume','stability10min'])blocked(id,'No verified fresh device; no acceptance commands sent');return report;}
  await check('bridge_5_cycles',async()=>{
   await load('NORMAL_LOAD');await auto();const cycles=[];
   for(const temperature of [50,52,54,56,58]){
    await manualTemperature(temperature);const offset=bridgeEvents.length;await model();
    await until(()=>rec.fresh()&&Math.abs(rec.latest.ds18b20_temperature-temperature)>=0.25&&bridgeEvents.slice(offset).some(e=>e.type==='readback'&&e.boot===rec.latest.boot_id),'MODEL changes real DS after MANUAL',45000);
    assert.equal(bridge.state.fault,false);const writes=bridgeEvents.slice(offset).filter(e=>e.type==='sensor');assert.ok(writes.length);assert.equal(new Set(writes.map(e=>e.boot+':'+e.seq)).size,writes.length);
    cycles.push({manual:temperature,sensor:sample().ds18b20_temperature,model:sample().chip_temperature,boot:sample().boot_id,seq:sample().seq});await snapshot('cycle-'+cycles.length);
   }return cycles;
  });
  await check('boost10',async()=>{await manualTemperature(45);await model();return boost(10);});await check('boost60',()=>boost(60));
  await check('boost_repeated',async()=>{
   const first=await command(()=>dash.getByTestId('boost').click(),d=>d.mode==='BOOST'&&d.pwm_raw===255),start=sample().uptime_ms;
   await until(()=>rec.fresh()&&sample().uptime_ms>=start+2000,'BOOST advances');const second=await command(()=>dash.getByTestId('boost').click(),d=>d.mode==='BOOST'&&d.pwm_raw===255);assert.notEqual(first.payload.id,second.payload.id);
   await until(()=>rec.fresh()&&sample().mode==='AUTO'&&sample().boost_remaining_ms===0,'repeated BOOST expires',90000);return [first.payload.id,second.payload.id];
  });
  await check('refresh_boost',async()=>{await dash.reload();await until(()=>dash.getByTestId('boost').isEnabled(),'Dashboard fresh after refresh');return boost(10,{cool:false});});
  await check('heavy_overheat',async()=>{
   await model();await load('HEAVY_LOAD');const initial={...sample()};await command(()=>dash.getByTestId('boost60').click(),d=>d.mode==='BOOST'&&d.pwm_raw===255);
   await until(()=>rec.fresh()&&sample().ds18b20_temperature>=60&&sample().state==='OVERHEAT'&&sample().pwm_raw===255,'HEAVY225 real DS60/OVERHEAT',210000);assert.ok(sample().ds18b20_temperature>initial.ds18b20_temperature);
   await until(async()=>/\[BUZZER\] pattern=OVERHEAT tone=2400Hz/.test(await serial()),'actual Serial buzzer activation');
   await until(async()=>(await dash.getByTestId('state').innerText()).trim()==='OVERHEAT','Dashboard actual overheat');await auto();assert.equal(sample().state,'OVERHEAT');assert.equal(sample().pwm_raw,255);
   await snapshot('heavy-overheat');return {heat_watts:sample().heat_watts,sensor:sample().ds18b20_temperature,buzzer:'Serial tone2400Hz; audible output not independently measured'};
  });
  await check('manual_hysteresis',async()=>{
   await manualTemperature(62);await until(()=>sample().state==='OVERHEAT'&&sample().pwm_raw===255,'manual overheat');await auto();assert.equal(sample().state,'OVERHEAT');
   await command(()=>dash.getByTestId('boost').click(),d=>d.mode==='BOOST'&&d.state==='OVERHEAT'&&d.pwm_raw===255);await manualTemperature(58);assert.equal(sample().state,'OVERHEAT');await snapshot('hysteresis-58');
   await manualTemperature(57);await until(()=>rec.fresh()&&sample().state!=='OVERHEAT','hysteresis clears at57');await auto();await load('NORMAL_LOAD');await model();await snapshot('hysteresis-recovered');
  });
  await check('sensor_fault',async()=>{
   const broken=JSON.parse(diagram),before=broken.connections.length;broken.connections=broken.connections.filter(c=>!((c[0]==='ds1:DQ'&&c[1]==='esp:D4')||(c[1]==='ds1:DQ'&&c[0]==='esp:D4')));assert.equal(broken.connections.length,before-1);
   diagramChanged=true;try{await restartPreview(JSON.stringify(broken,null,2)+'\n');await until(()=>rec.fresh()&&!sample().sensor_ok&&sample().state==='SENSOR_FAULT'&&sample().pwm_raw===255,'actual DS nonresponse safe PWM');await snapshot('sensor-disconnected');}
   finally{await restartPreview(diagram);diagramChanged=false;}
   await until(()=>rec.fresh()&&sample().sensor_ok&&sample().state==='AUTO','real sensor restored');await snapshot('sensor-restored');return {mechanism:'Preview-only DS wire removal; restored original diagram; never Cloud Save'};
  });
  await check('bridge_reconnect',async()=>{
   await model();await auto();const n=bridgeEvents.filter(e=>e.type==='sensor').length,echoes=bridgeEvents.filter(e=>e.type==='readback').length;
   try{await client.endAsync(true);await sleep(6000);assert.equal(bridgeEvents.filter(e=>e.type==='sensor').length,n);assert.equal((await dash.getByTestId('state').innerText()).trim(),'AUTO');await snapshot('bridge-stopped');}
   finally{if(!isClosing()){client.reconnect();await waitForMqtt(client);await client.subscribeAsync(cfg.topicRoot+'/#',{qos:1});}}
   await until(()=>rec.fresh()&&bridgeEvents.filter(e=>e.type==='readback').length>echoes&&!bridge.state.fault&&bridge.state.mode==='MODEL','bridge fresh recovery');await source('MANUAL');await model();await manualTemperature(45);await model();return boost(10);
  });
  await check('esp_mqtt_reconnect',async()=>{
   const mqtt=require('mqtt'),boot=sample().boot_id,offset=rec.messages.length;let collider;
   try{collider=mqtt.connect('mqtt://'+cfg.broker+':'+cfg.brokerPort,{clientId:cfg.deviceId+'-'+boot,reconnectPeriod:0,connectTimeout:12000});collider.on('error',e=>log('owned device disconnect probe: '+e.message));await waitForMqtt(collider,{timeoutMs:15000});
    await until(()=>rec.messages.slice(offset).some(m=>!m.retain&&m.topic===cfg.topicRoot+'/status'&&m.payload.online===false),'ESP32 actual LWT');await until(()=>dash.getByTestId('boost').isDisabled(),'Dashboard offline');await snapshot('esp-mqtt-offline');
   }finally{if(collider)await collider.endAsync(true);}
   const released=Date.now();await until(()=>rec.fresh()&&rec.latest.boot_id===boot&&rec.frames.at(-1).received_at>released,'ESP reconnect fresh telemetry',90000);await until(()=>dash.getByTestId('boost').isEnabled(),'Dashboard recovered');assert.equal(sample().mode,'AUTO');await snapshot('esp-mqtt-recovered');
  });
  const pause=page.getByRole('button',{name:/^Pause(?: the simulation)?$/i});
  if(await pause.count()===1)await check('stale_resume',async()=>{
   const previous=sample().seq;try{await pause.click();await until(()=>dash.getByTestId('boost').isDisabled(),'stale masks controls',15000);await snapshot('paused-stale');}
   finally{const resume=page.getByRole('button',{name:/^Resume(?: the simulation)?$/i});if(await resume.count()===1)await resume.click();}
   await until(()=>rec.fresh()&&sample().seq>previous&&sample().sensor_ok,'resume fresh data',90000);await until(()=>dash.getByTestId('boost').isEnabled(),'Dashboard resumed');
  });else blocked('stale_resume','No unambiguous supported Pause control; did not guess controls');
  await check('node_red_mqtt_disconnect',()=>nodeRedProbe({cfg,runtimeFile:path.join(root,'runtime/flows.json')},async({disconnect,connect})=>{
   await auto();const before={...sample()};await disconnect();await until(()=>dash.getByTestId('boost').isDisabled(),'Node-RED broker disconnect disables commands');
   await until(async()=>(await dash.locator('.health').innerText()).includes('MQTT OFFLINE'),'Dashboard distinguishes broker offline');
   await until(()=>rec.fresh()&&sample().boot_id===before.boot_id&&sample().seq>before.seq,'ESP telemetry continues while only Node-RED is offline');await snapshot('node-red-mqtt-offline');
   await connect();await until(()=>dash.getByTestId('boost').isEnabled(),'Node-RED restored on fresh telemetry',90000);assert.equal(sample().mode,'AUTO');await snapshot('node-red-mqtt-recovered');return {boot:sample().boot_id,method:'Temporary inject/action nodes; original flow restored and verified'};
  }));
  await check('stability10min',async()=>{
   await model();await load('NORMAL_LOAD');await auto();const start=Date.now(),boot=sample().boot_id,offset=rec.frames.length,errors=report.pageerror_total;let cycles=0;
   while(Date.now()-start<600000){
    await load(['IDLE','NORMAL_LOAD','HEAVY_LOAD'][cycles%3]);await boost(10,{cool:false});if(cycles%3===1){await source('MANUAL');await model();}
    const end=Math.min(start+600000,Date.now()+20000);while(Date.now()<end){assert.ok(rec.fresh(),'No stale interval in stability');assert.equal(bridge.state.fault,false);assert.equal(bridge.state.mode,'MODEL');assert.equal(sample().boot_id,boot);assert.ok(hasRecentReadback(bridgeEvents,boot,Date.now(),readbackBudget(rec.frames,boot)),'MODEL requires real DS readback within measured sample cadence + existing transport deadline');await sleep(1000);}cycles++;
   }
   const frames=rec.frames.slice(offset);for(let i=1;i<frames.length;i++)assert.ok(frames[i].received_at-frames[i-1].received_at<5000,'Telemetry gaps below stale threshold');assert.equal(report.pageerror_total,errors,'No unhandled page errors during stability');
   await snapshot('stability-10min');return {elapsed_ms:Date.now()-start,frames:frames.length,cycles,console_total:report.console_total,console_overflow:report.console_overflow};
  });
 }catch(e){report.fatal=e.message;log('Fatal '+e.message);}
 finally{
  if(diagramChanged&&!isClosing())try{await restartPreview(diagram);diagramChanged=false;}catch(e){report.restore_diagram_error=e.message;}
  if(dash&&!isClosing())await check('final_demo',async()=>{await load('NORMAL_LOAD');if(bridge.state.fault){await source('MANUAL');await until(()=>rec.fresh()&&sample().sensor_drive==='MANUAL'&&sample().sensor_ok&&!bridge.state.fault,'healthy manual recovery');}await model();await auto();await until(()=>rec.fresh()&&sample().sensor_ok&&sample().sensor_drive==='MODEL'&&sample().state==='AUTO'&&bridge.state.mode==='MODEL'&&!bridge.state.fault,'safe demo state',180000);await snapshot('final-demo');return {...sample()};});
  else blocked('final_demo','No verified Dashboard control to restore demo state');
  if(!report.checks.some(c=>c.id==='node_red_mqtt_disconnect'))blocked('node_red_mqtt_disconnect','No verified session; temporary probe not deployed');
  blocked('launcher_ctrl_c_3_cycles','Three actual terminal Ctrl+C/start cycles and port/process observations still required; no forced kill or IPC mislabeled as Ctrl+C.');
  report.checks.push({id:'invalid_sensor_value',status:'NOT RUN',reason:'Verified DS UI -55..125 contains valid values only; no invented invalid API.'});
  report.finished=new Date().toISOString();report.frames=rec.frames.length;report.bridge_events=bridgeEvents;report.current_boot=rec.latest?.boot_id;save();
  fs.writeFileSync(path.join(root,'evidence/latest-acceptance-live.json'),JSON.stringify({directory:dir,result:path.join(dir,'results.json'),finished:report.finished,ready_for_demo:false},null,2));
  client.off('message',message);log('FINISHED; review '+path.join(dir,'results.json')+'; no automatic READY claim.');
 }return report;
}
module.exports={runAcceptance};
