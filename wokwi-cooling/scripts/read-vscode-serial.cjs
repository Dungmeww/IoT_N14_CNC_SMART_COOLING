// Receive-only probe of the installed Wokwi VS Code RFC2217 server.
// No socket writes, UART commands, Telnet negotiation, RTS/DTR, MQTT or UI control.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),crypto=require('node:crypto'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:net để sử dụng net; Nạp node:crypto để sử dụng crypto.
const root=path.resolve(__dirname,'..'); // Khai báo thư mục gốc để lưu kết quả path.resolve.
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); // Hàm hash: tính SHA-256 của tệp để đối chiếu tính toàn vẹn.
// Bỏ byte điều khiển Telnet, giữ dữ liệu UART nhận được.
class TelnetReceiver { // Khai báo lớp TelnetReceiver để quản lý trạng thái và các thao tác liên quan.
 constructor(){this.state='data';} // Phương thức constructor: khởi tạo trạng thái, mã thiết bị và đồng hồ của đối tượng.
 decode(chunk){ // Phương thức decode: xử lý trạng thái và dữ liệu của đối tượng.
  const bytes=[]; // Khai báo dữ liệu byte để lưu danh sách 0 mục.
  for(const b of chunk){ // Duyệt từng mục trong chunk để xử lý độc lập.
   switch(this.state){ // Chọn nhánh xử lý theo trạng thái.
    case 'data':if(b===255)this.state='iac';else bytes.push(b);break; // Xử lý trường hợp chuỗi "data".
    case 'iac':if(b===255){bytes.push(b);this.state='data';}else if(b===250)this.state='sub';else if(b>=251&&b<=254)this.state='option';else this.state='data';break; // Xử lý trường hợp chuỗi "iac".
    case 'option':this.state='data';break; // Xử lý trường hợp chuỗi "option".
    case 'sub':if(b===255)this.state='subIac';break; // Xử lý trường hợp chuỗi "sub".
    case 'subIac':this.state=b===240?'data':'sub';break; // Xử lý trường hợp chuỗi "subIac".
   } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  return Buffer.from(bytes); // Trả về kết quả Buffer.from cho nơi gọi.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc khai báo lớp TelnetReceiver.
// Tách dòng DATA thành nhiệt độ, PWM, trạng thái, Boot và seq.
function parseData(line){ // Hàm parseData: đọc dòng Serial thành số đo, PWM, trạng thái và mã Boot.
 const m=line.match(/^\[DATA\] sensor=([-\d.]+|nan)C sensor_ok=(true|false) chip_model=([-\d.]+|nan)C pwm_raw=(\d+) pwm=([\d.]+)% state=(\w+) boost_ms=(\d+) seq=(\d+) uptime_ms=(\d+) boot=([\w-]+) heat_w=([\d.]+)$/); // Khai báo m để lưu kết quả line.match.
 if(!m)return null; // Chỉ xử lý nhánh này khi không có hoặc không đúng m.
 return {sensor:m[1]==='nan'?null:Number(m[1]),sensor_ok:m[2]==='true',chip_model:m[3]==='nan'?null:Number(m[3]),pwm_raw:Number(m[4]),pwm:Number(m[5]),state:m[6],boost_ms:Number(m[7]),seq:Number(m[8]),uptime_ms:Number(m[9]),boot:m[10],heat_w:Number(m[11])}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm parseData.
// Đối chiếu manifest, thư mục và hash build Local đã ghim.
function verifyLocalBuild(buildId){ // Hàm verifyLocalBuild: xác minh source và binary của build Local đã ghim.
 try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  const selected=require('./mqtt-profile.cjs').resolveLocalFirmwarePaths(buildId); // Khai báo lựa chọn build để lưu kết quả .resolveLocalFirmwarePaths.
  require('./local-staging.cjs').inspectLocalStaging(buildId); // Gọi .inspectLocalStaging để tiếp tục bước xử lý.
  const manifestPath=selected.manifestFile; // Khai báo manifestPath để lưu tệp kê hash.
  const exact=p=>{if(fs.realpathSync.native(p).toLowerCase()!==path.resolve(p).toLowerCase())throw Error();return p;}; // Khai báo exact để lưu hàm xử lý.
  exact(manifestPath);exact(selected.wokwiConfig); // Gọi exact để tiếp tục bước xử lý.
  const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8')); // Khai báo bản kê hash để lưu kết quả JSON.parse.
  if(manifest.profile!=='local'||manifest.buildId!==buildId||manifest.status!=='BUILD_PASS_RUNTIME_NOT_TESTED'|| // Kiểm nhóm điều kiện về hồ sơ cấu hình, mã build, kết quả trạng thái, mã thoát trình biên dịch, kết quả dọn header tạm; chỉ chạy nhánh khi biểu thức đúng.
     manifest.compileExitCode!==0||!manifest.headersRemoved||!manifest.elfValid)throw Error(); // Tiếp tục đối chiếu mã thoát trình biên dịch khác 0.
  const text=fs.readFileSync(selected.wokwiConfig,'utf8'); // Khai báo nội dung văn bản để lưu kết quả fs.readFileSync.
  if((text.match(/^\[wokwi\]\s*$/gm)||[]).length!==1||/^\s*\[(?!wokwi\])/m.test(text)|| // Kiểm nhóm điều kiện về độ dài dữ liệu, match, test; chỉ chạy nhánh khi biểu thức đúng.
     !/^version\s*=\s*1\s*$/m.test(text)||!/^rfc2217ServerPort\s*=\s*4000\s*$/m.test(text))throw Error(); // Kiểm tra không có hoặc không đúng kết quả /^version\s*=\s*1\s*$/m.test.
  const files={}; // Khai báo danh sách tệp để lưu đối tượng dữ liệu.
  for(const [key,name] of [['firmware','sketch.ino.merged.bin'],['elf','sketch.ino.elf']]){ // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
   const rows=[...text.matchAll(new RegExp('^'+key+'\\s*=\\s*([\'\"])([^\'\"]+)\\1\\s*$','gm'))]; // Khai báo các mục dữ liệu để lưu danh sách 1 mục.
   if(rows.length!==1)throw Error(); // Chỉ xử lý nhánh này khi độ dài dữ liệu khác 1.
   const file=path.resolve(path.dirname(selected.wokwiConfig),rows[0][2]); // Khai báo đường dẫn tệp để lưu kết quả path.resolve.
   if(file.toLowerCase()!==path.join(selected.buildDir,'build',name).toLowerCase())throw Error(); // Chỉ xử lý nhánh này khi kết quả file.toLowerCase khác kết quả .toLowerCase.
   exact(file);const recorded=manifest.artifacts.filter(a=>path.resolve(a.path).toLowerCase()===file.toLowerCase()); // Gọi exact để tiếp tục bước xử lý.
   if(recorded.length!==1||hash(file)!==recorded[0].sha256)throw Error(); // Chỉ xử lý nhánh này khi độ dài dữ liệu khác 1 hoặc kết quả tính SHA-256 để phát hiện thay đổi tệp khác hash SHA-256.
   files[key]={path:file,sha256:recorded[0].sha256}; // Cập nhật [key] bằng đối tượng dữ liệu.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  for(const name of ['sketch.ino','diagram.json','libraries.txt']){ // Duyệt từng mục trong danh sách 3 mục để xử lý độc lập.
   const file=exact(path.join(selected.firmwareWorkspace,name)),recorded=manifest.sourceHashes.filter(s=>path.resolve(s.path).toLowerCase()===file.toLowerCase()); // Khai báo đường dẫn tệp để lưu kết quả exact; Khai báo recorded để lưu kết quả manifest.sourceHashes.filter.
   if(recorded.length!==1||hash(file)!==recorded[0].sha256)throw Error();files[name]={path:file,sha256:recorded[0].sha256}; // Chỉ xử lý nhánh này khi độ dài dữ liệu khác 1 hoặc kết quả tính SHA-256 để phát hiện thay đổi tệp khác hash SHA-256.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(fs.existsSync(path.join(selected.firmwareWorkspace,'mqtt_private.h')))throw Error(); // Chỉ xử lý nhánh này khi đường dẫn đã tồn tại.
  return {profile:'local',buildId,workspace:selected.firmwareWorkspace,manifest:manifestPath, // Trả về đối tượng dữ liệu cho nơi gọi.
   config:{path:selected.wokwiConfig,sha256:hash(selected.wokwiConfig)},files}; // Đặt trường cấu hình của đối tượng dữ liệu hoặc cấu hình.
 }catch{throw Error('Local build verification failed (details redacted)');} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
} // Kết thúc hàm verifyLocalBuild.
// Kiểm đúng ELF/BIN và source ghim trước khi mở phiên Serial.
function verifyBuild(selection){ // Hàm verifyBuild: đối chiếu hash mã nguồn, ELF và BIN với bản kê build.
 if(selection!==undefined){ // Chỉ xử lý nhánh này khi selection khác undefined.
  if(!selection||typeof selection!=='object'||Array.isArray(selection)||Object.keys(selection).some(k=>!['profile','buildId'].includes(k)))throw Error('Invalid build selection'); // Chỉ xử lý nhánh này khi không có hoặc không đúng selection hoặc kiểu dữ liệu của selection khác chuỗi "object" hoặc selection là mảng hoặc kết quả .some.
  if(selection.profile==='local')return verifyLocalBuild(selection.buildId); // Chỉ xử lý nhánh này khi hồ sơ cấu hình bằng chuỗi "local".
  if(selection.profile!=='hivemq'||selection.buildId!==undefined)throw Error('Invalid build selection'); // Chỉ xử lý nhánh này khi hồ sơ cấu hình khác chuỗi "hivemq" hoặc mã build khác undefined.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 const configPath=path.join(root,'firmware/wokwi.toml'),text=fs.readFileSync(configPath,'utf8'); // Khai báo configPath để lưu kết quả path.join; Khai báo nội dung văn bản để lưu kết quả fs.readFileSync.
 // This probe accepts the deliberately small, pinned project config only.
 if((text.match(/^\[wokwi\]\s*$/gm)||[]).length!==1||/^\s*\[(?!wokwi\])/m.test(text))throw Error('Unexpected TOML sections'); // Chỉ xử lý nhánh này khi độ dài dữ liệu khác 1 hoặc kết quả /^\s*\[(?!wokwi\])/m.test.
 if(!/^version\s*=\s*1\s*$/m.test(text)||!/^rfc2217ServerPort\s*=\s*4000\s*$/m.test(text))throw Error('Expected Wokwi version1 and port4000'); // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả /^version\s*=\s*1\s*$/m.test hoặc không có hoặc không đúng kết quả /^rfc2217ServerPort\s*=\s*4000\s*$/m.test.
 const pointer=JSON.parse(fs.readFileSync(path.join(root,'evidence/firmware-build/latest.json'))); // Khai báo pointer để lưu kết quả JSON.parse.
 const manifest=JSON.parse(fs.readFileSync(pointer.manifest)); // Khai báo bản kê hash để lưu kết quả JSON.parse.
 if(manifest.status!=='BUILD_PASS_RUNTIME_NOT_TESTED')throw Error('Expected verified build manifest'); // Chỉ xử lý nhánh này khi kết quả trạng thái khác chuỗi "BUILD_PASS_RUNTIME_NOT_TESTED".
 const files={}; // Khai báo danh sách tệp để lưu đối tượng dữ liệu.
 for(const key of ['firmware','elf']){ // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
  const rows=[...text.matchAll(new RegExp('^'+key+'\\s*=\\s*([\'\"])([^\'\"]+)\\1\\s*$','gm'))]; // Khai báo các mục dữ liệu để lưu danh sách 1 mục.
  if(rows.length!==1)throw Error('Missing/ambiguous '+key+' path'); // Chỉ xử lý nhánh này khi độ dài dữ liệu khác 1.
  const file=path.resolve(path.dirname(configPath),rows[0][2]); // Khai báo đường dẫn tệp để lưu kết quả path.resolve.
  const recorded=manifest.artifacts.find(a=>path.resolve(a.path).toLowerCase()===file.toLowerCase()); // Khai báo recorded để lưu kết quả manifest.artifacts.find.
  if(!recorded||hash(file)!==recorded.sha256)throw Error('Build artifact mismatch: '+key); // Chỉ xử lý nhánh này khi không có hoặc không đúng recorded hoặc kết quả tính SHA-256 để phát hiện thay đổi tệp khác hash SHA-256.
  files[key]={path:file,sha256:recorded.sha256}; // Cập nhật [key] bằng đối tượng dữ liệu.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 for(const name of ['sketch.ino','diagram.json']){ // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
  const file=path.join(root,'firmware',name),sha256=hash(file); // Khai báo đường dẫn tệp để lưu kết quả path.join; Khai báo hash SHA-256 để lưu kết quả tính SHA-256 để phát hiện thay đổi tệp.
  if(sha256!==manifest.source_sha256[name])throw Error('Source/diagram mismatch: '+name); // Chỉ xử lý nhánh này khi hash SHA-256 khác [name].
  files[name]={path:file,sha256}; // Cập nhật [name] bằng đối tượng dữ liệu.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 return {manifest:pointer.manifest,config:{path:configPath,sha256:hash(configPath)},files}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm verifyBuild.
// Phép đo Serial độc lập; chỉ chạy khi gọi file trực tiếp.
function probe(){ // Hàm probe: xử lý probe trong mô-đun hiện tại.
 const verified=verifyBuild(); // Khai báo cờ đã xác minh để lưu kết quả đối chiếu hash mã nguồn, ELF và BIN với bản kê build.
 const id=new Date().toISOString().replace(/[-:.]/g,''); // Khai báo mã nhận diện để lưu kết quả .replace.
 const evidence=path.join(root,'evidence/rfc2217',id);fs.mkdirSync(evidence,{recursive:true}); // Khai báo bằng chứng kiểm thử để lưu kết quả path.join.
 const raw=fs.openSync(path.join(evidence,'wire.bin'),'wx'),log=fs.openSync(path.join(evidence,'serial.log'),'wx'); // Khai báo raw để lưu kết quả fs.openSync; Khai báo log để lưu kết quả fs.openSync.
 const report={started:new Date().toISOString(),status:'WAITING',endpoint:'127.0.0.1:4000',verified_build:verified,bytes_received:0,payload_bytes_written:0,connection_attempts:0,frames:[],dashboard_bridge_started:false,boost_sent:false}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
 let socket,retry,done=false,pending='',boot=null,previous=null;const sockets=[]; // Khai báo kết nối socket cho bước xử lý sau; Khai báo retry cho bước xử lý sau; Khai báo done để lưu sai; Khai báo các yêu cầu đang chờ để lưu chuỗi ""; Khai báo phiên khởi động để lưu null; Khai báo previous để lưu null.
 const deadline=setTimeout(()=>finish(Error('Timed out waiting for Boot and five valid increasing DATA frames')),180000); // Khai báo hạn chờ để lưu kết quả setTimeout.
 function finish(error){ // Hàm finish: đóng tài nguyên và ghi kết quả kết thúc phiên.
  if(done)return;done=true;clearTimeout(deadline);clearTimeout(retry); // Chỉ xử lý nhánh này khi done.
  report.payload_bytes_written=sockets.reduce((sum,s)=>sum+s.bytesWritten,0); // Cập nhật payload_bytes_written bằng kết quả sockets.reduce.
  socket?.destroy(); // Kết thúc hoặc giải phóng kết nối socket theo vòng đời phiên.
  try{if(JSON.stringify(verifyBuild())!==JSON.stringify(verified))throw Error('Pinned build/config changed during capture');}catch(e){error=error||e;} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  if(report.payload_bytes_written!==0)error=error||Error('Receive-only contract violated'); // Chỉ xử lý nhánh này khi payload_bytes_written khác 0.
  report.finished=new Date().toISOString();report.status=error?'FAIL_RFC2217_READ_ONLY':'PASS_RFC2217_READ_ONLY_BOOT_SEQ'; // Cập nhật mốc kết thúc bằng kết quả .toISOString.
  report.boot_id=boot;if(error)report.error=error.message; // Cập nhật mã Boot bằng phiên khởi động.
  fs.closeSync(raw);fs.closeSync(log);fs.writeFileSync(path.join(evidence,'result.json'),JSON.stringify(report,null,2)+'\n'); // Gọi fs.closeSync để tiếp tục bước xử lý.
  fs.writeFileSync(path.join(root,'evidence/rfc2217/latest.json'),JSON.stringify({status:report.status,result:path.join(evidence,'result.json')},null,2)+'\n'); // Ghi dữ liệu vào tệp đã chọn.
  console.log(JSON.stringify({status:report.status,boot,frames:report.frames.length,bytes_received:report.bytes_received,payload_bytes_written:report.payload_bytes_written,evidence,error:error?.message})); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
  process.exitCode=error?1:0; // Cập nhật exitCode bằng giá trị tùy điều kiện.
 } // Kết thúc hàm finish.
 function lineReceived(line){ // Hàm lineReceived: xử lý lineReceived trong mô-đun hiện tại.
  fs.writeSync(log,line+'\n'); // Gọi fs.writeSync để tiếp tục bước xử lý.
  const b=line.match(/^\[BOOT\] id=([\w-]+)\s/); // Khai báo b để lưu kết quả line.match.
  if(b){if(boot&&boot!==b[1]){finish(Error('Boot changed during capture'));return;}boot=b[1];console.log('SERIAL_BOOT '+boot);} // Chỉ xử lý nhánh này khi b.
  const frame=parseData(line);if(!frame)return; // Khai báo frame để lưu kết quả đọc dòng Serial thành số đo, PWM, trạng thái và mã Boot.
  if(!boot){finish(Error('DATA arrived without a fresh Boot line; restart only the project simulation'));return;} // Chỉ xử lý nhánh này khi không có hoặc không đúng phiên khởi động.
  if(frame.boot!==boot||(previous&&(frame.seq<=previous.seq||frame.uptime_ms<=previous.uptime_ms))){finish(Error('Conflicting boot or non-increasing serial identity'));return;} // Chỉ xử lý nhánh này khi phiên khởi động khác phiên khởi động hoặc previous và số thứ tự mẫu không vượt quá số thứ tự mẫu hoặc thời gian ESP32 đã chạy không vượt quá thời gian ESP32 đã chạy.
  previous=frame;report.frames.push({received_at:new Date().toISOString(),...frame}); // Cập nhật previous bằng frame.
  console.log(`SERIAL_DATA boot=${frame.boot} seq=${frame.seq} uptime_ms=${frame.uptime_ms} sensor=${frame.sensor} ok=${frame.sensor_ok}`); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
  if(report.frames.filter(f=>f.sensor_ok).length>=5)finish(); // Chỉ xử lý nhánh này khi độ dài dữ liệu ít nhất bằng 5.
 } // Kết thúc hàm lineReceived.
 function connect(){ // Hàm connect: xử lý connect trong mô-đun hiện tại.
  if(done)return;report.connection_attempts++; // Chỉ xử lý nhánh này khi done.
  const decoder=new TelnetReceiver();pending=''; // Khai báo decoder để lưu kết quả TelnetReceiver.
  // Kết nối cổng Serial Wokwi theo chiều chỉ nhận, không gửi lệnh UART.
  socket=net.createConnection({host:'127.0.0.1',port:4000});sockets.push(socket); // Cập nhật kết nối socket bằng kết quả net.createConnection.
  socket.on('connect',()=>{report.connected_at=new Date().toISOString();console.log('RFC2217_CONNECTED receive-only');}); // Đăng ký xử lý sự kiện connect.
  socket.on('data',chunk=>{ // Đăng ký xử lý sự kiện data.
   if(done)return;report.bytes_received+=chunk.length;fs.writeSync(raw,chunk); // Chỉ xử lý nhánh này khi done.
   pending+=decoder.decode(chunk).toString('utf8'); // Cập nhật các yêu cầu đang chờ bằng kết quả .toString.
   if(pending.length>65536){finish(Error('Serial line exceeded bounded buffer'));return;} // Chỉ xử lý nhánh này khi độ dài dữ liệu lớn hơn 65536.
   while(!done&&pending.includes('\n')){const at=pending.indexOf('\n');const line=pending.slice(0,at).replace(/\r$/,'');pending=pending.slice(at+1);lineReceived(line);} // Tiếp tục vòng lặp khi không có hoặc không đúng done và danh sách có chuỗi "\n".
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  socket.on('error',e=>{if(!done&&e.code!=='ECONNREFUSED')finish(e);}); // Đăng ký xử lý sự kiện error.
  socket.on('close',()=>{if(done)return;if(report.connected_at)finish(Error('Serial connection closed during capture'));else retry=setTimeout(connect,250);}); // Đăng ký xử lý sự kiện close.
 } // Kết thúc hàm connect.
 process.on('SIGINT',()=>finish(Error('Probe interrupted')));process.on('SIGTERM',()=>finish(Error('Probe terminated'))); // Đăng ký xử lý sự kiện SIGINT.
 console.log('RFC2217_WAITING verified build; start the configured VS Code simulator within 180 seconds.');connect(); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
} // Kết thúc hàm probe.
if(require.main===module){try{probe();}catch(e){console.error(e.message);process.exitCode=1;}} // Chỉ xử lý nhánh này khi main bằng mô-đun.
module.exports={TelnetReceiver,parseData,verifyBuild}; // Cập nhật exports bằng đối tượng dữ liệu.
