// Receive-only probe of the installed Wokwi VS Code RFC2217 server.
// No socket writes, UART commands, Telnet negotiation, RTS/DTR, MQTT or UI control.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
// Bỏ byte điều khiển Telnet, giữ dữ liệu UART nhận được.
class TelnetReceiver {
 constructor(){this.state='data';}
 decode(chunk){
  const bytes=[];
  for(const b of chunk){
   switch(this.state){
    case 'data':if(b===255)this.state='iac';else bytes.push(b);break;
    case 'iac':if(b===255){bytes.push(b);this.state='data';}else if(b===250)this.state='sub';else if(b>=251&&b<=254)this.state='option';else this.state='data';break;
    case 'option':this.state='data';break;
    case 'sub':if(b===255)this.state='subIac';break;
    case 'subIac':this.state=b===240?'data':'sub';break;
   }
  }
  return Buffer.from(bytes);
 }
}
// Tách dòng DATA thành nhiệt độ, PWM, trạng thái, Boot và seq.
function parseData(line){
 const m=line.match(/^\[DATA\] sensor=([-\d.]+|nan)C sensor_ok=(true|false) chip_model=([-\d.]+|nan)C pwm_raw=(\d+) pwm=([\d.]+)% state=(\w+) boost_ms=(\d+) seq=(\d+) uptime_ms=(\d+) boot=([\w-]+) heat_w=([\d.]+)$/);
 if(!m)return null;
 return {sensor:m[1]==='nan'?null:Number(m[1]),sensor_ok:m[2]==='true',chip_model:m[3]==='nan'?null:Number(m[3]),pwm_raw:Number(m[4]),pwm:Number(m[5]),state:m[6],boost_ms:Number(m[7]),seq:Number(m[8]),uptime_ms:Number(m[9]),boot:m[10],heat_w:Number(m[11])};
}
// Đối chiếu manifest, thư mục và hash build Local đã ghim.
function verifyLocalBuild(buildId){
 try{
  const selected=require('./mqtt-profile.cjs').resolveLocalFirmwarePaths(buildId);
  require('./local-staging.cjs').inspectLocalStaging(buildId);
  const manifestPath=selected.manifestFile;
  const exact=p=>{if(fs.realpathSync.native(p).toLowerCase()!==path.resolve(p).toLowerCase())throw Error();return p;};
  exact(manifestPath);exact(selected.wokwiConfig);
  const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
  if(manifest.profile!=='local'||manifest.buildId!==buildId||manifest.status!=='BUILD_PASS_RUNTIME_NOT_TESTED'||
     manifest.compileExitCode!==0||!manifest.headersRemoved||!manifest.elfValid)throw Error();
  const text=fs.readFileSync(selected.wokwiConfig,'utf8');
  if((text.match(/^\[wokwi\]\s*$/gm)||[]).length!==1||/^\s*\[(?!wokwi\])/m.test(text)||
     !/^version\s*=\s*1\s*$/m.test(text)||!/^rfc2217ServerPort\s*=\s*4000\s*$/m.test(text))throw Error();
  const files={};
  for(const [key,name] of [['firmware','sketch.ino.merged.bin'],['elf','sketch.ino.elf']]){
   const rows=[...text.matchAll(new RegExp('^'+key+'\\s*=\\s*([\'\"])([^\'\"]+)\\1\\s*$','gm'))];
   if(rows.length!==1)throw Error();
   const file=path.resolve(path.dirname(selected.wokwiConfig),rows[0][2]);
   if(file.toLowerCase()!==path.join(selected.buildDir,'build',name).toLowerCase())throw Error();
   exact(file);const recorded=manifest.artifacts.filter(a=>path.resolve(a.path).toLowerCase()===file.toLowerCase());
   if(recorded.length!==1||hash(file)!==recorded[0].sha256)throw Error();
   files[key]={path:file,sha256:recorded[0].sha256};
  }
  for(const name of ['sketch.ino','diagram.json','libraries.txt']){
   const file=exact(path.join(selected.firmwareWorkspace,name)),recorded=manifest.sourceHashes.filter(s=>path.resolve(s.path).toLowerCase()===file.toLowerCase());
   if(recorded.length!==1||hash(file)!==recorded[0].sha256)throw Error();files[name]={path:file,sha256:recorded[0].sha256};
  }
  if(fs.existsSync(path.join(selected.firmwareWorkspace,'mqtt_private.h')))throw Error();
  return {profile:'local',buildId,workspace:selected.firmwareWorkspace,manifest:manifestPath,
   config:{path:selected.wokwiConfig,sha256:hash(selected.wokwiConfig)},files};
 }catch{throw Error('Local build verification failed (details redacted)');}
}
// Kiểm đúng ELF/BIN và source ghim trước khi mở phiên Serial.
function verifyBuild(selection){
 if(selection!==undefined){
  if(!selection||typeof selection!=='object'||Array.isArray(selection)||Object.keys(selection).some(k=>!['profile','buildId'].includes(k)))throw Error('Invalid build selection');
  if(selection.profile==='local')return verifyLocalBuild(selection.buildId);
  if(selection.profile!=='hivemq'||selection.buildId!==undefined)throw Error('Invalid build selection');
 }
 const configPath=path.join(root,'firmware/wokwi.toml'),text=fs.readFileSync(configPath,'utf8');
 // This probe accepts the deliberately small, pinned project config only.
 if((text.match(/^\[wokwi\]\s*$/gm)||[]).length!==1||/^\s*\[(?!wokwi\])/m.test(text))throw Error('Unexpected TOML sections');
 if(!/^version\s*=\s*1\s*$/m.test(text)||!/^rfc2217ServerPort\s*=\s*4000\s*$/m.test(text))throw Error('Expected Wokwi version1 and port4000');
 const pointer=JSON.parse(fs.readFileSync(path.join(root,'evidence/firmware-build/latest.json')));
 const manifest=JSON.parse(fs.readFileSync(pointer.manifest));
 if(manifest.status!=='BUILD_PASS_RUNTIME_NOT_TESTED')throw Error('Expected verified build manifest');
 const files={};
 for(const key of ['firmware','elf']){
  const rows=[...text.matchAll(new RegExp('^'+key+'\\s*=\\s*([\'\"])([^\'\"]+)\\1\\s*$','gm'))];
  if(rows.length!==1)throw Error('Missing/ambiguous '+key+' path');
  const file=path.resolve(path.dirname(configPath),rows[0][2]);
  const recorded=manifest.artifacts.find(a=>path.resolve(a.path).toLowerCase()===file.toLowerCase());
  if(!recorded||hash(file)!==recorded.sha256)throw Error('Build artifact mismatch: '+key);
  files[key]={path:file,sha256:recorded.sha256};
 }
 for(const name of ['sketch.ino','diagram.json']){
  const file=path.join(root,'firmware',name),sha256=hash(file);
  if(sha256!==manifest.source_sha256[name])throw Error('Source/diagram mismatch: '+name);
  files[name]={path:file,sha256};
 }
 return {manifest:pointer.manifest,config:{path:configPath,sha256:hash(configPath)},files};
}
// Phép đo Serial độc lập; chỉ chạy khi gọi file trực tiếp.
function probe(){
 const verified=verifyBuild();
 const id=new Date().toISOString().replace(/[-:.]/g,'');
 const evidence=path.join(root,'evidence/rfc2217',id);fs.mkdirSync(evidence,{recursive:true});
 const raw=fs.openSync(path.join(evidence,'wire.bin'),'wx'),log=fs.openSync(path.join(evidence,'serial.log'),'wx');
 const report={started:new Date().toISOString(),status:'WAITING',endpoint:'127.0.0.1:4000',verified_build:verified,bytes_received:0,payload_bytes_written:0,connection_attempts:0,frames:[],dashboard_bridge_started:false,boost_sent:false};
 let socket,retry,done=false,pending='',boot=null,previous=null;const sockets=[];
 const deadline=setTimeout(()=>finish(Error('Timed out waiting for Boot and five valid increasing DATA frames')),180000);
 function finish(error){
  if(done)return;done=true;clearTimeout(deadline);clearTimeout(retry);
  report.payload_bytes_written=sockets.reduce((sum,s)=>sum+s.bytesWritten,0);
  socket?.destroy();
  try{if(JSON.stringify(verifyBuild())!==JSON.stringify(verified))throw Error('Pinned build/config changed during capture');}catch(e){error=error||e;}
  if(report.payload_bytes_written!==0)error=error||Error('Receive-only contract violated');
  report.finished=new Date().toISOString();report.status=error?'FAIL_RFC2217_READ_ONLY':'PASS_RFC2217_READ_ONLY_BOOT_SEQ';
  report.boot_id=boot;if(error)report.error=error.message;
  fs.closeSync(raw);fs.closeSync(log);fs.writeFileSync(path.join(evidence,'result.json'),JSON.stringify(report,null,2)+'\n');
  fs.writeFileSync(path.join(root,'evidence/rfc2217/latest.json'),JSON.stringify({status:report.status,result:path.join(evidence,'result.json')},null,2)+'\n');
  console.log(JSON.stringify({status:report.status,boot,frames:report.frames.length,bytes_received:report.bytes_received,payload_bytes_written:report.payload_bytes_written,evidence,error:error?.message}));
  process.exitCode=error?1:0;
 }
 function lineReceived(line){
  fs.writeSync(log,line+'\n');
  const b=line.match(/^\[BOOT\] id=([\w-]+)\s/);
  if(b){if(boot&&boot!==b[1]){finish(Error('Boot changed during capture'));return;}boot=b[1];console.log('SERIAL_BOOT '+boot);}
  const frame=parseData(line);if(!frame)return;
  if(!boot){finish(Error('DATA arrived without a fresh Boot line; restart only the project simulation'));return;}
  if(frame.boot!==boot||(previous&&(frame.seq<=previous.seq||frame.uptime_ms<=previous.uptime_ms))){finish(Error('Conflicting boot or non-increasing serial identity'));return;}
  previous=frame;report.frames.push({received_at:new Date().toISOString(),...frame});
  console.log(`SERIAL_DATA boot=${frame.boot} seq=${frame.seq} uptime_ms=${frame.uptime_ms} sensor=${frame.sensor} ok=${frame.sensor_ok}`);
  if(report.frames.filter(f=>f.sensor_ok).length>=5)finish();
 }
 function connect(){
  if(done)return;report.connection_attempts++;
  const decoder=new TelnetReceiver();pending='';
  // Kết nối cổng Serial Wokwi theo chiều chỉ nhận, không gửi lệnh UART.
  socket=net.createConnection({host:'127.0.0.1',port:4000});sockets.push(socket);
  socket.on('connect',()=>{report.connected_at=new Date().toISOString();console.log('RFC2217_CONNECTED receive-only');});
  socket.on('data',chunk=>{
   if(done)return;report.bytes_received+=chunk.length;fs.writeSync(raw,chunk);
   pending+=decoder.decode(chunk).toString('utf8');
   if(pending.length>65536){finish(Error('Serial line exceeded bounded buffer'));return;}
   while(!done&&pending.includes('\n')){const at=pending.indexOf('\n');const line=pending.slice(0,at).replace(/\r$/,'');pending=pending.slice(at+1);lineReceived(line);}
  });
  socket.on('error',e=>{if(!done&&e.code!=='ECONNREFUSED')finish(e);});
  socket.on('close',()=>{if(done)return;if(report.connected_at)finish(Error('Serial connection closed during capture'));else retry=setTimeout(connect,250);});
 }
 process.on('SIGINT',()=>finish(Error('Probe interrupted')));process.on('SIGTERM',()=>finish(Error('Probe terminated')));
 console.log('RFC2217_WAITING verified build; start the configured VS Code simulator within 180 seconds.');connect();
}
if(require.main===module){try{probe();}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={TelnetReceiver,parseData,verifyBuild};
