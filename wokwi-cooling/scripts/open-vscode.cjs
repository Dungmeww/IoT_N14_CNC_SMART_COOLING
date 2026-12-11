const fs=require('node:fs'),path=require('node:path'),mqtt=require('mqtt'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp mqtt để sử dụng mqtt.
const {VscodeSession}=require('./vscode-session.cjs'),{attachDs18b20Bridge}=require('./ds18b20-boost.cjs'); // Nạp ./vscode-session.cjs để sử dụng VscodeSession; Nạp ./ds18b20-boost.cjs để sử dụng attachDs18b20Bridge.
const {verifyBuild}=require('./read-vscode-serial.cjs'),{waitForMqtt}=require('./mqtt-ready.cjs'),{acquire,checkOtherSimulator}=require('./ownership.cjs'); // Nạp ./read-vscode-serial.cjs để sử dụng verifyBuild; Nạp ./mqtt-ready.cjs để sử dụng waitForMqtt; Nạp ./ownership.cjs để sử dụng acquire, checkOtherSimulator.
const defaults=require('../config.json'),root=path.resolve(__dirname,'..'); // Nạp ../config.json để sử dụng defaults.
const {loadMqttProfile,profileNameFromArgs}=require('./mqtt-profile.cjs'),{withMqttCredential}=require('./mqtt-credentials.cjs'); // Nạp ./mqtt-profile.cjs để sử dụng loadMqttProfile, profileNameFromArgs; Nạp ./mqtt-credentials.cjs để sử dụng withMqttCredential.
// Tổng hợp trạng thái bridge, chỉ công bố Boot khi Serial/MQTT còn khớp và mới.
function bridgeSnapshot({state,session,phase,lastMqtt,now=Date.now(),pid=process.pid}){ // Hàm bridgeSnapshot: xử lý bridgeSnapshot trong mô-đun hiện tại.
 const serial=session?.latest,fresh=session?.connected&&serial&&now-serial.received_at_ms>=0&&now-serial.received_at_ms<2000; // Khai báo serial để lưu mẫu mới nhất; Khai báo fresh để lưu cờ đã kết nối và serial và thời điểm hiện tại trừ received_at_ms ít nhất bằng 0 và thời điểm hiện tại trừ received_at_ms nhỏ hơn 2000.
 const matched=!state||(state.boot===session?.boot&&lastMqtt?.boot_id===session?.boot); // Khai báo matched để lưu không có hoặc không đúng trạng thái hoặc phiên khởi động bằng phiên khởi động và mã Boot bằng phiên khởi động.
 return {...(state||{mode:'UNKNOWN',fault:false,busy:false}),boot:fresh&&matched?session.boot:null,reason:!fresh?(phase==='stopped'?'runner stopped':'Serial unavailable / stale'):!matched?'confirming Serial/MQTT boot':state?.reason||phase,at:now,transport:'VSCODE_RFC2217_UIA',runner_pid:pid,serial_seq:serial?.seq??null,mqtt_seq:lastMqtt?.seq??null}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm bridgeSnapshot.
async function main(){ // Hàm main: điều phối quá trình khởi động, chạy và dừng hệ thống.
 const args=process.argv.slice(2),profile=loadMqttProfile(profileNameFromArgs(args)),local=profile.name==='local'; // Khai báo tham số chạy để lưu kết quả process.argv.slice; Khai báo hồ sơ cấu hình để lưu kết quả nạp cấu hình broker, thiết bị và thư mục theo profile; Khai báo local để lưu tên mục bằng chuỗi "local".
 const buildFlags=args.filter(a=>a==='--build-id'); // Khai báo buildFlags để lưu kết quả args.filter.
 if(buildFlags.length>1||(!local&&buildFlags.length))throw Error('Invalid build selection'); // Chỉ xử lý nhánh này khi độ dài dữ liệu lớn hơn 1 hoặc không có hoặc không đúng local và độ dài dữ liệu.
 const buildId=local&&buildFlags.length===1?args[args.indexOf('--build-id')+1]:undefined; // Khai báo mã build để lưu giá trị tùy điều kiện.
 // Kiểm firmware ghim rồi lấy khóa phiên Wokwi.
 const verified=verifyBuild(local?{profile:'local',buildId}:undefined),release=acquire('wokwi-session'); // Khai báo cờ đã xác minh để lưu kết quả đối chiếu hash mã nguồn, ELF và BIN với bản kê build; Khai báo hàm trả khóa sở hữu để lưu kết quả giữ khóa sở hữu để ngăn mở phiên trùng.
 const cfg={...defaults,broker:profile.broker.windowsHost,brokerPort:profile.broker.port,topicRoot:profile.topicRoot,deviceId:profile.deviceId}; // Khai báo cấu hình để lưu đối tượng dữ liệu.
 const id=new Date().toISOString().replace(/[-:.]/g,''),directory=local?path.join(profile.paths.logsDir,'vscode-runner',id):path.join(root,'evidence/vscode-runner',id),runtime=profile.paths.runtimeDir; // Khai báo mã nhận diện để lưu kết quả .replace; Khai báo thư mục để lưu giá trị tùy điều kiện; Khai báo runtime để lưu thư mục dữ liệu khi chạy.
 if(local&&(!fs.existsSync(profile.paths.logsDir)||!fs.existsSync(runtime))){release();throw Error('Prepare Local Node-RED storage first');} // Chỉ xử lý nhánh này khi local và không có hoặc không đúng đường dẫn đã tồn tại hoặc không có hoặc không đúng đường dẫn đã tồn tại.
 fs.mkdirSync(directory,{recursive:true});fs.mkdirSync(runtime,{recursive:true}); // Tạo thư mục đầu ra cần dùng.
 for(const n of ['bridge-state.json','last-telemetry.json'])if(fs.existsSync(path.join(runtime,n)))fs.copyFileSync(path.join(runtime,n),path.join(directory,'before-'+n)); // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
 // Lưu log Serial, MQTT và bridge trong thư mục riêng của phiên.
 const append=(name,data)=>fs.appendFileSync(path.join(directory,name),typeof data==='string'?data:JSON.stringify(data)+'\n'); // Khai báo append để lưu hàm xử lý.
 let client,session,bridge,heartbeat,passwordCopy,pendingMqtt=null,closing=false,phase='starting',lastMqtt=null,boot=null; // Khai báo MQTT client cho bước xử lý sau; Khai báo phiên cảm biến cho bước xử lý sau; Khai báo bridge cho bước xử lý sau; Khai báo heartbeat cho bước xử lý sau; Khai báo passwordCopy cho bước xử lý sau; Khai báo pendingMqtt để lưu…
 // Best-effort Local-only diagnostics: fixed metadata, no error text or secrets.
 // Synchronous appends bracket cleanup without timers, retries or new exit hooks.
 let cleanupStep=0; // Khai báo cleanupStep để lưu 0.
 const cleanupMark=(stage,reason)=>{ // Khai báo cleanupMark để lưu hàm xử lý.
  if(!local)return; // Chỉ xử lý nhánh này khi không có hoặc không đúng local.
  try{append('cleanup.jsonl',{at:new Date().toISOString(),pid:process.pid,step:++cleanupStep,stage, // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
   ...(reason===undefined?{}:{reason:['shutdown','SIGINT','SIGTERM','parent shutdown','state publication error','error'].includes(reason)?reason:'other',already_closing:closing})});}catch{} // Truyền các phần tử của giá trị tùy điều kiện vào danh sách tham số.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 // Local MQTT can arrive before the matching RFC2217 frame. Keep its original
 // receive time and wait only for the unchanged Serial identity/freshness guard.
 // Chỉ nhận mẫu MQTT còn mới và khớp Serial của phiên.
 const recordMqtt=(d,receivedAt)=>{ // Khai báo recordMqtt để lưu hàm xử lý.
  if(closing||Date.now()-receivedAt>500||!session?.checkSession(d))return false; // Chỉ xử lý nhánh này khi cờ đang dừng hoặc kết quả Date.now trừ receivedAt lớn hơn 500 hoặc không có hoặc không đúng kết quả session.checkSession.
  lastMqtt=d;fs.writeFileSync(path.join(runtime,'last-telemetry.json'),JSON.stringify({received_at:receivedAt,retain:false,payload:d}));return true; // Cập nhật lastMqtt bằng d.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 const checkBridgeSession=async(s,d)=>{ // Khai báo checkBridgeSession để lưu hàm xử lý.
  const deadline=Date.now()+(local?500:0); // Khai báo hạn chờ để lưu kết quả Date.now cộng giá trị tùy điều kiện.
  while(!closing){if(s.checkSession(d))return true;if(Date.now()>=deadline)return false;await new Promise(r=>setTimeout(r,25));} // Tiếp tục vòng lặp khi không có hoặc không đúng cờ đang dừng.
  return false; // Trả về sai cho nơi gọi.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 const result={started:new Date().toISOString(),profile:profile.name,verified_build:verified,commands_published:0,readbacks:0,bridge_faults:0}; // Khai báo kết quả xử lý để lưu đối tượng dữ liệu.
 // Công bố trạng thái bằng tệp tạm rồi đổi tên nguyên tử.
 const publishState=()=>{ // Khai báo publishState để lưu hàm xử lý.
  const state=bridgeSnapshot({state:bridge?.state,session,phase,lastMqtt}); // Khai báo trạng thái để lưu kết quả bridgeSnapshot.
  const file=path.join(runtime,'bridge-state.json'),temp=file+'.new',text=JSON.stringify(state); // Khai báo đường dẫn tệp để lưu kết quả path.join; Khai báo temp để lưu đường dẫn tệp cộng chuỗi ".new"; Khai báo nội dung văn bản để lưu kết quả JSON.stringify.
  for(let attempt=0;;attempt++){ // Lặp các bước xử lý trong giới hạn bộ đếm hoặc điều kiện đã đặt.
   let renaming=false; // Khai báo renaming để lưu sai.
   try{fs.writeFileSync(temp,text);renaming=true;fs.renameSync(temp,file);return state;} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
   catch(e){ // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
    // Chỉ thử lại lỗi rename EPERM Local đã xác định; lỗi khác vẫn dừng an toàn.
    if(!local||process.platform!=='win32'||!renaming||e.code!=='EPERM'||attempt>=3)throw e; // Kiểm nhóm điều kiện về platform, mã kết quả hoặc mã nguồn; chỉ chạy nhánh khi biểu thức đúng.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,5*(2**attempt)); // Gọi Atomics.wait để tiếp tục bước xử lý.
   } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 // Shutdown thu hồi quyền ghi, đóng kết nối và giải phóng khóa.
 const stop=async(reason='shutdown')=>{ // Khai báo stop để lưu hàm xử lý.
  cleanupMark('stop.enter',reason); // Gọi cleanupMark để tiếp tục bước xử lý.
  if(closing)return;closing=true;pendingMqtt=null;phase='stopped';clearInterval(heartbeat); // Chỉ xử lý nhánh này khi cờ đang dừng.
  cleanupMark('heartbeat.cleared'); // Gọi cleanupMark để tiếp tục bước xử lý.
  try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
   cleanupMark('bridge.dispose.begin'); // Gọi cleanupMark để tiếp tục bước xử lý.
   // Ngừng bridge trước khi chờ thao tác ghi đang chạy kết thúc.
   bridge?.dispose(); // Gọi bridge.dispose để tiếp tục bước xử lý.
   cleanupMark('bridge.dispose.done'); // Gọi cleanupMark để tiếp tục bước xử lý.
   if(session){ // Chỉ xử lý nhánh này khi phiên cảm biến.
    cleanupMark('session.drain.begin'); // Gọi cleanupMark để tiếp tục bước xử lý.
    const start=Date.now();while(session.active&&Date.now()-start<13000)await new Promise(r=>setTimeout(r,50)); // Khai báo start để lưu kết quả Date.now.
    cleanupMark('session.drain.done'); // Gọi cleanupMark để tiếp tục bước xử lý.
    cleanupMark('session.close.begin');session.close();cleanupMark('session.close.done'); // Gọi cleanupMark để tiếp tục bước xử lý.
   } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }finally{ // Tiếp tục: Khai báo stop để lưu hàm xử lý.
   try{cleanupMark('mqtt.end.begin');if(client)await new Promise(r=>client.end(true,r));cleanupMark('mqtt.end.done');} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
   finally{ // Tiếp tục: Khai báo stop để lưu hàm xử lý.
    cleanupMark('mqtt.end.finally'); // Gọi cleanupMark để tiếp tục bước xử lý.
    cleanupMark('credentials.clear.begin'); // Gọi cleanupMark để tiếp tục bước xử lý.
    // Xóa bản sao mật khẩu trong bộ nhớ khi dừng.
    passwordCopy?.fill(0);if(client?.options)client.options.password=undefined; // Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
    cleanupMark('credentials.clear.done'); // Gọi cleanupMark để tiếp tục bước xử lý.
    try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
     try{cleanupMark('state.publish.begin');publishState();cleanupMark('state.publish.done');}catch(e){cleanupMark('state.publish.error');result.error=result.error||e.message;process.exitCode=1;console.error(e.message);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
     result.finished=new Date().toISOString();result.stop_reason=reason;result.boot_id=boot;result.serial_payload_bytes_written=session?.payloadBytesWritten||0; // Cập nhật mốc kết thúc bằng kết quả .toISOString.
     cleanupMark('result.write.begin'); // Gọi cleanupMark để tiếp tục bước xử lý.
     fs.writeFileSync(path.join(directory,'result.json'),JSON.stringify(result,null,2)+'\n'); // Ghi dữ liệu vào tệp đã chọn.
     cleanupMark('result.write.done'); // Gọi cleanupMark để tiếp tục bước xử lý.
    }finally{ // Tiếp tục: Khai báo stop để lưu hàm xử lý.
     cleanupMark('ownership.release.begin');release();cleanupMark('ownership.release.done'); // Gọi cleanupMark để tiếp tục bước xử lý.
     if(process.connected){cleanupMark('ipc.disconnect.begin');process.disconnect();cleanupMark('ipc.disconnect.done');} // Chỉ xử lý nhánh này khi cờ đã kết nối.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
   } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  cleanupMark('stop.done'); // Gọi cleanupMark để tiếp tục bước xử lý.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 const stopSafely=reason=>stop(reason).catch(e=>{cleanupMark('stop.error');console.error(e.message);process.exitCode=1;}); // Khai báo stopSafely để lưu hàm xử lý.
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>stopSafely(signal));process.on('message',m=>{if(m==='shutdown')stopSafely('parent shutdown');}); // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
 const delay=ms=>new Promise(r=>setTimeout(r,ms)); // Hàm delay: chờ trong khoảng mili giây yêu cầu trước khi tiếp tục.
 try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  await checkOtherSimulator();if(closing)return; // Chờ hoàn tất: Gọi checkOtherSimulator để tiếp tục bước xử lý.
  // Lấy credential cnc_server private cho runner; không đổi tài khoản ESP32.
  await withMqttCredential(profile.name,'server',credential=>{ // Chờ hoàn tất: Cấp thông tin đăng nhập trong phạm vi callback rồi xóa bộ đệm.
   if(credential)passwordCopy=Buffer.from(credential.password); // Chỉ xử lý nhánh này khi thông tin đăng nhập.
   // Kết nối MQTT để theo dõi số đo; runner không phát lệnh điều khiển.
   client=mqtt.connect(`mqtt://${cfg.broker}:${cfg.brokerPort}`,{clientId:(local?'cnc-vscode-local-runner-':'cnc-vscode-runner-')+Date.now(),reconnectPeriod:1000,connectTimeout:12000, // Cập nhật MQTT client bằng kết quả mqtt.connect.
    ...(credential?{username:credential.username,password:passwordCopy}:{})}); // Truyền các phần tử của giá trị tùy điều kiện vào danh sách tham số.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  let preflight=true,conflict=false; // Khai báo preflight để lưu đúng; Khai báo conflict để lưu sai.
  client.on('error',e=>append('mqtt-errors.jsonl',{at:new Date().toISOString(),message:e.message})); // Đăng ký xử lý sự kiện error.
  client.on('message',(topic,bytes,packet={})=>{ // Đăng ký xử lý sự kiện message.
   let d;try{d=JSON.parse(bytes);}catch{return;} // Khai báo d cho bước xử lý sau.
   append('mqtt.jsonl',{at:new Date().toISOString(),topic,retain:!!packet.retain,payload:d}); // Gọi append để tiếp tục bước xử lý.
   // Chỉ nhận telemetry Wokwi mới, đúng device và phiên bản firmware.
   if(topic!==cfg.topicRoot+'/telemetry'||packet.retain||d.device_id!==cfg.deviceId||d.source!=='WOKWI'||d.firmware_revision!=='ds-loop-v1')return; // Kiểm nhóm điều kiện về topicRoot, cờ lưu bản tin retained, mã thiết bị, mã nguồn hoặc nguồn dữ liệu, phiên bản firmware; chỉ chạy nhánh khi biểu thức đúng.
   if(preflight)conflict=true; // Chỉ xử lý nhánh này khi preflight.
   if(local){const receivedAt=Date.now();pendingMqtt=recordMqtt(d,receivedAt)?null:{d,receivedAt};} // Chỉ xử lý nhánh này khi local.
   else if(session?.checkSession(d)){lastMqtt=d;fs.writeFileSync(path.join(runtime,'last-telemetry.json'),JSON.stringify({received_at:Date.now(),retain:false,payload:d}));} // Chỉ xử lý nhánh này khi kết quả session.checkSession.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  await waitForMqtt(client);await client.subscribeAsync(cfg.topicRoot+'/telemetry',{qos:1});await delay(3000); // Chờ hoàn tất: Gọi waitForMqtt để tiếp tục bước xử lý.
  if(closing)return;if(conflict)throw Error('An ESP32 is already publishing this topic; start this runner before the intended VS Code simulation');preflight=false; // Chỉ xử lý nhánh này khi cờ đang dừng.
  // Mở bộ đọc Serial và helper native cho đúng workspace.
  session=new VscodeSession({directory,profile:profile.name,buildId:local?buildId:undefined,onEvent:e=>{append('adapter.jsonl',e);if(e.type==='serial_boot')boot=e.boot;}}); // Cập nhật phiên cảm biến bằng kết quả VscodeSession.
  session.on('wire',data=>fs.appendFileSync(path.join(directory,'wire.bin'),data));session.on('line',line=>append('serial.log',line+'\n'));session.on('frame',f=>{ // Đăng ký xử lý sự kiện wire.
   append('serial-frames.jsonl',f); // Gọi append để tiếp tục bước xử lý.
   if(local&&pendingMqtt&&(recordMqtt(pendingMqtt.d,pendingMqtt.receivedAt)||Date.now()-pendingMqtt.receivedAt>500))pendingMqtt=null; // Chỉ xử lý nhánh này khi local và pendingMqtt và kết quả recordMqtt hoặc kết quả Date.now trừ receivedAt lớn hơn 500.
  });session.start(); // Gọi session.start để tiếp tục bước xử lý.
  phase='waiting for VS Code Boot / ds1 popup';publishState();heartbeat=setInterval(()=>{ // Cập nhật phase bằng chuỗi "waiting for VS Code Boot / ds1 popu".
   try{publishState();}catch(e){console.error(e.message);result.error=e.message;process.exitCode=1;void stopSafely('state publication error');} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  },500); // Cung cấp 500 cho cấu hình hoặc phép kiểm.
  const waiting={type:'vscode-waiting',pid:process.pid,directory};if(process.connected)process.send(waiting); // Khai báo waiting để lưu đối tượng dữ liệu.
  console.log('VSCODE_WAITING: Start Wokwi in '+session.workspace+' and open ds1 popup.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
  // Chờ số đo hợp lệ và popup ds1 được helper xác minh.
  while(!closing){ // Tiếp tục vòng lặp khi không có hoặc không đúng cờ đang dừng.
   if(session.latest?.sensor_ok){ // Chỉ xử lý nhánh này khi cờ cảm biến hợp lệ.
    const ui=await session.inspect(); // Khai báo ui để lưu kết quả session.inspect.
    if(closing)break; // Chỉ xử lý nhánh này khi cờ đang dừng.
    if(!ui.ok){ // Chỉ xử lý nhánh này khi không có hoặc không đúng ok.
     // The UI accessibility tree may still be loading during startup.
     // Retry inspection only. Native writes still require verified identity.
     if(ui.error!=='Workspace path could not be verified in the editor accessibility tree')throw Error(ui.error); // Chỉ xử lý nhánh này khi thông tin lỗi khác chuỗi "Workspace path could not be verifie".
     phase='waiting for VS Code workspace accessibility';publishState(); // Cập nhật phase bằng chuỗi "waiting for VS Code workspace acces".
     await delay(500); // Chờ hoàn tất: Chờ theo khoảng thời gian đã chỉ định.
     continue; // Bỏ qua mục hiện tại và chuyển sang lượt kế tiếp.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    if(ui.before!==undefined)break; // Chỉ xử lý nhánh này khi dữ liệu trước thao tác khác undefined.
   } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
   await delay(500); // Chờ hoàn tất: Chờ theo khoảng thời gian đã chỉ định.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(closing)return; // Chỉ xử lý nhánh này khi cờ đang dừng.
  // Ghép hai hook: kiểm cùng phiên và ghi ds1 có guard.
  bridge=await attachDs18b20Bridge(session,client,{...cfg,checkSession:checkBridgeSession,write:(s,t,g)=>s.write(t,g),onEvent:e=>{ // Cập nhật bridge bằng kết quả attachDs18b20Bridge.
   session.bridgeEvent(e);append('core-bridge.jsonl',e); // Gọi session.bridgeEvent để tiếp tục bước xử lý.
   if(e.type==='readback')result.readbacks++;if(e.type==='error')result.bridge_faults++; // Chỉ xử lý nhánh này khi type bằng chuỗi "readback".
  }}); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  // Báo bridge đang hoạt động và lưu vị trí log cho launcher.
  phase='running';publishState();fs.writeFileSync(local?path.join(runtime,'runner-latest.json'):path.join(root,'evidence/vscode-runner/latest.json'),JSON.stringify({directory,pid:process.pid,verified_build:verified},null,2)+'\n'); // Cập nhật phase bằng chuỗi "running".
  if(process.connected)process.send({type:'vscode-ready',boot:session.boot,directory});console.log('VSCODE_READY: MQTT + Serial/helper bridge active; CNC Monitor uses the same Boot.'); // Chỉ xử lý nhánh này khi cờ đã kết nối.
 }catch(e){console.error(e.message);result.error=result.error||e.message;process.exitCode=closing?(process.exitCode||0):1;await stop('error');} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
} // Kết thúc hàm main.
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;}); // Chỉ xử lý nhánh này khi main bằng mô-đun.
module.exports={bridgeSnapshot}; // Cập nhật exports bằng đối tượng dữ liệu.
