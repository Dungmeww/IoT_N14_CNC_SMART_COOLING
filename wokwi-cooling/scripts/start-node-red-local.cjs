'use strict';
// Separate real Local runtime. Default HiveMQ start.cjs is never invoked.
const fs=require('node:fs'),path=require('node:path'),{spawn,spawnSync}=require('node:child_process');
const {finished}=require('node:stream/promises'),{createHash}=require('node:crypto');
const {loadMqttProfile}=require('./mqtt-profile.cjs'),{withMqttCredential}=require('./mqtt-credentials.cjs');
const {buildWokwiFlow}=require('./build-flow.cjs'),{acquire,assertPortFree}=require('./ownership.cjs');
// Nạp profile Local, tách runtime/log khỏi HiveMQ.
const root=path.resolve(__dirname,'..'),profile=loadMqttProfile('local');
const runtime=profile.paths.runtimeDir,logs=profile.paths.logsDir,file=path.join(runtime,'flows.json');
let child,release,log,logDone,fd,closing=false,closed,baseFlow,temporaryTaps=false,stopTimer;
const report={profile:'local',userDir:runtime,broker:'127.0.0.1:1883',account:'cnc_server',ready:false};
// Nhận yêu cầu dừng, chuyển tiếp đến đúng Node-RED con.
function stop(){
  if(closing)return;closing=true;
  if(child?.connected){child.send('shutdown');stopTimer=setTimeout(()=>{if(child.exitCode===null){report.forcedKill=true;child.kill();}},15000);}
  else if(!child)finish(0);
}
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,stop);
process.on('message',m=>{if(m==='shutdown')stop();});
function send(type,details={}){if(process.connected)process.send({type,...details});}
// Đóng log, trả mã thoát và giải phóng khóa của phiên.
async function finish(code){
  if(closed)return;closed=true;
  clearTimeout(stopTimer);code=process.exitCode||code;
  if(log){log.end();try{await logDone;}catch{code=1;}try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
  // Observation nodes were only deployed for this verification; retain the
  // normal Local flow after the process has stopped, with broker ID unchanged.
  if(temporaryTaps&&baseFlow&&child?.exitCode!==null){fs.writeFileSync(file,JSON.stringify(baseFlow,null,2)+'\n');report.observationTapsRemoved=true;}
  report.stopped=new Date().toISOString();report.exitCode=code;
  if(fs.existsSync(runtime))fs.writeFileSync(path.join(runtime,'local-session.json'),JSON.stringify(report,null,2)+'\n');
  release?.();send('stopped',report);if(process.connected)process.disconnect();process.exitCode=code||0;
}
// Gọi Admin API trên loopback để kiểm flow đang triển khai.
async function api(method,body){
  const response=await fetch('http://127.0.0.1:'+profile.nodeRed.port+'/flows',{method,headers:{'Node-RED-API-Version':'v2','Content-Type':'application/json'},body,signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('Local deployment rejected');return response.json();
}
function observationFlow(flow){
  const out=structuredClone(flow),z=out.find(n=>n.type==='tab').id;
  for(const [id,source,filename] of [['local_rx_capture','wokwi_n14_telemetry','observed-telemetry.json'],['local_view_capture','wokwi_n14_engine','observed-view.json']]){
    out.find(n=>n.id===source).wires[0].push(id);
    out.push({id,z,type:'file',name:'Temporary Local observation',filename:path.join(runtime,filename),filenameType:'str',appendNewline:true,createDir:true,overwriteFile:'true',encoding:'utf8',x:1200,y:450,wires:[]});
  }return out;
}
(async()=>{try{
  // Từ chối mở trùng Node-RED hoặc dùng cổng đang bận.
  release=acquire('node-red');await assertPortFree(profile.nodeRed.port);
  const ps=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
  // Chuẩn bị kho credential mã hóa riêng bằng cơ chế private hiện có.
  const setup=spawnSync(ps,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'node-red-local-key.ps1')],
    {windowsHide:true,stdio:['pipe','pipe','pipe'],timeout:20000,maxBuffer:20000,input:JSON.stringify({schemaVersion:1,operation:'prepare',expectedRoot:profile.paths.privateRoot})});
  if(setup.error||setup.status!==0||setup.stderr.length)throw Error('Private storage failed');
  report.storage=JSON.parse(setup.stdout.toString());
  if(report.storage.status!=='LOCAL_NODE_RED_STORAGE_READY')throw Error('Private storage audit failed');
  const first=!fs.existsSync(file);
  if(first)fs.writeFileSync(file,'[]\n',{flag:'wx'});
  else if(!fs.existsSync(path.join(runtime,'flows_cred.json'))||JSON.parse(fs.readFileSync(file)).length===0)throw Error('Incomplete existing Local runtime');
  // Tạo flow dự kiến với broker Local và topic nghiệp vụ giữ nguyên.
  baseFlow=buildWokwiFlow({broker:profile.broker.windowsHost,brokerPort:profile.broker.port,topicRoot:profile.topicRoot,deviceId:profile.deviceId,
    runtimeDir:runtime,logFile:path.join(logs,'history.jsonl'),brokerName:'Wokwi · Mosquitto Local',flowNote:'WOKWI → Mosquitto Local → CNC Monitor',telegramAlerts:true});
  // Client Node-RED dùng ID riêng, khác ESP32 và runner.
  baseFlow.find(n=>n.type==='mqtt-broker').clientid='n14-cnc-server-local';
  report.flowSha256=createHash('sha256').update(JSON.stringify(baseFlow)).digest('hex');
  fd=fs.openSync(path.join(logs,'node-red-'+Date.now()+'.log'),'ax');log=fs.createWriteStream('',{fd,autoClose:false});logDone=finished(log);logDone.catch(()=>{});
  // Lọc tùy chọn debug trước khi chạy Node-RED.
  const env={...process.env};for(const k of Object.keys(env))if(/^(DEBUG|NODE_DEBUG|NODE_OPTIONS|TELEGRAM_BOT_TOKEN)$/i.test(k))delete env[k];
  // Token DPAPI chỉ nạp từ hồ sơ Local private; không in vào flow, log hay URL cấu hình.
  const tokenFile=path.join(profile.paths.privateRoot,'telegram-token.dpapi');
  if(fs.existsSync(tokenFile)){
    const tokenRead=spawnSync(ps,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'telegram-token.ps1'),'-Mode','Read'],
      {windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:15000,maxBuffer:256});
    if(tokenRead.error||tokenRead.status!==0||tokenRead.stderr.length||!/^[0-9]{6,20}:[A-Za-z0-9_-]{25,100}$/.test(tokenRead.stdout.toString('ascii'))){
      tokenRead.stdout?.fill(0);throw Error('Private Telegram token invalid');
    }
    env.TELEGRAM_BOT_TOKEN=tokenRead.stdout.toString('ascii');tokenRead.stdout.fill(0);
  }
  // Chạy Node-RED với userDir private và settings Local.
  child=spawn(process.execPath,[path.resolve(root,'../node_modules/node-red/red.js'),'--userDir',runtime,'--settings',path.join(root,'node-red/local-settings.cjs'),'--port',String(profile.nodeRed.port)],
    {cwd:runtime,env,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe','ipc']});
  report.nodeRedPid=child.pid;child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false});
  child.on('error',()=>finish(1));child.on('close',code=>finish(code??1));
  const adminReadyDeadline=Date.now()+120000;
  let loaded;while(!closing&&Date.now()<adminReadyDeadline){
    if(child.exitCode!==null)throw Error('Local runtime exited');
    try{loaded=await api('GET');break;}catch{await new Promise(r=>setTimeout(r,500));}
  }
  if(closing)return;if(!loaded)throw Error('Local Admin API not ready');
  if(first){
    if(loaded.flows.length!==0)throw Error('Expected empty Local runtime');
    const deployFlow=process.argv.includes('--observe-telemetry')?observationFlow(baseFlow):baseFlow;
    temporaryTaps=process.argv.includes('--observe-telemetry');
    // Lần khởi tạo đầu cấp tài khoản cnc_server qua kênh private, không in mật khẩu.
    await withMqttCredential('local','server',async credential=>{
      const body=Buffer.from(JSON.stringify({rev:loaded.rev,flows:deployFlow,credentials:{wokwi_n14_broker:{user:credential.username,password:credential.password.toString('ascii')}}}));
      try{await api('POST',body);}finally{body.fill(0);}
    });
  }else{
    // Existing encrypted stores/flows are never overwritten on a normal start.
    // Lần chạy sau phải khớp source; không tự ghi đè flow khác.
    if(JSON.stringify(loaded.flows)!==JSON.stringify(baseFlow))throw Error('Existing Local flow differs');
    if(process.argv.includes('--observe-telemetry')){
      const body=Buffer.from(JSON.stringify({rev:loaded.rev,flows:observationFlow(baseFlow)}));
      try{await api('POST',body);temporaryTaps=true;}finally{body.fill(0);}
    }
  }
  const deployed=await api('GET'),broker=deployed.flows.find(n=>n.id==='wokwi_n14_broker');
  if(broker?.broker!=='127.0.0.1'||Number(broker.port)!==1883||!deployed.flows.find(n=>n.id==='wokwi_n14_engine'))throw Error('Local flow verification failed');
  // Chỉ kiểm cấu trúc kho credential đã mã hóa, không xuất mật khẩu.
  const enc=JSON.parse(fs.readFileSync(path.join(runtime,'flows_cred.json')));
  if(Object.keys(enc).length!==1||typeof enc.$!=='string')throw Error('Encrypted credential store missing');
  report.encryptedCredentialStore=true;report.ready=true;report.observationTaps=temporaryTaps;report.started=new Date().toISOString();
  fs.writeFileSync(path.join(runtime,'local-session.json'),JSON.stringify(report,null,2)+'\n');
  // Báo launcher biết Node-RED đã sẵn sàng.
  console.log('LOCAL_NODE_RED_READY: 127.0.0.1:'+profile.nodeRed.port+'; private userDir; cnc_server; encrypted store');send('ready',report);
}catch{console.error('Local Node-RED startup failed (details redacted; raw diagnostics private)');process.exitCode=1;if(child){stop();}else await finish(1);}})();
