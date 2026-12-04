// Standalone native-helper acceptance probe. Never imports Codex/Sky or MQTT.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const {execFile}=require('node:child_process'),{promisify}=require('node:util');
const runFile=promisify(execFile);
const {TelnetReceiver,parseData,verifyBuild}=require('./read-vscode-serial.cjs');
const root=path.resolve(__dirname,'..'),workspace=path.join(root,'firmware');
const helper=path.join(root,'.tools/vscode-sensor-helper.exe');
async function main(){
 const verified=verifyBuild();if(!fs.existsSync(helper))throw Error('Run build-sensor-helper.ps1 first');
 const id=new Date().toISOString().replace(/[-:.]/g,''),evidence=path.join(root,'evidence/vscode-sensor-helper',id);
 fs.mkdirSync(evidence,{recursive:true});
 const guardPath=path.join(evidence,'live-serial-guard.json');
 const raw=fs.openSync(path.join(evidence,'wire.bin'),'wx'),log=fs.openSync(path.join(evidence,'serial.log'),'wx');
 const report={started:new Date().toISOString(),status:'RUNNING',verified_build:verified,helper,steps:[],frames:[],bytes_received:0,payload_bytes_written:0,dashboard_bridge_started:false,boost_sent:false};
 let socket,retry,connected=false,closed=false,boot=null,pending='',problem=null,last=null,lastUi=null,lastAttempt=null;
 const sockets=[];
 function guard(){
  const temp=guardPath+'.new';
  fs.writeFileSync(temp,JSON.stringify({connected,boot,seq:last?.seq||0,received_at_ms:last?.received_at_ms||0}));
  fs.renameSync(temp,guardPath);
 }
 function connect(){
  if(closed)return;const decoder=new TelnetReceiver();pending='';
  socket=net.createConnection({host:'127.0.0.1',port:4000});sockets.push(socket);
  socket.on('connect',()=>{connected=true;try{guard();}catch(e){problem=e;}console.log('SERIAL_CONNECTED receive-only');});
  socket.on('data',chunk=>{
   if(closed)return;report.bytes_received+=chunk.length;fs.writeSync(raw,chunk);pending+=decoder.decode(chunk).toString('utf8');
   if(pending.length>65536){problem=Error('Bounded Serial buffer exceeded');return;}
   while(pending.includes('\n')){
    const at=pending.indexOf('\n'),line=pending.slice(0,at).replace(/\r$/,'');pending=pending.slice(at+1);fs.writeSync(log,line+'\n');
    const b=line.match(/^\[BOOT\] id=([\w-]+)\s/);
    if(b){if(boot&&boot!==b[1])problem=Error('Boot changed');boot=b[1];console.log('SERIAL_BOOT '+boot);}
    const f=parseData(line);if(!f)continue;
    if(!boot||f.boot!==boot||(last&&(f.seq<=last.seq||f.uptime_ms<=last.uptime_ms))){problem=Error('Serial identity mismatch');continue;}
    last={...f,received_at_ms:Date.now()};report.frames.push(last);try{guard();}catch(e){problem=e;}
   }
  });
  socket.on('error',e=>{if(!closed&&e.code!=='ECONNREFUSED')problem=e;});
  socket.on('close',()=>{if(closed)return;if(connected){connected=false;try{guard();}catch{}problem=Error('Serial disconnected');}else retry=setTimeout(connect,250);});
 }
 async function until(predicate,timeout,label){
  const start=Date.now();while(!predicate()){if(problem)throw problem;if(Date.now()-start>timeout)throw Error('Timed out: '+label);await new Promise(r=>setTimeout(r,100));}
  if(problem)throw problem;
 }
 async function callHelper(action,target){
  const args=[action,workspace];if(action==='set')args.push(String(target),guardPath,boot);
  const started=Date.now();
  let result;
  try{result=await runFile(helper,args,{windowsHide:true,timeout:12000,maxBuffer:32768});}
  catch(e){let detail;try{const d=JSON.parse(e.stdout);detail=d.error||[d.phase,d.exception].filter(Boolean).join(': ');}catch{}throw Error(detail||e.message);}
  const response=JSON.parse(result.stdout);if(!response.ok)throw Error(response.error);
  return {...response,elapsed_ms:Date.now()-started};
 }
 connect();console.log('WAITING_FOR_VSCODE_BOOT: start the configured simulator; open ds1 popup once visible.');
 try{
  await until(()=>last?.sensor_ok,180000,'fresh Boot/DATA');
  console.log('SERIAL_READY boot='+boot+'; waiting for DS popup');
  let inspect;
  const start=Date.now();
  while(true){
   inspect=await callHelper('inspect');report.inspect=inspect;
   if(inspect.before!==undefined)break;
   if(Date.now()-start>60000)throw Error('DS popup not open or not uniquely identifiable');
   await new Promise(r=>setTimeout(r,1000));
  }
  for(const target of [45,46,45]){
   if(!connected||Date.now()-last.received_at_ms>2000)throw Error('Stale Serial before native helper call');
   const before=last.seq,requested=Date.now();
   lastAttempt=target;const ui=await callHelper('set',target);lastUi=ui.after;
   await until(()=>report.frames.filter(f=>f.seq>before&&f.sensor_ok&&Math.abs(f.sensor-target)<=0.3).length>=2,10000,'DS readback '+target);
   const matching=report.frames.filter(f=>f.seq>before&&f.sensor_ok&&Math.abs(f.sensor-target)<=0.3).slice(0,2);
   const step={target,requested_at_ms:requested,ui,readback:matching,readback_after_request_ms:matching[0].received_at_ms-requested};
   report.steps.push(step);console.log(JSON.stringify({target,boot,ui_before:ui.before,ui_after:ui.after,helper_ms:ui.elapsed_ms,seq:matching.map(f=>f.seq),sensor:matching.map(f=>f.sensor),chip_model:matching.map(f=>f.chip_model)}));
  }
  if(JSON.stringify(verifyBuild())!==JSON.stringify(verified))throw Error('Pinned source/config/build changed');
  report.status='PASS_STANDALONE_DS1_HELPER_RFC2217';
 }catch(e){report.status='FAIL_STANDALONE_DS1_HELPER_RFC2217';report.error=e.message;
  if(lastAttempt===46&&connected&&!problem){try{report.recovery=await callHelper('set',45);}catch(recovery){report.recovery_error=recovery.message;}}
 }finally{
  report.payload_bytes_written=sockets.reduce((n,s)=>n+s.bytesWritten,0);
  if(report.payload_bytes_written!==0){report.status='FAIL_STANDALONE_DS1_HELPER_RFC2217';report.error='Serial receive-only contract violated';}
  closed=true;clearTimeout(retry);connected=false;try{guard();}catch(e){report.guard_cleanup_error=e.message;}socket?.destroy();fs.closeSync(raw);fs.closeSync(log);
  report.boot_id=boot;report.finished=new Date().toISOString();report.simulation_stopped_at_end=false;
  fs.writeFileSync(path.join(evidence,'result.json'),JSON.stringify(report,null,2)+'\n');
  fs.writeFileSync(path.join(root,'evidence/vscode-sensor-helper/latest.json'),JSON.stringify({status:report.status,result:path.join(evidence,'result.json')},null,2)+'\n');
  console.log(JSON.stringify({status:report.status,boot,steps:report.steps.length,payload_bytes_written:report.payload_bytes_written,evidence,error:report.error}));
  process.exitCode=report.status.startsWith('PASS')?0:1;
 }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
