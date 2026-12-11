const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto'),mqtt=require('mqtt'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:crypto để sử dụng randomUUID; Nạp mqtt để sử dụng mqtt.
const {VscodeSession}=require('./vscode-session.cjs'),{attachDs18b20Bridge}=require('./ds18b20-boost.cjs'); // Nạp ./vscode-session.cjs để sử dụng VscodeSession; Nạp ./ds18b20-boost.cjs để sử dụng attachDs18b20Bridge.
const {verifyBuild}=require('./read-vscode-serial.cjs'),{waitForMqtt}=require('./mqtt-ready.cjs'),{acquire}=require('./ownership.cjs'); // Nạp ./read-vscode-serial.cjs để sử dụng verifyBuild; Nạp ./mqtt-ready.cjs để sử dụng waitForMqtt; Nạp ./ownership.cjs để sử dụng acquire.
const cfg=require('../config.json'),root=path.resolve(__dirname,'..'); // Nạp ../config.json để sử dụng cfg.
async function main(){ // Hàm main: điều phối quá trình khởi động, chạy và dừng hệ thống.
 const verified=verifyBuild(),release=acquire('wokwi-session'); // Khai báo cờ đã xác minh để lưu kết quả đối chiếu hash mã nguồn, ELF và BIN với bản kê build; Khai báo hàm trả khóa sở hữu để lưu kết quả giữ khóa sở hữu để ngăn mở phiên trùng.
 const id=new Date().toISOString().replace(/[-:.]/g,''),directory=path.join(root,'evidence/vscode-bridge',id);fs.mkdirSync(directory,{recursive:true}); // Khai báo mã nhận diện để lưu kết quả .replace; Khai báo thư mục để lưu kết quả path.join.
 const report={started:new Date().toISOString(),status:'RUNNING',verified_build:verified,commands:[],telemetry:[],core_events:[],adapter_events:[],dashboard_started:false,boost_sent:false}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
 const append=(name,data)=>fs.appendFileSync(path.join(directory,name),typeof data==='string'?data:JSON.stringify(data)+'\n'); // Khai báo append để lưu hàm xử lý.
 let session,bridge,client,problem=null,boot,preflight=true,conflict=false,manualArmed=false,manualCommand=null; // Khai báo phiên cảm biến cho bước xử lý sau; Khai báo bridge cho bước xử lý sau; Khai báo MQTT client cho bước xử lý sau; Khai báo problem để lưu null; Khai báo phiên khởi động cho bước xử lý sau; Khai báo preflight để lưu đúng;…
 const until=async(predicate,timeout,label)=>{const start=Date.now();while(!predicate()){if(problem)throw problem;if(Date.now()-start>timeout)throw Error('Timed out: '+label);await new Promise(r=>setTimeout(r,100));}if(problem)throw problem;}; // Khai báo until để lưu hàm xử lý.
 const readbacks=()=>report.core_events.filter(e=>e.type==='readback'); // Khai báo readbacks để lưu hàm xử lý.
 const currentFrames=()=>report.telemetry.filter(d=>d.boot_id===boot); // Khai báo currentFrames để lưu hàm xử lý.
 const command=async source=>{ // Khai báo command để lưu hàm xử lý.
  if(!boot||!session.latest||Date.now()-session.latest.received_at_ms>2000)throw Error('No fresh Serial identity for command'); // Chỉ xử lý nhánh này khi không có hoặc không đúng phiên khởi động hoặc không có hoặc không đúng mẫu mới nhất hoặc kết quả Date.now trừ received_at_ms lớn hơn 2000.
  const payload={id:randomUUID(),device_id:cfg.deviceId,boot_id:boot,control_source:source}; // Khai báo nội dung bản tin để lưu đối tượng dữ liệu.
  report.commands.push({at:new Date().toISOString(),topic:cfg.topicRoot+'/cmd/simulation',payload}); // Lưu mục mới vào danh sách lệnh.
  if(source==='MANUAL')manualCommand=payload; // Chỉ xử lý nhánh này khi mã nguồn hoặc nguồn dữ liệu bằng chuỗi "MANUAL".
  await new Promise((resolve,reject)=>client.publish(cfg.topicRoot+'/cmd/simulation',JSON.stringify(payload),{qos:1,retain:false},e=>e?reject(e):resolve())); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
  console.log('SOURCE_COMMAND '+source+' '+payload.id);return payload; // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  client=mqtt.connect(`mqtt://${cfg.broker}:${cfg.brokerPort}`,{clientId:'cnc-vscode-bridge-probe-'+Date.now(),reconnectPeriod:1000,connectTimeout:12000}); // Cập nhật MQTT client bằng kết quả mqtt.connect.
  client.on('error',e=>append('mqtt-errors.jsonl',{at:new Date().toISOString(),message:e.message})); // Đăng ký xử lý sự kiện error.
  client.on('message',(topic,bytes,packet={})=>{ // Đăng ký xử lý sự kiện message.
   let d;try{d=JSON.parse(bytes);}catch{return;} // Khai báo d cho bước xử lý sau.
   append('mqtt.jsonl',{at:new Date().toISOString(),topic,retain:!!packet.retain,payload:d}); // Gọi append để tiếp tục bước xử lý.
   if(topic===cfg.topicRoot+'/telemetry'&&!packet.retain&&d.device_id===cfg.deviceId&&d.source==='WOKWI'&&d.firmware_revision==='ds-loop-v1'){ // Kiểm nhóm điều kiện về topicRoot, cờ lưu bản tin retained, mã thiết bị, mã nguồn hoặc nguồn dữ liệu, phiên bản firmware; chỉ chạy nhánh khi biểu thức đúng.
    if(preflight)conflict=true; // Chỉ xử lý nhánh này khi preflight.
    report.telemetry.push({received_at_ms:Date.now(),...d}); // Lưu mục mới vào telemetry.
    if(boot&&d.boot_id!==boot)problem=Error('Conflicting live MQTT boot'); // Chỉ xử lý nhánh này khi phiên khởi động và mã Boot khác phiên khởi động.
   } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  await waitForMqtt(client);await client.subscribeAsync([cfg.topicRoot+'/telemetry',cfg.topicRoot+'/cmd/simulation',cfg.topicRoot+'/status'],{qos:1}); // Chờ hoàn tất: Gọi waitForMqtt để tiếp tục bước xử lý.
  await new Promise(r=>setTimeout(r,3000));if(conflict)throw Error('Existing live ESP32 publishes this topic; no second simulation started');preflight=false; // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
  session=new VscodeSession({directory,onEvent:e=>{ // Cập nhật phiên cảm biến bằng kết quả VscodeSession.
   report.adapter_events.push(e);append('adapter.jsonl',e); // Lưu mục mới vào adapter_events.
   if(e.type==='serial_boot'){boot=e.boot;console.log('SERIAL_BOOT '+boot);} // Chỉ xử lý nhánh này khi type bằng chuỗi "serial_boot".
   if(e.type==='helper_start'&&manualArmed&&!manualCommand){manualArmed=false;command('MANUAL').catch(e=>problem=e);} // Chỉ xử lý nhánh này khi type bằng chuỗi "helper_start" và manualArmed và không có hoặc không đúng manualCommand.
   if(['helper_applied','helper_cancelled','permit_revoked'].includes(e.type))console.log(JSON.stringify(e)); // Chỉ xử lý nhánh này khi danh sách có type.
  }}); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  session.on('wire',bytes=>fs.appendFileSync(path.join(directory,'wire.bin'),bytes));session.on('line',line=>append('serial.log',line+'\n')); // Đăng ký xử lý sự kiện wire.
  session.on('frame',f=>append('serial-frames.jsonl',f));session.start(); // Đăng ký xử lý sự kiện frame.
  console.log('WAITING_FOR_VSCODE_BOOT_POPUP: start pinned simulator and open ds1 popup; no Dashboard/BOOST.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
  await until(()=>session.latest?.sensor_ok,180000,'fresh Serial'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  let inspect;const popupStart=Date.now(); // Khai báo inspect cho bước xử lý sau.
  while(true){inspect=await session.inspect();if(!inspect.ok)throw Error(inspect.error);if(inspect.before!==undefined)break;if(Date.now()-popupStart>60000)throw Error('Open ds1 popup before attaching bridge');await new Promise(r=>setTimeout(r,1000));} // Tiếp tục vòng lặp khi đúng.
  report.native_identity=inspect;report.initial_sensor=session.latest.sensor; // Cập nhật native_identity bằng inspect.
  bridge=await attachDs18b20Bridge(session,client,{...cfg,checkSession:(s,d)=>s.checkSession(d),write:(s,t,g)=>s.write(t,g),onEvent:e=>{ // Cập nhật bridge bằng kết quả attachDs18b20Bridge.
   session.bridgeEvent(e);report.core_events.push(e);append('core-bridge.jsonl',e); // Gọi session.bridgeEvent để tiếp tục bước xử lý.
   if(e.type==='error')problem=Error(e.message); // Chỉ xử lý nhánh này khi type bằng chuỗi "error".
   if(e.type==='readback')console.log('DS_READBACK '+JSON.stringify(e)); // Chỉ xử lý nhánh này khi type bằng chuỗi "readback".
  }}); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  await until(()=>readbacks().length>=3,30000,'three MODEL readbacks'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  if(!currentFrames().some(d=>d.ds18b20_ok&&Math.abs(d.ds18b20_temperature-report.initial_sensor)>=0.25))throw Error('DS never changed under real MODEL feedback'); // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả .some.
  report.initial_model_readbacks=readbacks().slice();manualArmed=true; // Cập nhật initial_model_readbacks bằng kết quả .slice.
  await until(()=>manualCommand&&currentFrames().some(d=>d.sensor_drive==='MANUAL'&&d.last_command_id===manualCommand.id),15000,'MANUAL execution'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  await until(()=>report.adapter_events.some(e=>e.type==='helper_cancelled'&&e.write_applied===false),12000,'pending native write cancellation'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  const manualFrames=currentFrames().filter(d=>d.sensor_drive==='MANUAL'&&d.sensor_ok);const manualSeq=manualFrames[0]?.seq||0; // Khai báo manualFrames để lưu kết quả .filter.
  await until(()=>currentFrames().filter(d=>d.sensor_drive==='MANUAL'&&d.sensor_ok&&d.seq>=(manualSeq||0)).length>=3,8000,'fresh samples in MANUAL'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  report.manual_confirmation=currentFrames().find(d=>d.sensor_drive==='MANUAL'&&d.last_command_id===manualCommand.id); // Cập nhật manual_confirmation bằng kết quả .find.
  report.manual_samples=currentFrames().filter(d=>d.sensor_drive==='MANUAL'&&d.sensor_ok); // Cập nhật manual_samples bằng kết quả .filter.
  const manualAt=report.manual_confirmation.received_at_ms; // Khai báo manualAt để lưu received_at_ms.
  if(report.adapter_events.some(e=>e.type==='helper_applied'&&Date.parse(e.at)>manualAt))throw Error('Helper wrote after MANUAL confirmation'); // Chỉ xử lý nhánh này khi kết quả report.adapter_events.some.
  const count=readbacks().length,resume=await command('MODEL'); // Khai báo số lượng để lưu độ dài dữ liệu; Khai báo resume để lưu kết quả command.
  await until(()=>currentFrames().some(d=>d.sensor_drive==='MODEL'&&d.last_command_id===resume.id&&d.sensor_ok),15000,'MODEL resume'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  await until(()=>readbacks().length>=count+3,30000,'MODEL readbacks after MANUAL'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  report.resumed_model_readbacks=readbacks().slice(count);report.final_bridge_state=bridge.state; // Cập nhật resumed_model_readbacks bằng kết quả .slice.
  if(bridge.state.fault||bridge.state.mode!=='MODEL'||bridge.state.boot!==boot)throw Error('Bridge did not resume cleanly'); // Chỉ xử lý nhánh này khi fault hoặc mode khác chuỗi "MODEL" hoặc phiên khởi động khác phiên khởi động.
  if(currentFrames().some(d=>d.mode!=='AUTO'||d.boost_remaining_ms!==0))throw Error('Unexpected BOOST/non-AUTO state'); // Chỉ xử lý nhánh này khi kết quả .some.
  if(JSON.stringify(verifyBuild())!==JSON.stringify(verified))throw Error('Pinned build changed'); // Chỉ xử lý nhánh này khi kết quả JSON.stringify khác kết quả JSON.stringify.
  report.status='PASS_VSCODE_BRIDGE_MODEL_AUTO_MANUAL_CANCEL'; // Cập nhật kết quả trạng thái bằng chuỗi "PASS_VSCODE_BRIDGE_MODEL_AUTO_MANUA".
 }catch(e){report.status='FAIL_VSCODE_BRIDGE_MODEL_AUTO_MANUAL_CANCEL';report.error=e.message; // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
 }finally{ // Hoàn tất các tham số của bước xử lý hiện tại.
  bridge?.dispose();if(session){const start=Date.now();while(session.active&&Date.now()-start<13000)await new Promise(r=>setTimeout(r,50));session.close();report.serial_payload_bytes_written=session.payloadBytesWritten;} // Gọi bridge.dispose để tiếp tục bước xử lý.
  if(client)await new Promise(r=>client.end(true,r));release(); // Chỉ xử lý nhánh này khi MQTT client.
  if(report.serial_payload_bytes_written!==undefined&&report.serial_payload_bytes_written!==0){report.status='FAIL_VSCODE_BRIDGE_MODEL_AUTO_MANUAL_CANCEL';report.error='Serial receive-only violation';} // Chỉ xử lý nhánh này khi serial_payload_bytes_written khác undefined và serial_payload_bytes_written khác 0.
  report.boot_id=boot;report.finished=new Date().toISOString();report.simulation_stopped_at_end=false; // Cập nhật mã Boot bằng phiên khởi động.
  fs.writeFileSync(path.join(directory,'result.json'),JSON.stringify(report,null,2)+'\n');fs.writeFileSync(path.join(root,'evidence/vscode-bridge/latest.json'),JSON.stringify({status:report.status,result:path.join(directory,'result.json')},null,2)+'\n'); // Ghi dữ liệu vào tệp đã chọn.
  console.log(JSON.stringify({status:report.status,boot,readbacks:readbacks().length,serial_payload_bytes_written:report.serial_payload_bytes_written,directory,error:report.error}));process.exitCode=report.status.startsWith('PASS')?0:1; // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc hàm main.
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;}); // Chỉ xử lý nhánh này khi main bằng mô-đun.
