'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
// Separate real Local runtime. Default HiveMQ start.cjs is never invoked.
const fs=require('node:fs'),path=require('node:path'),{spawn,spawnSync}=require('node:child_process'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:child_process để sử dụng spawn, spawnSync.
const {finished}=require('node:stream/promises'),{createHash}=require('node:crypto'); // Nạp node:stream/promises để sử dụng finished; Nạp node:crypto để sử dụng createHash.
const {loadMqttProfile}=require('./mqtt-profile.cjs'),{withMqttCredential}=require('./mqtt-credentials.cjs'); // Nạp ./mqtt-profile.cjs để sử dụng loadMqttProfile; Nạp ./mqtt-credentials.cjs để sử dụng withMqttCredential.
const {buildWokwiFlow}=require('./build-flow.cjs'),{acquire,assertPortFree}=require('./ownership.cjs'); // Nạp ./build-flow.cjs để sử dụng buildWokwiFlow; Nạp ./ownership.cjs để sử dụng acquire, assertPortFree.
// Nạp profile Local, tách runtime/log khỏi HiveMQ.
const root=path.resolve(__dirname,'..'),profile=loadMqttProfile('local'); // Khai báo thư mục gốc để lưu kết quả path.resolve; Khai báo hồ sơ cấu hình để lưu kết quả nạp cấu hình broker, thiết bị và thư mục theo profile.
const runtime=profile.paths.runtimeDir,logs=profile.paths.logsDir,file=path.join(runtime,'flows.json'); // Khai báo runtime để lưu thư mục dữ liệu khi chạy; Khai báo logs để lưu thư mục log; Khai báo đường dẫn tệp để lưu kết quả path.join.
let child,release,log,logDone,fd,closing=false,closed,baseFlow,temporaryTaps=false,stopTimer; // Khai báo tiến trình con cho bước xử lý sau; Khai báo hàm trả khóa sở hữu cho bước xử lý sau; Khai báo log cho bước xử lý sau; Khai báo logDone cho bước xử lý sau; Khai báo fd cho bước xử lý sau; Khai báo cờ đang dừng để lưu sai;…
const report={profile:'local',userDir:runtime,broker:'127.0.0.1:1883',account:'cnc_server',ready:false}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
// Nhận yêu cầu dừng, chuyển tiếp đến đúng Node-RED con.
function stop(){ // Hàm stop: dừng đúng các tiến trình thuộc phiên hiện tại.
  if(closing)return;closing=true; // Chỉ xử lý nhánh này khi cờ đang dừng.
  if(child?.connected){child.send('shutdown');stopTimer=setTimeout(()=>{if(child.exitCode===null){report.forcedKill=true;child.kill();}},15000);} // Chỉ xử lý nhánh này khi cờ đã kết nối.
  else if(!child)finish(0); // Chỉ xử lý nhánh này khi không có hoặc không đúng tiến trình con.
} // Kết thúc hàm stop.
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,stop); // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
process.on('message',m=>{if(m==='shutdown')stop();}); // Đăng ký xử lý sự kiện message.
function send(type,details={}){if(process.connected)process.send({type,...details});} // Hàm send: gửi dữ liệu qua kênh đã chọn.
// Đóng log, trả mã thoát và giải phóng khóa của phiên.
async function finish(code){ // Hàm finish: đóng tài nguyên và ghi kết quả kết thúc phiên.
  if(closed)return;closed=true; // Chỉ xử lý nhánh này khi cờ đã đóng.
  clearTimeout(stopTimer);code=process.exitCode||code; // Hủy bộ hẹn giờ không còn cần dùng.
  if(log){log.end();try{await logDone;}catch{code=1;}try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}} // Chỉ xử lý nhánh này khi log.
  // Observation nodes were only deployed for this verification; retain the
  // normal Local flow after the process has stopped, with broker ID unchanged.
  if(temporaryTaps&&baseFlow&&child?.exitCode!==null){fs.writeFileSync(file,JSON.stringify(baseFlow,null,2)+'\n');report.observationTapsRemoved=true;} // Chỉ xử lý nhánh này khi temporaryTaps và baseFlow và exitCode khác null.
  report.stopped=new Date().toISOString();report.exitCode=code; // Cập nhật stopped bằng kết quả .toISOString.
  if(fs.existsSync(runtime))fs.writeFileSync(path.join(runtime,'local-session.json'),JSON.stringify(report,null,2)+'\n'); // Chỉ xử lý nhánh này khi đường dẫn đã tồn tại.
  release?.();send('stopped',report);if(process.connected)process.disconnect();process.exitCode=code||0; // Gọi release để tiếp tục bước xử lý.
} // Kết thúc hàm finish.
// Gọi Admin API trên loopback để kiểm flow đang triển khai.
async function api(method,body){ // Hàm api: gọi API và kiểm phản hồi.
  const response=await fetch('http://127.0.0.1:'+profile.nodeRed.port+'/flows',{method,headers:{'Node-RED-API-Version':'v2','Content-Type':'application/json'},body,signal:AbortSignal.timeout(10000)}); // Khai báo phản hồi để lưu kết quả fetch.
  if(!response.ok)throw Error('Local deployment rejected');return response.json(); // Chỉ xử lý nhánh này khi không có hoặc không đúng ok.
} // Kết thúc hàm api.
function observationFlow(flow){ // Hàm observationFlow: xử lý observationFlow trong mô-đun hiện tại.
  const out=structuredClone(flow),z=out.find(n=>n.type==='tab').id; // Khai báo kết quả đầu ra để lưu kết quả structuredClone; Khai báo z để lưu mã nhận diện.
  for(const [id,source,filename] of [['local_rx_capture','wokwi_n14_telemetry','observed-telemetry.json'],['local_view_capture','wokwi_n14_engine','observed-view.json']]){ // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
    out.find(n=>n.id===source).wires[0].push(id); // Lưu mục mới vào 0.
    out.push({id,z,type:'file',name:'Temporary Local observation',filename:path.join(runtime,filename),filenameType:'str',appendNewline:true,createDir:true,overwriteFile:'true',encoding:'utf8',x:1200,y:450,wires:[]}); // Lưu mục mới vào kết quả đầu ra.
  }return out; // Trả về kết quả đầu ra cho nơi gọi.
} // Kết thúc hàm observationFlow.
(async()=>{try{ // Gọi callback để tiếp tục bước xử lý.
  // Từ chối mở trùng Node-RED hoặc dùng cổng đang bận.
  release=acquire('node-red');await assertPortFree(profile.nodeRed.port); // Cập nhật hàm trả khóa sở hữu bằng kết quả giữ khóa sở hữu để ngăn mở phiên trùng.
  const ps=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'); // Khai báo ps để lưu kết quả path.join.
  // Chuẩn bị kho credential mã hóa riêng bằng cơ chế private hiện có.
  const setup=spawnSync(ps,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'node-red-local-key.ps1')], // Khai báo setup để lưu kết quả spawnSync.
    {windowsHide:true,stdio:['pipe','pipe','pipe'],timeout:20000,maxBuffer:20000,input:JSON.stringify({schemaVersion:1,operation:'prepare',expectedRoot:profile.paths.privateRoot})}); // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
  if(setup.error||setup.status!==0||setup.stderr.length)throw Error('Private storage failed'); // Chỉ xử lý nhánh này khi thông tin lỗi hoặc kết quả trạng thái khác 0 hoặc độ dài dữ liệu.
  report.storage=JSON.parse(setup.stdout.toString()); // Cập nhật storage bằng kết quả JSON.parse.
  if(report.storage.status!=='LOCAL_NODE_RED_STORAGE_READY')throw Error('Private storage audit failed'); // Chỉ xử lý nhánh này khi kết quả trạng thái khác chuỗi "LOCAL_NODE_RED_STORAGE_READY".
  const first=!fs.existsSync(file); // Khai báo first để lưu không có hoặc không đúng đường dẫn đã tồn tại.
  if(first)fs.writeFileSync(file,'[]\n',{flag:'wx'}); // Chỉ xử lý nhánh này khi first.
  else if(!fs.existsSync(path.join(runtime,'flows_cred.json'))||JSON.parse(fs.readFileSync(file)).length===0)throw Error('Incomplete existing Local runtime'); // Chỉ xử lý nhánh này khi không có hoặc không đúng đường dẫn đã tồn tại hoặc độ dài dữ liệu bằng 0.
  // Tạo flow dự kiến với broker Local và topic nghiệp vụ giữ nguyên.
  baseFlow=buildWokwiFlow({broker:profile.broker.windowsHost,brokerPort:profile.broker.port,topicRoot:profile.topicRoot,deviceId:profile.deviceId, // Cập nhật baseFlow bằng kết quả tạo flow Monitor từ mã nguồn hiện hành.
    runtimeDir:runtime,logFile:path.join(logs,'history.jsonl'),brokerName:'Wokwi · Mosquitto Local',flowNote:'WOKWI → Mosquitto Local → CNC Monitor',telegramAlerts:true}); // Đặt trường thư mục dữ liệu khi chạy của đối tượng dữ liệu hoặc cấu hình.
  // Client Node-RED dùng ID riêng, khác ESP32 và runner.
  baseFlow.find(n=>n.type==='mqtt-broker').clientid='n14-cnc-server-local'; // Cập nhật clientid bằng chuỗi "n14-cnc-server-local".
  report.flowSha256=createHash('sha256').update(JSON.stringify(baseFlow)).digest('hex'); // Cập nhật flowSha256 bằng kết quả .digest.
  fd=fs.openSync(path.join(logs,'node-red-'+Date.now()+'.log'),'ax');log=fs.createWriteStream('',{fd,autoClose:false});logDone=finished(log);logDone.catch(()=>{}); // Cập nhật fd bằng kết quả fs.openSync.
  // Lọc tùy chọn debug trước khi chạy Node-RED.
  const env={...process.env};for(const k of Object.keys(env))if(/^(DEBUG|NODE_DEBUG|NODE_OPTIONS|TELEGRAM_BOT_TOKEN)$/i.test(k))delete env[k]; // Khai báo môi trường tiến trình để lưu đối tượng dữ liệu.
  // Token DPAPI chỉ nạp từ hồ sơ Local private; không in vào flow, log hay URL cấu hình.
  const tokenFile=path.join(profile.paths.privateRoot,'telegram-token.dpapi'); // Khai báo tokenFile để lưu kết quả path.join.
  if(fs.existsSync(tokenFile)){ // Chỉ xử lý nhánh này khi đường dẫn đã tồn tại.
    const tokenRead=spawnSync(ps,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'telegram-token.ps1'),'-Mode','Read'], // Khai báo tokenRead để lưu kết quả spawnSync.
      {windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:15000,maxBuffer:256}); // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
    if(tokenRead.error||tokenRead.status!==0||tokenRead.stderr.length||!/^[0-9]{6,20}:[A-Za-z0-9_-]{25,100}$/.test(tokenRead.stdout.toString('ascii'))){ // Chỉ xử lý nhánh này khi thông tin lỗi hoặc kết quả trạng thái khác 0 hoặc độ dài dữ liệu hoặc không có hoặc không đúng kết quả /^[0-9]{6,20}:[A-Za-z0-9_-]{25,100}$/.test.
      tokenRead.stdout?.fill(0);throw Error('Private Telegram token invalid'); // Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    env.TELEGRAM_BOT_TOKEN=tokenRead.stdout.toString('ascii');tokenRead.stdout.fill(0); // Cập nhật TELEGRAM_BOT_TOKEN bằng kết quả tokenRead.stdout.toString.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  // Chạy Node-RED với userDir private và settings Local.
  child=spawn(process.execPath,[path.resolve(root,'../node_modules/node-red/red.js'),'--userDir',runtime,'--settings',path.join(root,'node-red/local-settings.cjs'),'--port',String(profile.nodeRed.port)], // Cập nhật tiến trình con bằng kết quả spawn.
    {cwd:runtime,env,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe','ipc']}); // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
  report.nodeRedPid=child.pid;child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false}); // Cập nhật nodeRedPid bằng pid.
  child.on('error',()=>finish(1));child.on('close',code=>finish(code??1)); // Đăng ký xử lý sự kiện error.
  const adminReadyDeadline=Date.now()+120000; // Khai báo adminReadyDeadline để lưu kết quả Date.now cộng 120000.
  let loaded;while(!closing&&Date.now()<adminReadyDeadline){ // Khai báo loaded cho bước xử lý sau.
    if(child.exitCode!==null)throw Error('Local runtime exited'); // Chỉ xử lý nhánh này khi exitCode khác null.
    try{loaded=await api('GET');break;}catch{await new Promise(r=>setTimeout(r,500));} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(closing)return;if(!loaded)throw Error('Local Admin API not ready'); // Chỉ xử lý nhánh này khi cờ đang dừng.
  if(first){ // Chỉ xử lý nhánh này khi first.
    if(loaded.flows.length!==0)throw Error('Expected empty Local runtime'); // Chỉ xử lý nhánh này khi độ dài dữ liệu khác 0.
    const deployFlow=process.argv.includes('--observe-telemetry')?observationFlow(baseFlow):baseFlow; // Khai báo deployFlow để lưu giá trị tùy điều kiện.
    temporaryTaps=process.argv.includes('--observe-telemetry'); // Cập nhật temporaryTaps bằng danh sách có chuỗi "--observe-telemetry".
    // Lần khởi tạo đầu cấp tài khoản cnc_server qua kênh private, không in mật khẩu.
    await withMqttCredential('local','server',async credential=>{ // Chờ hoàn tất: Cấp thông tin đăng nhập trong phạm vi callback rồi xóa bộ đệm.
      const body=Buffer.from(JSON.stringify({rev:loaded.rev,flows:deployFlow,credentials:{wokwi_n14_broker:{user:credential.username,password:credential.password.toString('ascii')}}})); // Khai báo body để lưu kết quả Buffer.from.
      try{await api('POST',body);}finally{body.fill(0);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }else{ // Tiếp tục: Chỉ xử lý nhánh này khi first.
    // Existing encrypted stores/flows are never overwritten on a normal start.
    // Lần chạy sau phải khớp source; không tự ghi đè flow khác.
    if(JSON.stringify(loaded.flows)!==JSON.stringify(baseFlow))throw Error('Existing Local flow differs'); // Chỉ xử lý nhánh này khi kết quả JSON.stringify khác kết quả JSON.stringify.
    if(process.argv.includes('--observe-telemetry')){ // Chỉ xử lý nhánh này khi danh sách có chuỗi "--observe-telemetry".
      const body=Buffer.from(JSON.stringify({rev:loaded.rev,flows:observationFlow(baseFlow)})); // Khai báo body để lưu kết quả Buffer.from.
      try{await api('POST',body);temporaryTaps=true;}finally{body.fill(0);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  const deployed=await api('GET'),broker=deployed.flows.find(n=>n.id==='wokwi_n14_broker'); // Khai báo deployed để lưu kết quả gọi API và kiểm phản hồi; Khai báo broker MQTT để lưu kết quả deployed.flows.find.
  if(broker?.broker!=='127.0.0.1'||Number(broker.port)!==1883||!deployed.flows.find(n=>n.id==='wokwi_n14_engine'))throw Error('Local flow verification failed'); // Chỉ xử lý nhánh này khi broker MQTT khác chuỗi "127.0.0.1" hoặc kết quả Number khác 1883 hoặc không có hoặc không đúng kết quả deployed.flows.find.
  // Chỉ kiểm cấu trúc kho credential đã mã hóa, không xuất mật khẩu.
  const enc=JSON.parse(fs.readFileSync(path.join(runtime,'flows_cred.json'))); // Khai báo enc để lưu kết quả JSON.parse.
  if(Object.keys(enc).length!==1||typeof enc.$!=='string')throw Error('Encrypted credential store missing'); // Chỉ xử lý nhánh này khi độ dài dữ liệu khác 1 hoặc kiểu dữ liệu của $ khác chuỗi "string".
  report.encryptedCredentialStore=true;report.ready=true;report.observationTaps=temporaryTaps;report.started=new Date().toISOString(); // Cập nhật encryptedCredentialStore bằng đúng.
  fs.writeFileSync(path.join(runtime,'local-session.json'),JSON.stringify(report,null,2)+'\n'); // Ghi dữ liệu vào tệp đã chọn.
  // Báo launcher biết Node-RED đã sẵn sàng.
  console.log('LOCAL_NODE_RED_READY: 127.0.0.1:'+profile.nodeRed.port+'; private userDir; cnc_server; encrypted store');send('ready',report); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
}catch{console.error('Local Node-RED startup failed (details redacted; raw diagnostics private)');process.exitCode=1;if(child){stop();}else await finish(1);}})(); // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
