// Local UI/Node-RED integration only. All device telemetry and ACKs are synthetic.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{chromium}=require('playwright'),mqtt=require('mqtt');
const defaults=require('../config.json'),{buildWokwiFlow}=require('../scripts/build-flow.cjs');
const root=path.resolve(__dirname,'..'),workspace=path.resolve(root,'..');
const dir=path.join(root,'evidence',`synthetic-ui-${Date.now()}`);fs.mkdirSync(dir,{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function freePort(){const s=net.createServer();await new Promise((r,j)=>{s.once('error',j);s.listen(0,'127.0.0.1',r)});const p=s.address().port;await new Promise(r=>s.close(r));return p;}
async function until(fn,label,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return;await wait(100);}throw Error('Timeout: '+label);}
const report={source:'SYNTHETIC ESP32 telemetry/ACK; local Aedes broker, real Node-RED and Chrome; no Wokwi or physical device',started:new Date().toISOString(),checks:[],commands:[]};
let broker,brokerServer,publisher,browser,child,heartbeat,redLog='';
let state={control_source:'SENSOR',cnc_load:'NORMAL_LOAD',heat_watts:50,ambient_temperature:25,temperature:25,filtered:25,chip_temperature:45,
  pwm:30.2,pwm_raw:77,mode:'AUTO',state:'AUTO',sensor_ok:true,ds18b20_temperature:25,ds18b20_ok:true,overheat:false};
let seq=0,boot='synthetic-ui-boot';
;(async()=>{try{
  const mqttPort=await freePort(),redPort=await freePort(),topicRoot=`n14/cnc/ui-synthetic-${Date.now()}`;
  broker=require('aedes')();brokerServer=net.createServer(broker.handle);
  await new Promise((r,j)=>{brokerServer.once('error',j);brokerServer.listen(mqttPort,'127.0.0.1',r)});
  const flow=buildWokwiFlow({broker:'127.0.0.1',brokerPort:mqttPort,topicRoot,logFile:path.join(dir,'history.jsonl')});
  fs.writeFileSync(path.join(dir,'flows.json'),JSON.stringify(flow));
  child=spawn(process.execPath,[path.join(workspace,'node_modules/node-red/red.js'),'-u',dir,'-s',path.join(root,'node-red/settings.cjs'),'-p',String(redPort)],{cwd:workspace,windowsHide:true});
  child.stdout.on('data',b=>redLog+=b);child.stderr.on('data',b=>redLog+=b);child.on('error',e=>redLog+='\nCHILD ERROR '+e.stack);
  await until(()=>redLog.includes('Started flows'),'Node-RED startup',60000);
  publisher=mqtt.connect(`mqtt://127.0.0.1:${mqttPort}`,{reconnectPeriod:1000});
  await new Promise((r,j)=>{publisher.once('connect',r);publisher.once('error',j)});
  const commands=[];
  publisher.on('message',(topic,bytes,packet)=>{if(topic.startsWith(topicRoot+'/cmd/')){try{commands.push({topic,payload:JSON.parse(bytes),retain:packet.retain,qos:packet.qos});}catch{}}});
  await publisher.subscribeAsync(topicRoot+'/cmd/#',{qos:1});
  const deviceId=defaults.deviceId;
  const publish=()=>{
    seq++;
    const modelSource=state.control_source==='THERMAL_SIM';
    const temperature=modelSource?state.temperature:state.ds18b20_temperature;
    const packet={schema:1,device_id:deviceId,boot_id:boot,seq,uptime_ms:seq*1000,temperature,filtered:modelSource?state.filtered:state.ds18b20_temperature,
      pwm:state.pwm,pwm_raw:state.pwm_raw,mode:state.mode,state:state.state,sensor_ok:state.sensor_ok,overheat:state.overheat,boost_remaining_ms:0,
      source:'WOKWI',temperature_source:modelSource?'THERMAL_MODEL':'DS18B20_WOKWI',ds18b20_temperature:state.ds18b20_ok?state.ds18b20_temperature:null,ds18b20_ok:state.ds18b20_ok,
      chip_temperature:state.chip_temperature,chip_temperature_source:'THERMAL_MODEL',heat_watts:state.heat_watts,ambient_temperature:state.ambient_temperature,
      chip_overheat:state.chip_temperature>=60,control_source:state.control_source,cnc_load:state.cnc_load};
    publisher.publish(topicRoot+'/telemetry',JSON.stringify(packet),{qos:1,retain:false});
  };
  heartbeat=setInterval(publish,500);publish();
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:1500,height:1100}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${redPort}/dashboard/cnc`);await page.getByTestId('control-source-select').waitFor();
  await until(async()=>!await page.getByTestId('boost').isDisabled(),'fresh synthetic telemetry');
  assertText(await page.getByTestId('control-source').innerText(),'SENSOR');
  assertText(await page.getByTestId('temperature').innerText(),'25.0');
  assertText(await page.getByTestId('chip-temperature').innerText(),'45.0');
  report.checks.push('PASS labeled SENSOR telemetry renders DS18B20 and separate model temperature');
  async function commandAndAck(commandTopic,predicate,ackMutation,telemetryCheck,label){
    const offset=commands.length;
    const command=await waitForCommand(offset,predicate,label);
    if(!command)throw Error('Missing command: '+label);
    if(command.retain||command.qos!==1||command.payload.device_id!==deviceId||typeof command.payload.id!=='string')throw Error('Bad command envelope: '+label);
    report.commands.push(command);
    ackMutation();publish();
    await publisher.publishAsync(topicRoot+'/ack',JSON.stringify({device_id:deviceId,boot_id:boot,id:command.payload.id,accepted:true,duplicate:false}),{qos:1,retain:false});
    await until(()=>commands.length>=offset+1,label+' command observed');
    await until(()=>telemetryCheck(),label+' telemetry');
    await waitAckFor(command,label);
    return command;
  }
  async function waitForCommand(offset,predicate,label){
    const start=Date.now();while(Date.now()-start<10000){const c=commands.slice(offset).find(predicate);if(c)return c;await wait(50);}throw Error('Timeout MQTT '+label);
  }
  async function waitAckFor(command,label){
    await until(async()=>{
      const row=page.locator('tr').filter({hasText:command.payload.id});
      return (await row.count())>0&&(await row.innerText()).includes('ĐƯỢC CHẤP NHẬN');
    },label+' correlated ACK');
  }
  await page.getByTestId('control-source-select').selectOption('THERMAL_SIM');
  await commandAndAck(topicRoot+'/cmd/simulation',c=>c.topic===topicRoot+'/cmd/simulation'&&c.payload.control_source==='THERMAL_SIM',()=>{
    state.control_source='THERMAL_SIM';state.temperature=45;state.filtered=45;
  },()=>state.control_source==='THERMAL_SIM'&&state.temperature===45,'THERMAL_SIM');
  assertText(await page.getByTestId('control-source').innerText(),'THERMAL_SIM');assertText(await page.getByTestId('temperature').innerText(),'25.0');
  assertText(await page.getByTestId('control-temperature').innerText(),'45.0');
  report.checks.push('PASS source selector publishes /cmd/simulation; UI separates model control value from real DS18B20 field');
  await page.getByTestId('cnc-load').selectOption('HEAVY_LOAD');
  await commandAndAck(topicRoot+'/cmd/simulation',c=>c.topic===topicRoot+'/cmd/simulation'&&c.payload.cnc_load==='HEAVY_LOAD',()=>{
    state.cnc_load='HEAVY_LOAD';state.heat_watts=225;state.chip_temperature=61;state.temperature=61;state.filtered=60;state.state='OVERHEAT';state.overheat=true;state.pwm=100;state.pwm_raw=255;
  },()=>state.cnc_load==='HEAVY_LOAD'&&state.heat_watts===225,'HEAVY_LOAD');
  assertText(await page.getByTestId('state').innerText(),'OVERHEAT');assertText(await page.getByTestId('pwm-raw').innerText(),'255');
  assertText(await page.getByTestId('temperature').innerText(),'25.0');
  report.checks.push('PASS HEAVY_LOAD command is ACK-correlated; synthetic OVERHEAT display stays explicit and DS reading remains independent');
  const beforeBoost=commands.length;
  await page.getByTestId('boost').click();
  const boost=await waitForCommand(beforeBoost,c=>c.topic===topicRoot+'/cmd/boost'&&c.payload.command==='BOOST','BOOST');
  report.commands.push(boost);assert.equal(boost.payload.duration,10);
  state.temperature=50;state.filtered=50;state.chip_temperature=50;state.state='BOOST';state.overheat=false;state.mode='BOOST';state.pwm=100;state.pwm_raw=255;publish();
  await publisher.publishAsync(topicRoot+'/ack',JSON.stringify({device_id:deviceId,boot_id:boot,id:boost.payload.id,accepted:true,duplicate:false}),{qos:1,retain:false});
  await until(async()=>await page.getByTestId('state').innerText()==='BOOST','BOOST display');
  await waitAckFor(boost,'BOOST');
  const autoStart=commands.length;await page.getByTestId('auto').click();
  const auto=await waitForCommand(autoStart,c=>c.topic===topicRoot+'/cmd/mode'&&c.payload.mode==='AUTO','AUTO');
  report.commands.push(auto);state.mode='AUTO';state.state='AUTO';state.pwm=70.2;state.pwm_raw=179;publish();
  await publisher.publishAsync(topicRoot+'/ack',JSON.stringify({device_id:deviceId,boot_id:boot,id:auto.payload.id,accepted:true,duplicate:false}),{qos:1,retain:false});
  await until(async()=>await page.getByTestId('state').innerText()==='AUTO','AUTO display');
  await waitAckFor(auto,'AUTO');
  report.checks.push('PASS BOOST/AUTO continue on legacy topics; device ACK appears separately from telemetry state');
  assert.match(await page.getByTestId('chart-temperature').locator('path').getAttribute('d'),/M.*L/);
  const sensorStart=commands.length;await page.getByTestId('control-source-select').selectOption('SENSOR');
  const sensor=await waitForCommand(sensorStart,c=>c.topic===topicRoot+'/cmd/simulation'&&c.payload.control_source==='SENSOR','SENSOR');
  report.commands.push(sensor);state.control_source='SENSOR';state.temperature=25;state.filtered=25;state.state='AUTO';state.overheat=false;state.pwm=30.2;state.pwm_raw=77;publish();
  await publisher.publishAsync(topicRoot+'/ack',JSON.stringify({device_id:deviceId,boot_id:boot,id:sensor.payload.id,accepted:true,duplicate:false}),{qos:1,retain:false});
  await until(async()=>await page.getByTestId('control-source').innerText()==='SENSOR','SENSOR restored');
  clearInterval(heartbeat);heartbeat=null;
  const reconnectLogStart=redLog.length;
  for(const c of Object.values(broker.clients))c.conn.destroy();
  await new Promise(r=>brokerServer.close(r));
  await until(async()=>await page.getByTestId('boost').isDisabled(),'MQTT transport failure disables controls',8000);
  await new Promise((r,j)=>{brokerServer.once('error',j);brokerServer.listen(mqttPort,'127.0.0.1',r)});
  await until(()=>publisher.connected&&redLog.slice(reconnectLogStart).includes('Connected to broker:'),'MQTT resubscription',45000);
  assert.equal(await page.getByTestId('boost').isDisabled(),true,'reconnect alone must not restore stale controls');
  publish();heartbeat=setInterval(publish,500);
  await until(async()=>!await page.getByTestId('boost').isDisabled(),'fresh telemetry after MQTT reconnect');
  report.checks.push('PASS real MQTT transport interruption/reconnect with local broker; controls recover only after fresh synthetic telemetry');
  // Model input can be invalid while the independent DS18B20 remains healthy.
  state.control_source='THERMAL_SIM';state.temperature=null;state.filtered=null;state.sensor_ok=false;
  state.chip_temperature=140;state.state='SENSOR_FAULT';state.pwm_raw=255;state.pwm=100;publish();
  await until(async()=>await page.getByTestId('control-fault').isVisible(),'model input fault alert');
  assertText(await page.getByTestId('sensor').innerText(),'OK');assertText(await page.getByTestId('pwm-raw').innerText(),'255');
  assertText(await page.getByTestId('temperature').innerText(),'25.0');assertText(await page.getByTestId('chip-temperature').innerText(),'140.0');
  state.control_source='SENSOR';state.sensor_ok=true;state.temperature=25;state.filtered=25;state.chip_temperature=45;state.state='AUTO';state.pwm=30.2;state.pwm_raw=77;publish();
  await until(async()=>await page.getByTestId('state').innerText()==='AUTO','model input fault recovery');
  report.checks.push('PASS model-input SENSOR_FAULT stays connected, shows safe PWM and separate healthy DS18B20, then recovers');
  clearInterval(heartbeat);heartbeat=null;
  await until(async()=>await page.getByTestId('boost').isDisabled(),'stale telemetry watchdog',8000);
  assertText(await page.getByTestId('temperature').innerText(),'—');assert.deepEqual(errors,[]);
  report.checks.push('PASS SENSOR source restored; stale telemetry hides data, disables commands, and UI has no JavaScript errors');
  report.result='PASS';
}catch(e){report.result='FAIL';report.error=e.stack;console.error(e.stack);process.exitCode=1;}
finally{
  if(heartbeat)clearInterval(heartbeat);if(browser)await browser.close();if(publisher)await publisher.endAsync(true);
  if(child){child.kill();await wait(500);}if(brokerServer)await new Promise(r=>broker.close(r));if(brokerServer)await new Promise(r=>brokerServer.close(r));
  report.ended=new Date().toISOString();fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(dir,'node-red.log'),redLog);
  fs.writeFileSync(path.join(root,'evidence/latest-synthetic-ui.json'),JSON.stringify({directory:dir,...report},null,2));console.log(JSON.stringify(report,null,2));
}
})();
function assertText(actual,expected){if(!actual.includes(expected))throw Error(`Expected text ${JSON.stringify(expected)} in ${JSON.stringify(actual)}`);}
