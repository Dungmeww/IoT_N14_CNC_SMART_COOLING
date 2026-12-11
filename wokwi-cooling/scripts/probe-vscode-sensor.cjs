// Standalone native-helper acceptance probe. Never imports Codex/Sky or MQTT.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:net để sử dụng net.
const {execFile}=require('node:child_process'),{promisify}=require('node:util'); // Nạp node:child_process để sử dụng execFile; Nạp node:util để sử dụng promisify.
const runFile=promisify(execFile); // Khai báo runFile để lưu kết quả promisify.
const {TelnetReceiver,parseData,verifyBuild}=require('./read-vscode-serial.cjs'); // Nạp ./read-vscode-serial.cjs để sử dụng TelnetReceiver, parseData, verifyBuild.
const root=path.resolve(__dirname,'..'),workspace=path.join(root,'firmware'); // Khai báo thư mục gốc để lưu kết quả path.resolve; Khai báo workspace để lưu kết quả path.join.
const helper=path.join(root,'.tools/vscode-sensor-helper.exe'); // Khai báo helper để lưu kết quả path.join.
async function main(){ // Hàm main: điều phối quá trình khởi động, chạy và dừng hệ thống.
 const verified=verifyBuild();if(!fs.existsSync(helper))throw Error('Run build-sensor-helper.ps1 first'); // Khai báo cờ đã xác minh để lưu kết quả đối chiếu hash mã nguồn, ELF và BIN với bản kê build.
 const id=new Date().toISOString().replace(/[-:.]/g,''),evidence=path.join(root,'evidence/vscode-sensor-helper',id); // Khai báo mã nhận diện để lưu kết quả .replace; Khai báo bằng chứng kiểm thử để lưu kết quả path.join.
 fs.mkdirSync(evidence,{recursive:true}); // Tạo thư mục đầu ra cần dùng.
 const guardPath=path.join(evidence,'live-serial-guard.json'); // Khai báo guardPath để lưu kết quả path.join.
 const raw=fs.openSync(path.join(evidence,'wire.bin'),'wx'),log=fs.openSync(path.join(evidence,'serial.log'),'wx'); // Khai báo raw để lưu kết quả fs.openSync; Khai báo log để lưu kết quả fs.openSync.
 const report={started:new Date().toISOString(),status:'RUNNING',verified_build:verified,helper,steps:[],frames:[],bytes_received:0,payload_bytes_written:0,dashboard_bridge_started:false,boost_sent:false}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
 let socket,retry,connected=false,closed=false,boot=null,pending='',problem=null,last=null,lastUi=null,lastAttempt=null; // Khai báo kết nối socket cho bước xử lý sau; Khai báo retry cho bước xử lý sau; Khai báo cờ đã kết nối để lưu sai; Khai báo cờ đã đóng để lưu sai; Khai báo phiên khởi động để lưu null; Khai báo các yêu cầu đang chờ để lưu chuỗi…
 const sockets=[]; // Khai báo sockets để lưu danh sách 0 mục.
 function guard(){ // Hàm guard: xử lý hàm kiểm điều kiện trước thao tác trong mô-đun hiện tại.
  const temp=guardPath+'.new'; // Khai báo temp để lưu guardPath cộng chuỗi ".new".
  fs.writeFileSync(temp,JSON.stringify({connected,boot,seq:last?.seq||0,received_at_ms:last?.received_at_ms||0})); // Ghi dữ liệu vào tệp đã chọn.
  fs.renameSync(temp,guardPath); // Đổi tên tệp để công bố kết quả ghi hoàn tất.
 } // Kết thúc hàm guard.
 function connect(){ // Hàm connect: xử lý connect trong mô-đun hiện tại.
  if(closed)return;const decoder=new TelnetReceiver();pending=''; // Chỉ xử lý nhánh này khi cờ đã đóng.
  socket=net.createConnection({host:'127.0.0.1',port:4000});sockets.push(socket); // Cập nhật kết nối socket bằng kết quả net.createConnection.
  socket.on('connect',()=>{connected=true;try{guard();}catch(e){problem=e;}console.log('SERIAL_CONNECTED receive-only');}); // Đăng ký xử lý sự kiện connect.
  socket.on('data',chunk=>{ // Đăng ký xử lý sự kiện data.
   if(closed)return;report.bytes_received+=chunk.length;fs.writeSync(raw,chunk);pending+=decoder.decode(chunk).toString('utf8'); // Chỉ xử lý nhánh này khi cờ đã đóng.
   if(pending.length>65536){problem=Error('Bounded Serial buffer exceeded');return;} // Chỉ xử lý nhánh này khi độ dài dữ liệu lớn hơn 65536.
   while(pending.includes('\n')){ // Tiếp tục vòng lặp khi danh sách có chuỗi "\n".
    const at=pending.indexOf('\n'),line=pending.slice(0,at).replace(/\r$/,'');pending=pending.slice(at+1);fs.writeSync(log,line+'\n'); // Khai báo at để lưu kết quả pending.indexOf; Khai báo line để lưu kết quả .replace.
    const b=line.match(/^\[BOOT\] id=([\w-]+)\s/); // Khai báo b để lưu kết quả line.match.
    if(b){if(boot&&boot!==b[1])problem=Error('Boot changed');boot=b[1];console.log('SERIAL_BOOT '+boot);} // Chỉ xử lý nhánh này khi b.
    const f=parseData(line);if(!f)continue; // Khai báo f để lưu kết quả đọc dòng Serial thành số đo, PWM, trạng thái và mã Boot.
    if(!boot||f.boot!==boot||(last&&(f.seq<=last.seq||f.uptime_ms<=last.uptime_ms))){problem=Error('Serial identity mismatch');continue;} // Kiểm nhóm điều kiện về phiên khởi động, số thứ tự mẫu, thời gian ESP32 đã chạy; chỉ chạy nhánh khi biểu thức đúng.
    last={...f,received_at_ms:Date.now()};report.frames.push(last);try{guard();}catch(e){problem=e;} // Cập nhật last bằng đối tượng dữ liệu.
   } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  socket.on('error',e=>{if(!closed&&e.code!=='ECONNREFUSED')problem=e;}); // Đăng ký xử lý sự kiện error.
  socket.on('close',()=>{if(closed)return;if(connected){connected=false;try{guard();}catch{}problem=Error('Serial disconnected');}else retry=setTimeout(connect,250);}); // Đăng ký xử lý sự kiện close.
 } // Kết thúc hàm connect.
 async function until(predicate,timeout,label){ // Hàm until: chờ điều kiện đạt trong giới hạn thời gian.
  const start=Date.now();while(!predicate()){if(problem)throw problem;if(Date.now()-start>timeout)throw Error('Timed out: '+label);await new Promise(r=>setTimeout(r,100));} // Khai báo start để lưu kết quả Date.now.
  if(problem)throw problem; // Chỉ xử lý nhánh này khi problem.
 } // Kết thúc hàm until.
 async function callHelper(action,target){ // Hàm callHelper: xử lý callHelper trong mô-đun hiện tại.
  const args=[action,workspace];if(action==='set')args.push(String(target),guardPath,boot); // Khai báo tham số chạy để lưu danh sách 2 mục.
  const started=Date.now(); // Khai báo mốc bắt đầu để lưu kết quả Date.now.
  let result; // Khai báo kết quả xử lý cho bước xử lý sau.
  try{result=await runFile(helper,args,{windowsHide:true,timeout:12000,maxBuffer:32768});} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  catch(e){let detail;try{const d=JSON.parse(e.stdout);detail=d.error||[d.phase,d.exception].filter(Boolean).join(': ');}catch{}throw Error(detail||e.message);} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  const response=JSON.parse(result.stdout);if(!response.ok)throw Error(response.error); // Khai báo phản hồi để lưu kết quả JSON.parse.
  return {...response,elapsed_ms:Date.now()-started}; // Trả về đối tượng dữ liệu cho nơi gọi.
 } // Kết thúc hàm callHelper.
 connect();console.log('WAITING_FOR_VSCODE_BOOT: start the configured simulator; open ds1 popup once visible.'); // Gọi connect để tiếp tục bước xử lý.
 try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  await until(()=>last?.sensor_ok,180000,'fresh Boot/DATA'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  console.log('SERIAL_READY boot='+boot+'; waiting for DS popup'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
  let inspect; // Khai báo inspect cho bước xử lý sau.
  const start=Date.now(); // Khai báo start để lưu kết quả Date.now.
  while(true){ // Tiếp tục vòng lặp khi đúng.
   inspect=await callHelper('inspect');report.inspect=inspect; // Cập nhật inspect bằng kết quả callHelper.
   if(inspect.before!==undefined)break; // Chỉ xử lý nhánh này khi dữ liệu trước thao tác khác undefined.
   if(Date.now()-start>60000)throw Error('DS popup not open or not uniquely identifiable'); // Chỉ xử lý nhánh này khi kết quả Date.now trừ start lớn hơn 60000.
   await new Promise(r=>setTimeout(r,1000)); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  for(const target of [45,46,45]){ // Duyệt từng mục trong danh sách 3 mục để xử lý độc lập.
   if(!connected||Date.now()-last.received_at_ms>2000)throw Error('Stale Serial before native helper call'); // Chỉ xử lý nhánh này khi không có hoặc không đúng cờ đã kết nối hoặc kết quả Date.now trừ received_at_ms lớn hơn 2000.
   const before=last.seq,requested=Date.now(); // Khai báo dữ liệu trước thao tác để lưu số thứ tự mẫu; Khai báo requested để lưu kết quả Date.now.
   lastAttempt=target;const ui=await callHelper('set',target);lastUi=ui.after; // Cập nhật lastAttempt bằng target.
   await until(()=>report.frames.filter(f=>f.seq>before&&f.sensor_ok&&Math.abs(f.sensor-target)<=0.3).length>=2,10000,'DS readback '+target); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
   const matching=report.frames.filter(f=>f.seq>before&&f.sensor_ok&&Math.abs(f.sensor-target)<=0.3).slice(0,2); // Khai báo matching để lưu kết quả .slice.
   const step={target,requested_at_ms:requested,ui,readback:matching,readback_after_request_ms:matching[0].received_at_ms-requested}; // Khai báo step để lưu đối tượng dữ liệu.
   report.steps.push(step);console.log(JSON.stringify({target,boot,ui_before:ui.before,ui_after:ui.after,helper_ms:ui.elapsed_ms,seq:matching.map(f=>f.seq),sensor:matching.map(f=>f.sensor),chip_model:matching.map(f=>f.chip_model)})); // Lưu mục mới vào steps.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(JSON.stringify(verifyBuild())!==JSON.stringify(verified))throw Error('Pinned source/config/build changed'); // Chỉ xử lý nhánh này khi kết quả JSON.stringify khác kết quả JSON.stringify.
  report.status='PASS_STANDALONE_DS1_HELPER_RFC2217'; // Cập nhật kết quả trạng thái bằng chuỗi "PASS_STANDALONE_DS1_HELPER_RFC2217".
 }catch(e){report.status='FAIL_STANDALONE_DS1_HELPER_RFC2217';report.error=e.message; // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  if(lastAttempt===46&&connected&&!problem){try{report.recovery=await callHelper('set',45);}catch(recovery){report.recovery_error=recovery.message;}} // Chỉ xử lý nhánh này khi lastAttempt bằng 46 và cờ đã kết nối và không có hoặc không đúng problem.
 }finally{ // Hoàn tất các tham số của bước xử lý hiện tại.
  report.payload_bytes_written=sockets.reduce((n,s)=>n+s.bytesWritten,0); // Cập nhật payload_bytes_written bằng kết quả sockets.reduce.
  if(report.payload_bytes_written!==0){report.status='FAIL_STANDALONE_DS1_HELPER_RFC2217';report.error='Serial receive-only contract violated';} // Chỉ xử lý nhánh này khi payload_bytes_written khác 0.
  closed=true;clearTimeout(retry);connected=false;try{guard();}catch(e){report.guard_cleanup_error=e.message;}socket?.destroy();fs.closeSync(raw);fs.closeSync(log); // Cập nhật cờ đã đóng bằng đúng.
  report.boot_id=boot;report.finished=new Date().toISOString();report.simulation_stopped_at_end=false; // Cập nhật mã Boot bằng phiên khởi động.
  fs.writeFileSync(path.join(evidence,'result.json'),JSON.stringify(report,null,2)+'\n'); // Ghi dữ liệu vào tệp đã chọn.
  fs.writeFileSync(path.join(root,'evidence/vscode-sensor-helper/latest.json'),JSON.stringify({status:report.status,result:path.join(evidence,'result.json')},null,2)+'\n'); // Ghi dữ liệu vào tệp đã chọn.
  console.log(JSON.stringify({status:report.status,boot,steps:report.steps.length,payload_bytes_written:report.payload_bytes_written,evidence,error:report.error})); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
  process.exitCode=report.status.startsWith('PASS')?0:1; // Cập nhật exitCode bằng giá trị tùy điều kiện.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc hàm main.
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;}); // Chỉ xử lý nhánh này khi main bằng mô-đun.
