const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto'),mqtt=require('mqtt');
const {VscodeSession}=require('./vscode-session.cjs'),{attachDs18b20Bridge}=require('./ds18b20-boost.cjs');
const {verifyBuild}=require('./read-vscode-serial.cjs'),{waitForMqtt}=require('./mqtt-ready.cjs'),{acquire}=require('./ownership.cjs');
const cfg=require('../config.json'),root=path.resolve(__dirname,'..');
async function main(){
 const verified=verifyBuild(),release=acquire('wokwi-session');
 const id=new Date().toISOString().replace(/[-:.]/g,''),directory=path.join(root,'evidence/vscode-bridge',id);fs.mkdirSync(directory,{recursive:true});
 const report={started:new Date().toISOString(),status:'RUNNING',verified_build:verified,commands:[],telemetry:[],core_events:[],adapter_events:[],dashboard_started:false,boost_sent:false};
 const append=(name,data)=>fs.appendFileSync(path.join(directory,name),typeof data==='string'?data:JSON.stringify(data)+'\n');
 let session,bridge,client,problem=null,boot,preflight=true,conflict=false,manualArmed=false,manualCommand=null;
 const until=async(predicate,timeout,label)=>{const start=Date.now();while(!predicate()){if(problem)throw problem;if(Date.now()-start>timeout)throw Error('Timed out: '+label);await new Promise(r=>setTimeout(r,100));}if(problem)throw problem;};
 const readbacks=()=>report.core_events.filter(e=>e.type==='readback');
 const currentFrames=()=>report.telemetry.filter(d=>d.boot_id===boot);
 const command=async source=>{
  if(!boot||!session.latest||Date.now()-session.latest.received_at_ms>2000)throw Error('No fresh Serial identity for command');
  const payload={id:randomUUID(),device_id:cfg.deviceId,boot_id:boot,control_source:source};
  report.commands.push({at:new Date().toISOString(),topic:cfg.topicRoot+'/cmd/simulation',payload});
  if(source==='MANUAL')manualCommand=payload;
  await new Promise((resolve,reject)=>client.publish(cfg.topicRoot+'/cmd/simulation',JSON.stringify(payload),{qos:1,retain:false},e=>e?reject(e):resolve()));
  console.log('SOURCE_COMMAND '+source+' '+payload.id);return payload;
 };
 try{
  client=mqtt.connect(`mqtt://${cfg.broker}:${cfg.brokerPort}`,{clientId:'cnc-vscode-bridge-probe-'+Date.now(),reconnectPeriod:1000,connectTimeout:12000});
  client.on('error',e=>append('mqtt-errors.jsonl',{at:new Date().toISOString(),message:e.message}));
  client.on('message',(topic,bytes,packet={})=>{
   let d;try{d=JSON.parse(bytes);}catch{return;}
   append('mqtt.jsonl',{at:new Date().toISOString(),topic,retain:!!packet.retain,payload:d});
   if(topic===cfg.topicRoot+'/telemetry'&&!packet.retain&&d.device_id===cfg.deviceId&&d.source==='WOKWI'&&d.firmware_revision==='ds-loop-v1'){
    if(preflight)conflict=true;
    report.telemetry.push({received_at_ms:Date.now(),...d});
    if(boot&&d.boot_id!==boot)problem=Error('Conflicting live MQTT boot');
   }
  });
  await waitForMqtt(client);await client.subscribeAsync([cfg.topicRoot+'/telemetry',cfg.topicRoot+'/cmd/simulation',cfg.topicRoot+'/status'],{qos:1});
  await new Promise(r=>setTimeout(r,3000));if(conflict)throw Error('Existing live ESP32 publishes this topic; no second simulation started');preflight=false;
  session=new VscodeSession({directory,onEvent:e=>{
   report.adapter_events.push(e);append('adapter.jsonl',e);
   if(e.type==='serial_boot'){boot=e.boot;console.log('SERIAL_BOOT '+boot);}
   if(e.type==='helper_start'&&manualArmed&&!manualCommand){manualArmed=false;command('MANUAL').catch(e=>problem=e);}
   if(['helper_applied','helper_cancelled','permit_revoked'].includes(e.type))console.log(JSON.stringify(e));
  }});
  session.on('wire',bytes=>fs.appendFileSync(path.join(directory,'wire.bin'),bytes));session.on('line',line=>append('serial.log',line+'\n'));
  session.on('frame',f=>append('serial-frames.jsonl',f));session.start();
  console.log('WAITING_FOR_VSCODE_BOOT_POPUP: start pinned simulator and open ds1 popup; no Dashboard/BOOST.');
  await until(()=>session.latest?.sensor_ok,180000,'fresh Serial');
  let inspect;const popupStart=Date.now();
  while(true){inspect=await session.inspect();if(!inspect.ok)throw Error(inspect.error);if(inspect.before!==undefined)break;if(Date.now()-popupStart>60000)throw Error('Open ds1 popup before attaching bridge');await new Promise(r=>setTimeout(r,1000));}
  report.native_identity=inspect;report.initial_sensor=session.latest.sensor;
  bridge=await attachDs18b20Bridge(session,client,{...cfg,checkSession:(s,d)=>s.checkSession(d),write:(s,t,g)=>s.write(t,g),onEvent:e=>{
   session.bridgeEvent(e);report.core_events.push(e);append('core-bridge.jsonl',e);
   if(e.type==='error')problem=Error(e.message);
   if(e.type==='readback')console.log('DS_READBACK '+JSON.stringify(e));
  }});
  await until(()=>readbacks().length>=3,30000,'three MODEL readbacks');
  if(!currentFrames().some(d=>d.ds18b20_ok&&Math.abs(d.ds18b20_temperature-report.initial_sensor)>=0.25))throw Error('DS never changed under real MODEL feedback');
  report.initial_model_readbacks=readbacks().slice();manualArmed=true;
  await until(()=>manualCommand&&currentFrames().some(d=>d.sensor_drive==='MANUAL'&&d.last_command_id===manualCommand.id),15000,'MANUAL execution');
  await until(()=>report.adapter_events.some(e=>e.type==='helper_cancelled'&&e.write_applied===false),12000,'pending native write cancellation');
  const manualFrames=currentFrames().filter(d=>d.sensor_drive==='MANUAL'&&d.sensor_ok);const manualSeq=manualFrames[0]?.seq||0;
  await until(()=>currentFrames().filter(d=>d.sensor_drive==='MANUAL'&&d.sensor_ok&&d.seq>=(manualSeq||0)).length>=3,8000,'fresh samples in MANUAL');
  report.manual_confirmation=currentFrames().find(d=>d.sensor_drive==='MANUAL'&&d.last_command_id===manualCommand.id);
  report.manual_samples=currentFrames().filter(d=>d.sensor_drive==='MANUAL'&&d.sensor_ok);
  const manualAt=report.manual_confirmation.received_at_ms;
  if(report.adapter_events.some(e=>e.type==='helper_applied'&&Date.parse(e.at)>manualAt))throw Error('Helper wrote after MANUAL confirmation');
  const count=readbacks().length,resume=await command('MODEL');
  await until(()=>currentFrames().some(d=>d.sensor_drive==='MODEL'&&d.last_command_id===resume.id&&d.sensor_ok),15000,'MODEL resume');
  await until(()=>readbacks().length>=count+3,30000,'MODEL readbacks after MANUAL');
  report.resumed_model_readbacks=readbacks().slice(count);report.final_bridge_state=bridge.state;
  if(bridge.state.fault||bridge.state.mode!=='MODEL'||bridge.state.boot!==boot)throw Error('Bridge did not resume cleanly');
  if(currentFrames().some(d=>d.mode!=='AUTO'||d.boost_remaining_ms!==0))throw Error('Unexpected BOOST/non-AUTO state');
  if(JSON.stringify(verifyBuild())!==JSON.stringify(verified))throw Error('Pinned build changed');
  report.status='PASS_VSCODE_BRIDGE_MODEL_AUTO_MANUAL_CANCEL';
 }catch(e){report.status='FAIL_VSCODE_BRIDGE_MODEL_AUTO_MANUAL_CANCEL';report.error=e.message;
 }finally{
  bridge?.dispose();if(session){const start=Date.now();while(session.active&&Date.now()-start<13000)await new Promise(r=>setTimeout(r,50));session.close();report.serial_payload_bytes_written=session.payloadBytesWritten;}
  if(client)await new Promise(r=>client.end(true,r));release();
  if(report.serial_payload_bytes_written!==undefined&&report.serial_payload_bytes_written!==0){report.status='FAIL_VSCODE_BRIDGE_MODEL_AUTO_MANUAL_CANCEL';report.error='Serial receive-only violation';}
  report.boot_id=boot;report.finished=new Date().toISOString();report.simulation_stopped_at_end=false;
  fs.writeFileSync(path.join(directory,'result.json'),JSON.stringify(report,null,2)+'\n');fs.writeFileSync(path.join(root,'evidence/vscode-bridge/latest.json'),JSON.stringify({status:report.status,result:path.join(directory,'result.json')},null,2)+'\n');
  console.log(JSON.stringify({status:report.status,boot,readbacks:readbacks().length,serial_payload_bytes_written:report.serial_payload_bytes_written,directory,error:report.error}));process.exitCode=report.status.startsWith('PASS')?0:1;
 }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
