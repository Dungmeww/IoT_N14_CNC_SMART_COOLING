const fs=require('node:fs'),path=require('node:path'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path.
const {spawn}=require('node:child_process'),{createHash}=require('node:crypto'); // Nạp node:child_process để sử dụng spawn; Nạp node:crypto để sử dụng createHash.
const {buildWokwiFlow}=require('./build-flow.cjs'),{buildFirmware}=require('./build-firmware.cjs'); // Nạp ./build-flow.cjs để sử dụng buildWokwiFlow; Nạp ./build-firmware.cjs để sử dụng buildFirmware.
const {acquire,assertPortFree,checkOtherSimulator}=require('./ownership.cjs'); // Nạp ./ownership.cjs để sử dụng acquire, assertPortFree, checkOtherSimulator.
const cfg=require('../config.json'),root=path.resolve(__dirname,'..'); // Nạp ../config.json để sử dụng cfg.
const vscode=process.argv.includes('--vscode'); // Khai báo vscode để lưu danh sách có chuỗi "--vscode".
let child,release,closing=false; // Khai báo tiến trình con cho bước xử lý sau; Khai báo hàm trả khóa sở hữu cho bước xử lý sau; Khai báo cờ đang dừng để lưu sai.
function stop(){closing=true;if(child)child.kill();else {release?.();if(process.connected)process.disconnect();}} // Hàm stop: dừng đúng các tiến trình thuộc phiên hiện tại.
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,stop); // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
process.on('message',m=>{if(m==='shutdown')stop();}); // Đăng ký xử lý sự kiện message.
(async()=>{try{ // Gọi callback để tiếp tục bước xử lý.
 const port=Number(process.env.WOKWI_RED_PORT||cfg.nodeRedPort); // Khai báo cổng mạng để lưu kết quả Number.
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid port'); // Chỉ xử lý nhánh này khi không có hoặc không đúng điều kiện kiểu số của cổng mạng hoặc cổng mạng nhỏ hơn 1 hoặc cổng mạng lớn hơn 65535.
 release=acquire('node-red');await assertPortFree(port);await checkOtherSimulator(); // Cập nhật hàm trả khóa sở hữu bằng kết quả giữ khóa sở hữu để ngăn mở phiên trùng.
 if(closing)return stop(); // Chỉ xử lý nhánh này khi cờ đang dừng.
 const pinned=vscode?require('./read-vscode-serial.cjs').verifyBuild():null; // Khai báo pinned để lưu giá trị tùy điều kiện.
 if(!vscode)buildFirmware();const flow=buildWokwiFlow(); // Chỉ xử lý nhánh này khi không có hoặc không đúng vscode.
 const runtime=path.join(root,'runtime');fs.mkdirSync(path.join(root,'logs'),{recursive:true}); // Khai báo runtime để lưu kết quả path.join.
 const flowFile=path.join(runtime,'flows.json'); // Khai báo tên tệp lưu flow để lưu kết quả path.join.
 if(vscode&&fs.existsSync(flowFile)){ // Chỉ xử lý nhánh này khi vscode và đường dẫn đã tồn tại.
  if(JSON.stringify(JSON.parse(fs.readFileSync(flowFile)))!==JSON.stringify(flow))throw Error('Existing runtime flow differs from source; refusing to overwrite it in VS Code mode'); // Chỉ xử lý nhánh này khi kết quả JSON.stringify khác kết quả JSON.stringify.
 }else fs.writeFileSync(flowFile,JSON.stringify(flow,null,2)); // Ghi dữ liệu vào tệp đã chọn.
 const names=['scripts/build-firmware.cjs','firmware/thermal-model.h','firmware/sketch.ino','firmware/diagram.json','node-red/engine.js','node-red/extension.js','node-red/dashboard.vue','runtime/flows.json']; // Khai báo names để lưu danh sách 8 mục.
 fs.writeFileSync(path.join(runtime,'build-manifest.json'),JSON.stringify({at:new Date().toISOString(),revision:'ds-loop-v1',runtime_mode:vscode?'VSCODE':'WEB',firmware_build_manifest:pinned?.manifest,files:Object.fromEntries(names.map(n=>[n,createHash('sha256').update(fs.readFileSync(path.join(root,n))).digest('hex')]))},null,2)); // Ghi dữ liệu vào tệp đã chọn.
 child=spawn(process.execPath,[path.resolve(root,'../node_modules/node-red/red.js'),'--userDir',runtime,'--settings',path.join(root,'node-red/settings.cjs'),'--port',String(port)],{cwd:root,stdio:'inherit',windowsHide:true}); // Cập nhật tiến trình con bằng kết quả spawn.
 child.on('error',e=>{console.error(e.message);process.exitCode=1;stop();}); // Đăng ký xử lý sự kiện error.
 child.on('exit',code=>{child=null;release?.();process.exitCode=process.exitCode||code||0;if(process.connected)process.disconnect();}); // Đăng ký xử lý sự kiện exit.
 console.log(`Dashboard: http://127.0.0.1:${port}/dashboard/cnc | revision ds-loop-v1`); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
 // Confirm the running instance actually loaded the newly generated flow.
 let attempts=0,checking=false;const timer=setInterval(async()=>{ // Khai báo attempts để lưu 0; Khai báo checking để lưu sai.
  if(closing||!child){clearInterval(timer);return;} // Chỉ xử lý nhánh này khi cờ đang dừng hoặc không có hoặc không đúng tiến trình con.
  if(checking)return; // Chỉ xử lý nhánh này khi checking.
  checking=true; // Cập nhật checking bằng đúng.
  try{const response=await fetch(`http://127.0.0.1:${port}/flows`,{signal:AbortSignal.timeout(1000)});const body=await response.json();const nodes=Array.isArray(body)?body:body.flows; // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
   const expected=flow.find(n=>n.type==='function'); // Khai báo kết quả mong đợi để lưu kết quả flow.find.
   if(nodes?.find(n=>n.id===expected.id)?.func===expected.func){clearInterval(timer);console.log('NODE_RED_READY: runtime flow matches source');if(process.connected)process.send('ready');return;} // Chỉ xử lý nhánh này khi func bằng func.
  }catch{} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  finally{checking=false;} // Cập nhật checking bằng sai.
  if(++attempts>=120){clearInterval(timer);console.error('Runtime flow verification timed out after 120 seconds; inspect Node-RED startup messages above');process.exitCode=1;stop();} // Chỉ xử lý nhánh này khi biểu thức đã tính ít nhất bằng 120.
 },1000); // Cung cấp 1000 cho cấu hình hoặc phép kiểm.
}catch(e){console.error(e.message);process.exitCode=1;stop();}})(); // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
