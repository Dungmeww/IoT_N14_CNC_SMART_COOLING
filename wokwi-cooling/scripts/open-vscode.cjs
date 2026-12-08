const fs=require('node:fs'),path=require('node:path'),mqtt=require('mqtt');
const {VscodeSession}=require('./vscode-session.cjs'),{attachDs18b20Bridge}=require('./ds18b20-boost.cjs');
const {verifyBuild}=require('./read-vscode-serial.cjs'),{waitForMqtt}=require('./mqtt-ready.cjs'),{acquire,checkOtherSimulator}=require('./ownership.cjs');
const defaults=require('../config.json'),root=path.resolve(__dirname,'..');
const {loadMqttProfile,profileNameFromArgs}=require('./mqtt-profile.cjs'),{withMqttCredential}=require('./mqtt-credentials.cjs');
// Tổng hợp trạng thái bridge, chỉ công bố Boot khi Serial/MQTT còn khớp và mới.
function bridgeSnapshot({state,session,phase,lastMqtt,now=Date.now(),pid=process.pid}){
 const serial=session?.latest,fresh=session?.connected&&serial&&now-serial.received_at_ms>=0&&now-serial.received_at_ms<2000;
 const matched=!state||(state.boot===session?.boot&&lastMqtt?.boot_id===session?.boot);
 return {...(state||{mode:'UNKNOWN',fault:false,busy:false}),boot:fresh&&matched?session.boot:null,reason:!fresh?(phase==='stopped'?'runner stopped':'Serial unavailable / stale'):!matched?'confirming Serial/MQTT boot':state?.reason||phase,at:now,transport:'VSCODE_RFC2217_UIA',runner_pid:pid,serial_seq:serial?.seq??null,mqtt_seq:lastMqtt?.seq??null};
}
async function main(){
 const args=process.argv.slice(2),profile=loadMqttProfile(profileNameFromArgs(args)),local=profile.name==='local';
 const buildFlags=args.filter(a=>a==='--build-id');
 if(buildFlags.length>1||(!local&&buildFlags.length))throw Error('Invalid build selection');
 const buildId=local&&buildFlags.length===1?args[args.indexOf('--build-id')+1]:undefined;
 // Kiểm firmware ghim rồi lấy khóa phiên Wokwi.
 const verified=verifyBuild(local?{profile:'local',buildId}:undefined),release=acquire('wokwi-session');
 const cfg={...defaults,broker:profile.broker.windowsHost,brokerPort:profile.broker.port,topicRoot:profile.topicRoot,deviceId:profile.deviceId};
 const id=new Date().toISOString().replace(/[-:.]/g,''),directory=local?path.join(profile.paths.logsDir,'vscode-runner',id):path.join(root,'evidence/vscode-runner',id),runtime=profile.paths.runtimeDir;
 if(local&&(!fs.existsSync(profile.paths.logsDir)||!fs.existsSync(runtime))){release();throw Error('Prepare Local Node-RED storage first');}
 fs.mkdirSync(directory,{recursive:true});fs.mkdirSync(runtime,{recursive:true});
 for(const n of ['bridge-state.json','last-telemetry.json'])if(fs.existsSync(path.join(runtime,n)))fs.copyFileSync(path.join(runtime,n),path.join(directory,'before-'+n));
 // Lưu log Serial, MQTT và bridge trong thư mục riêng của phiên.
 const append=(name,data)=>fs.appendFileSync(path.join(directory,name),typeof data==='string'?data:JSON.stringify(data)+'\n');
 let client,session,bridge,heartbeat,passwordCopy,pendingMqtt=null,closing=false,phase='starting',lastMqtt=null,boot=null;
 // Best-effort Local-only diagnostics: fixed metadata, no error text or secrets.
 // Synchronous appends bracket cleanup without timers, retries or new exit hooks.
 let cleanupStep=0;
 const cleanupMark=(stage,reason)=>{
  if(!local)return;
  try{append('cleanup.jsonl',{at:new Date().toISOString(),pid:process.pid,step:++cleanupStep,stage,
   ...(reason===undefined?{}:{reason:['shutdown','SIGINT','SIGTERM','parent shutdown','state publication error','error'].includes(reason)?reason:'other',already_closing:closing})});}catch{}
 };
 // Local MQTT can arrive before the matching RFC2217 frame. Keep its original
 // receive time and wait only for the unchanged Serial identity/freshness guard.
 // Chỉ nhận mẫu MQTT còn mới và khớp Serial của phiên.
 const recordMqtt=(d,receivedAt)=>{
  if(closing||Date.now()-receivedAt>500||!session?.checkSession(d))return false;
  lastMqtt=d;fs.writeFileSync(path.join(runtime,'last-telemetry.json'),JSON.stringify({received_at:receivedAt,retain:false,payload:d}));return true;
 };
 const checkBridgeSession=async(s,d)=>{
  const deadline=Date.now()+(local?500:0);
  while(!closing){if(s.checkSession(d))return true;if(Date.now()>=deadline)return false;await new Promise(r=>setTimeout(r,25));}
  return false;
 };
 const result={started:new Date().toISOString(),profile:profile.name,verified_build:verified,commands_published:0,readbacks:0,bridge_faults:0};
 // Công bố trạng thái bằng tệp tạm rồi đổi tên nguyên tử.
 const publishState=()=>{
  const state=bridgeSnapshot({state:bridge?.state,session,phase,lastMqtt});
  const file=path.join(runtime,'bridge-state.json'),temp=file+'.new',text=JSON.stringify(state);
  for(let attempt=0;;attempt++){
   let renaming=false;
   try{fs.writeFileSync(temp,text);renaming=true;fs.renameSync(temp,file);return state;}
   catch(e){
    // Chỉ thử lại lỗi rename EPERM Local đã xác định; lỗi khác vẫn dừng an toàn.
    if(!local||process.platform!=='win32'||!renaming||e.code!=='EPERM'||attempt>=3)throw e;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,5*(2**attempt));
   }
  }
 };
 // Shutdown thu hồi quyền ghi, đóng kết nối và giải phóng khóa.
 const stop=async(reason='shutdown')=>{
  cleanupMark('stop.enter',reason);
  if(closing)return;closing=true;pendingMqtt=null;phase='stopped';clearInterval(heartbeat);
  cleanupMark('heartbeat.cleared');
  try{
   cleanupMark('bridge.dispose.begin');
   // Ngừng bridge trước khi chờ thao tác ghi đang chạy kết thúc.
   bridge?.dispose();
   cleanupMark('bridge.dispose.done');
   if(session){
    cleanupMark('session.drain.begin');
    const start=Date.now();while(session.active&&Date.now()-start<13000)await new Promise(r=>setTimeout(r,50));
    cleanupMark('session.drain.done');
    cleanupMark('session.close.begin');session.close();cleanupMark('session.close.done');
   }
  }finally{
   try{cleanupMark('mqtt.end.begin');if(client)await new Promise(r=>client.end(true,r));cleanupMark('mqtt.end.done');}
   finally{
    cleanupMark('mqtt.end.finally');
    cleanupMark('credentials.clear.begin');
    // Xóa bản sao mật khẩu trong bộ nhớ khi dừng.
    passwordCopy?.fill(0);if(client?.options)client.options.password=undefined;
    cleanupMark('credentials.clear.done');
    try{
     try{cleanupMark('state.publish.begin');publishState();cleanupMark('state.publish.done');}catch(e){cleanupMark('state.publish.error');result.error=result.error||e.message;process.exitCode=1;console.error(e.message);}
     result.finished=new Date().toISOString();result.stop_reason=reason;result.boot_id=boot;result.serial_payload_bytes_written=session?.payloadBytesWritten||0;
     cleanupMark('result.write.begin');
     fs.writeFileSync(path.join(directory,'result.json'),JSON.stringify(result,null,2)+'\n');
     cleanupMark('result.write.done');
    }finally{
     cleanupMark('ownership.release.begin');release();cleanupMark('ownership.release.done');
     if(process.connected){cleanupMark('ipc.disconnect.begin');process.disconnect();cleanupMark('ipc.disconnect.done');}
    }
   }
  }
  cleanupMark('stop.done');
 };
 const stopSafely=reason=>stop(reason).catch(e=>{cleanupMark('stop.error');console.error(e.message);process.exitCode=1;});
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>stopSafely(signal));process.on('message',m=>{if(m==='shutdown')stopSafely('parent shutdown');});
 const delay=ms=>new Promise(r=>setTimeout(r,ms));
 try{
  await checkOtherSimulator();if(closing)return;
  // Lấy credential cnc_server private cho runner; không đổi tài khoản ESP32.
  await withMqttCredential(profile.name,'server',credential=>{
   if(credential)passwordCopy=Buffer.from(credential.password);
   // Kết nối MQTT để theo dõi số đo; runner không phát lệnh điều khiển.
   client=mqtt.connect(`mqtt://${cfg.broker}:${cfg.brokerPort}`,{clientId:(local?'cnc-vscode-local-runner-':'cnc-vscode-runner-')+Date.now(),reconnectPeriod:1000,connectTimeout:12000,
    ...(credential?{username:credential.username,password:passwordCopy}:{})});
  });
  let preflight=true,conflict=false;
  client.on('error',e=>append('mqtt-errors.jsonl',{at:new Date().toISOString(),message:e.message}));
  client.on('message',(topic,bytes,packet={})=>{
   let d;try{d=JSON.parse(bytes);}catch{return;}
   append('mqtt.jsonl',{at:new Date().toISOString(),topic,retain:!!packet.retain,payload:d});
   // Chỉ nhận telemetry Wokwi mới, đúng device và phiên bản firmware.
   if(topic!==cfg.topicRoot+'/telemetry'||packet.retain||d.device_id!==cfg.deviceId||d.source!=='WOKWI'||d.firmware_revision!=='ds-loop-v1')return;
   if(preflight)conflict=true;
   if(local){const receivedAt=Date.now();pendingMqtt=recordMqtt(d,receivedAt)?null:{d,receivedAt};}
   else if(session?.checkSession(d)){lastMqtt=d;fs.writeFileSync(path.join(runtime,'last-telemetry.json'),JSON.stringify({received_at:Date.now(),retain:false,payload:d}));}
  });
  await waitForMqtt(client);await client.subscribeAsync(cfg.topicRoot+'/telemetry',{qos:1});await delay(3000);
  if(closing)return;if(conflict)throw Error('An ESP32 is already publishing this topic; start this runner before the intended VS Code simulation');preflight=false;
  // Mở bộ đọc Serial và helper native cho đúng workspace.
  session=new VscodeSession({directory,profile:profile.name,buildId:local?buildId:undefined,onEvent:e=>{append('adapter.jsonl',e);if(e.type==='serial_boot')boot=e.boot;}});
  session.on('wire',data=>fs.appendFileSync(path.join(directory,'wire.bin'),data));session.on('line',line=>append('serial.log',line+'\n'));session.on('frame',f=>{
   append('serial-frames.jsonl',f);
   if(local&&pendingMqtt&&(recordMqtt(pendingMqtt.d,pendingMqtt.receivedAt)||Date.now()-pendingMqtt.receivedAt>500))pendingMqtt=null;
  });session.start();
  phase='waiting for VS Code Boot / ds1 popup';publishState();heartbeat=setInterval(()=>{
   try{publishState();}catch(e){console.error(e.message);result.error=e.message;process.exitCode=1;void stopSafely('state publication error');}
  },500);
  const waiting={type:'vscode-waiting',pid:process.pid,directory};if(process.connected)process.send(waiting);
  console.log('VSCODE_WAITING: Start Wokwi in '+session.workspace+' and open ds1 popup.');
  // Chờ số đo hợp lệ và popup ds1 được helper xác minh.
  while(!closing){
   if(session.latest?.sensor_ok){
    const ui=await session.inspect();
    if(closing)break;
    if(!ui.ok){
     // The UI accessibility tree may still be loading during startup.
     // Retry inspection only. Native writes still require verified identity.
     if(ui.error!=='Workspace path could not be verified in the editor accessibility tree')throw Error(ui.error);
     phase='waiting for VS Code workspace accessibility';publishState();
     await delay(500);
     continue;
    }
    if(ui.before!==undefined)break;
   }
   await delay(500);
  }
  if(closing)return;
  // Ghép hai hook: kiểm cùng phiên và ghi ds1 có guard.
  bridge=await attachDs18b20Bridge(session,client,{...cfg,checkSession:checkBridgeSession,write:(s,t,g)=>s.write(t,g),onEvent:e=>{
   session.bridgeEvent(e);append('core-bridge.jsonl',e);
   if(e.type==='readback')result.readbacks++;if(e.type==='error')result.bridge_faults++;
  }});
  // Báo bridge đang hoạt động và lưu vị trí log cho launcher.
  phase='running';publishState();fs.writeFileSync(local?path.join(runtime,'runner-latest.json'):path.join(root,'evidence/vscode-runner/latest.json'),JSON.stringify({directory,pid:process.pid,verified_build:verified},null,2)+'\n');
  if(process.connected)process.send({type:'vscode-ready',boot:session.boot,directory});console.log('VSCODE_READY: MQTT + Serial/helper bridge active; CNC Monitor uses the same Boot.');
 }catch(e){console.error(e.message);result.error=result.error||e.message;process.exitCode=closing?(process.exitCode||0):1;await stop('error');}
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={bridgeSnapshot};
