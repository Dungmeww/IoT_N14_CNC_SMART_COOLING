// Read-only frontend/runner acceptance. Never clicks a command control or publishes MQTT.
const fs=require('node:fs'),path=require('node:path'),{fork}=require('node:child_process'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:child_process để sử dụng fork.
const {chromium}=require('playwright'),{verifyBuild,TelnetReceiver,parseData}=require('./read-vscode-serial.cjs'); // Nạp playwright để sử dụng chromium; Nạp ./read-vscode-serial.cjs để sử dụng verifyBuild, TelnetReceiver, parseData.
const cfg=require('../config.json'),root=path.resolve(__dirname,'..'); // Nạp ../config.json để sử dụng cfg.
async function main(){ // Hàm main: điều phối quá trình khởi động, chạy và dừng hệ thống.
 const verified=verifyBuild(),id=new Date().toISOString().replace(/[-:.]/g,''),directory=path.join(root,'evidence/vscode-dashboard',id);fs.mkdirSync(directory,{recursive:true}); // Khai báo cờ đã xác minh để lưu kết quả đối chiếu hash mã nguồn, ELF và BIN với bản kê build; Khai báo mã nhận diện để lưu kết quả .replace; Khai báo thư mục để lưu kết quả path.join.
 const report={started:new Date().toISOString(),status:'RUNNING',verified_build:verified,snapshots:[],browser_errors:[],boost_sent:false}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
 let child,browser,page,waiting,ready,frontendView,problem=null,stopping=false,exited=false; // Khai báo tiến trình con cho bước xử lý sau; Khai báo browser cho bước xử lý sau; Khai báo page cho bước xử lý sau; Khai báo waiting cho bước xử lý sau; Khai báo tín hiệu đã sẵn sàng cho bước xử lý sau; Khai báo frontendView cho…
 const until=async(predicate,timeout,label)=>{const start=Date.now();while(!predicate()){if(problem)throw problem;if(Date.now()-start>timeout)throw Error('Timed out: '+label);await new Promise(r=>setTimeout(r,150));}if(problem)throw problem;}; // Khai báo until để lưu hàm xử lý.
 try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  child=fork(path.join(__dirname,'run.cjs'),['--vscode'],{cwd:path.resolve(root,'..'),stdio:['ignore','pipe','pipe','ipc'],windowsHide:true}); // Cập nhật tiến trình con bằng kết quả fork.
  child.stdout.on('data',b=>fs.appendFileSync(path.join(directory,'launcher.log'),b));child.stderr.on('data',b=>fs.appendFileSync(path.join(directory,'launcher.log'),b)); // Đăng ký xử lý sự kiện data.
  child.on('exit',code=>{exited=true;report.launcher_exit_code=code;if(!stopping)problem=Error('Launcher exited before acceptance: '+code);}); // Đăng ký xử lý sự kiện exit.
  child.on('message',m=>{if(m?.type==='vscode-waiting')waiting=m;if(m?.type==='vscode-ready')ready=m;}); // Đăng ký xử lý sự kiện message.
  await until(()=>waiting,120000,'checked Node-RED and VS Code runner');report.runner=waiting; // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true}); // Cập nhật browser bằng kết quả chromium.launch.
  page=await browser.newPage({viewport:{width:1400,height:1000}});page.on('pageerror',e=>report.browser_errors.push(e.message)); // Cập nhật page bằng kết quả browser.newPage.
  page.on('websocket',socket=>socket.on('framereceived',event=>{ // Đăng ký xử lý sự kiện websocket.
   if(typeof event.payload!=='string')return; // Chỉ xử lý nhánh này khi kiểu dữ liệu của nội dung bản tin khác chuỗi "string".
   try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    const start=event.payload.indexOf('[');if(start<0)return; // Khai báo start để lưu kết quả event.payload.indexOf.
    const visit=(v,depth=0)=>{ // Khai báo visit để lưu hàm xử lý.
     if(!v||typeof v!=='object'||depth>8)return; // Chỉ xử lý nhánh này khi không có hoặc không đúng v hoặc kiểu dữ liệu của v khác chuỗi "object" hoặc depth lớn hơn 8.
     if(v.device_id===cfg.deviceId&&typeof v.boot_id==='string'&&'bridge_status'in v){ // Chỉ xử lý nhánh này khi mã thiết bị bằng mã thiết bị và kiểu dữ liệu của mã Boot bằng chuỗi "string" và chuỗi "bridge_status" in v.
      frontendView={boot_id:v.boot_id,device_id:v.device_id,online:v.online,connection:v.connection,sensor_drive:v.sensor_drive,bridge_status:v.bridge_status,temperature:v.ds18b20_temperature,control_temperature:v.control_temperature,chip_model:v.chip_temperature,pwm_raw:v.pwm_raw,state:v.state,mode:v.mode,chart_last:v.chart?.at(-1)}; // Cập nhật frontendView bằng đối tượng dữ liệu.
      fs.appendFileSync(path.join(directory,'frontend-views.jsonl'),JSON.stringify({at:new Date().toISOString(),view:frontendView})+'\n');return; // Gọi fs.appendFileSync để tiếp tục bước xử lý.
     } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
     for(const item of Object.values(v))visit(item,depth+1); // Duyệt từng mục trong kết quả Object.values để xử lý độc lập.
    };visit(JSON.parse(event.payload.slice(start))); // Gọi visit để tiếp tục bước xử lý.
   }catch{} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  })); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  await page.goto(`http://127.0.0.1:${cfg.nodeRedPort}/dashboard/cnc`,{waitUntil:'domcontentloaded'}); // Chờ hoàn tất: Gọi page.goto để tiếp tục bước xử lý.
  console.log('DASHBOARD_WAITING: checked Node-RED is running; start Wokwi in VS Code and open ds1 popup.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
  await until(()=>ready,180000,'VS Code bridge ready');report.boot_id=ready.boot; // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  const sample=async()=>{ // Khai báo số đo cảm biến để lưu hàm xử lý.
   if(!frontendView)return null; // Chỉ xử lý nhánh này khi không có hoặc không đúng frontendView.
   const view={...frontendView}; // Khai báo dữ liệu Monitor để lưu đối tượng dữ liệu.
   view.temperature_text=await page.locator('[data-testid="temperature"]').textContent(); // Cập nhật temperature_text bằng kết quả .textContent.
   view.bridge_text=await page.locator('[data-testid="sensor-drive"]').textContent(); // Cập nhật bridge_text bằng kết quả .textContent.
   if(!view.temperature_text.includes(Number(view.temperature).toFixed(1))||!view.bridge_text.includes(view.bridge_status))return null; // Chỉ xử lý nhánh này khi không có hoặc không đúng danh sách có kết quả .toFixed hoặc không có hoặc không đúng danh sách có bridge_status.
   return view; // Trả về dữ liệu Monitor cho nơi gọi.
  }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  const deadline=Date.now()+60000; // Khai báo hạn chờ để lưu kết quả Date.now cộng 60000.
  while(report.snapshots.length<3){ // Tiếp tục vòng lặp khi độ dài dữ liệu nhỏ hơn 3.
   if(Date.now()>deadline)throw Error('Dashboard/bridge did not produce three fresh matching snapshots'); // Chỉ xử lý nhánh này khi kết quả Date.now lớn hơn hạn chờ.
   const view=await sample(),heartbeat=JSON.parse(fs.readFileSync(path.join(root,'runtime/bridge-state.json'))); // Khai báo dữ liệu Monitor để lưu kết quả sample; Khai báo heartbeat để lưu kết quả JSON.parse.
   const good=['model sensor control','waiting DS18B20 readback']; // Khai báo good để lưu danh sách 2 mục.
   if(view?.online&&view.connection==='ONLINE'&&view.boot_id===ready.boot&&heartbeat.boot===ready.boot&&Date.now()-heartbeat.at<1500&&good.includes(view.bridge_status)&&good.includes(heartbeat.reason)&&view.sensor_drive==='MODEL'&&view.mode==='AUTO'&&view.chart_last?.seq>(report.snapshots.at(-1)?.view.chart_last.seq||0)+1){ // Kiểm nhóm điều kiện về trạng thái online, trạng thái kết nối, mã Boot, phiên khởi động, thời điểm hiện tại; chỉ chạy nhánh khi biểu thức đúng.
    const mqtt=fs.readFileSync(path.join(ready.directory,'mqtt.jsonl'),'utf8').trim().split('\n').map(x=>JSON.parse(x)).find(x=>!x.retain&&x.topic===cfg.topicRoot+'/telemetry'&&x.payload.boot_id===ready.boot&&x.payload.seq===view.chart_last.seq)?.payload; // Khai báo mqtt để lưu nội dung bản tin.
    const serial=new TelnetReceiver().decode(fs.readFileSync(path.join(ready.directory,'wire.bin'))).toString('utf8').split(/\r?\n/).map(parseData).find(f=>f?.boot===ready.boot&&f.seq===view.chart_last.seq); // Khai báo serial để lưu kết quả .find.
    if(mqtt&&serial){ // Chỉ xử lý nhánh này khi mqtt và serial.
     if(view.temperature!==mqtt.ds18b20_temperature||view.control_temperature!==view.temperature||serial.sensor!==view.temperature||view.chip_model!==mqtt.chip_temperature||view.pwm_raw!==mqtt.pwm_raw)throw Error('Dashboard/Serial/MQTT values differ'); // Chỉ xử lý nhánh này khi nhiệt độ khác số đo DS18B20 hoặc control_temperature khác nhiệt độ hoặc sensor khác nhiệt độ hoặc chip_model khác nhiệt mô hình hoặc PWM thô 0–255 khác PWM thô 0–255.
     report.snapshots.push({at:new Date().toISOString(),view,heartbeat,mqtt,serial});console.log(JSON.stringify({dashboard_boot:view.boot_id,serial_boot:serial.boot,bridge_boot:heartbeat.boot,seq:view.chart_last.seq,sensor:view.temperature,chip_model:view.chip_model,bridge_status:view.bridge_status})); // Lưu mục mới vào snapshots.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
   } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
   await new Promise(r=>setTimeout(r,600)); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  await page.screenshot({path:path.join(directory,'dashboard.png'),fullPage:true}); // Chờ hoàn tất: Gọi page.screenshot để tiếp tục bước xử lý.
  const response=await fetch(`http://127.0.0.1:${cfg.nodeRedPort}/flows`),body=await response.json(),nodes=Array.isArray(body)?body:body.flows; // Khai báo phản hồi để lưu kết quả fetch; Khai báo body để lưu kết quả response.json; Khai báo nodes để lưu giá trị tùy điều kiện.
  const deployed=nodes.find(n=>n.type==='function'),expected=JSON.parse(fs.readFileSync(path.join(root,'runtime/flows.json'))).find(n=>n.type==='function'); // Khai báo deployed để lưu kết quả nodes.find; Khai báo kết quả mong đợi để lưu kết quả .find.
  if(deployed?.func!==expected.func)throw Error('Running Node-RED flow differs from runtime');report.runtime_flow_matches=true; // Chỉ xử lý nhánh này khi func khác func.
  if(JSON.stringify(verifyBuild())!==JSON.stringify(verified))throw Error('Pinned source/build changed'); // Chỉ xử lý nhánh này khi kết quả JSON.stringify khác kết quả JSON.stringify.
  report.status='PASS_NODE_RED_DASHBOARD_VSCODE_SAME_BOOT'; // Cập nhật kết quả trạng thái bằng chuỗi "PASS_NODE_RED_DASHBOARD_VSCODE_SAME".
 }catch(e){report.status='FAIL_NODE_RED_DASHBOARD_VSCODE_SAME_BOOT';report.error=e.message; // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
 }finally{ // Hoàn tất các tham số của bước xử lý hiện tại.
  stopping=true;if(child?.connected)child.send('shutdown'); // Cập nhật stopping bằng đúng.
  const start=Date.now();while(child&&!exited&&Date.now()-start<20000)await new Promise(r=>setTimeout(r,100)); // Khai báo start để lưu kết quả Date.now.
  report.launcher_stopped=exited; // Cập nhật launcher_stopped bằng exited.
  if(!exited){report.status='FAIL_NODE_RED_DASHBOARD_VSCODE_SAME_BOOT';report.error='Launcher did not exit after owned children shutdown';child.disconnect();} // Chỉ xử lý nhánh này khi không có hoặc không đúng exited.
  if(browser)await browser.close(); // Chỉ xử lý nhánh này khi browser.
  report.finished=new Date().toISOString();report.simulation_stopped_at_end=false; // Cập nhật mốc kết thúc bằng kết quả .toISOString.
  fs.writeFileSync(path.join(directory,'result.json'),JSON.stringify(report,null,2)+'\n');fs.writeFileSync(path.join(root,'evidence/vscode-dashboard/latest.json'),JSON.stringify({status:report.status,result:path.join(directory,'result.json')},null,2)+'\n'); // Ghi dữ liệu vào tệp đã chọn.
  console.log(JSON.stringify({status:report.status,boot:report.boot_id,snapshots:report.snapshots.length,directory,launcher_stopped:report.launcher_stopped,error:report.error}));process.exitCode=report.status.startsWith('PASS')?0:1; // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc hàm main.
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;}); // Chỉ xử lý nhánh này khi main bằng mô-đun.
