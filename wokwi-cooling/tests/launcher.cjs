// Actual startup scripts, Wokwi firmware and public MQTT. No synthetic device frames.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),assert=require('node:assert/strict'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:net để sử dụng net; Nạp node:assert/strict để sử dụng assert.
const {spawn,spawnSync}=require('node:child_process'),mqtt=require('mqtt'),{chromium}=require('playwright'); // Nạp node:child_process để sử dụng spawn, spawnSync; Nạp mqtt để sử dụng mqtt; Nạp playwright để sử dụng chromium.
const cfg=require('../config.json'),root=path.resolve(__dirname,'..'),workspace=path.dirname(root); // Nạp ../config.json để sử dụng cfg.
const dir=path.join(root,'evidence','launcher-'+Date.now());fs.mkdirSync(dir,{recursive:true}); // Khai báo thư mục để lưu kết quả path.join.
const report={source:'ACTUAL start.cjs + open.cjs + ESP32 Wokwi + HiveMQ + Node-RED + Chrome; no synthetic telemetry',started:new Date().toISOString(),directory:dir,checks:[],messages:[]}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
const wait=ms=>new Promise(r=>setTimeout(r,ms)); // Khai báo wait để lưu hàm xử lý.
async function until(fn,label,timeout=30000){const deadline=Date.now()+timeout;let next=Date.now()+15000;while(Date.now()<deadline){if(await fn())return;if(Date.now()>next){console.log('Waiting: '+label);next=Date.now()+15000;}await wait(150);}throw Error('Timeout: '+label);} // Hàm until: chờ điều kiện đạt trong giới hạn thời gian.
async function freePort(){const server=net.createServer();await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const port=server.address().port;await new Promise(r=>server.close(r));return port;} // Hàm freePort: xử lý freePort trong mô-đun hiện tại.
let client,red,launcher,browser,collider,redLog='',launcherLog=''; // Khai báo MQTT client cho bước xử lý sau; Khai báo red cho bước xử lý sau; Khai báo launcher cho bước xử lý sau; Khai báo browser cho bước xử lý sau; Khai báo collider cho bước xử lý sau; Khai báo redLog để lưu chuỗi ""; Khai báo…
const sample=()=>report.messages.filter(m=>m.topic===cfg.topicRoot+'/telemetry'&&!m.retain&&m.payload.source==='WOKWI').at(-1)?.payload; // Khai báo số đo cảm biến để lưu hàm xử lý.
async function start(script,port,onData){const child=spawn(process.execPath,[path.join(root,'scripts',script)],{cwd:workspace,windowsHide:true,env:{...process.env,WOKWI_RED_PORT:String(port),WOKWI_HEADLESS:'1'},stdio:['ignore','pipe','pipe','ipc']});child.stdout.on('data',b=>onData(b.toString()));child.stderr.on('data',b=>onData(b.toString()));child.on('error',e=>onData(e.stack));return child;} // Hàm start: xử lý start trong mô-đun hiện tại.
async function stop(child){if(!child||child.exitCode!==null||child.signalCode!==null)return;if(child.connected)child.send('shutdown');try{await until(()=>child.exitCode!==null||child.signalCode!==null,'owned child shutdown',20000);}catch(e){spawnSync('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true});throw e;}} // Hàm stop: dừng đúng các tiến trình thuộc phiên hiện tại.
async function launch(port){const at=redLog.length;red=await start('start.cjs',port,b=>redLog+=b);await until(()=>redLog.slice(at).includes('Started flows'),'actual Node-RED startup',60000);const offset=launcherLog.length;launcher=await start('open.cjs',port,b=>launcherLog+=b);await until(()=>launcherLog.slice(offset).includes('WOKWI_READY:')&&sample(),'actual interactive launcher (headless in test)',300000);} // Hàm launch: xử lý launch trong mô-đun hiện tại.
async function command(page,button,suffix){const offset=report.messages.length;await page.getByTestId(button).click();await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/cmd/'+suffix),'dashboard '+button);const request=report.messages.slice(offset).find(m=>m.topic===cfg.topicRoot+'/cmd/'+suffix);assert.equal(request.retain,false);await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/ack'&&m.payload.id===request.payload.id&&m.payload.accepted),'device ACK '+button);return request;} // Hàm command: xử lý command trong mô-đun hiện tại.
(async()=>{try{ // Gọi .catch để tiếp tục bước xử lý.
 client=mqtt.connect(`mqtt://${cfg.broker}:${cfg.brokerPort}`,{clientId:'n14-launcher-test-'+Date.now(),reconnectPeriod:1000,connectTimeout:12000}); // Cập nhật MQTT client bằng kết quả mqtt.connect.
 client.on('error',e=>{report.mqttError={code:e.code,message:e.message};}); // Đăng ký xử lý sự kiện error.
 client.on('message',(topic,b,packet)=>{try{report.messages.push({at:Date.now(),topic,retain:packet.retain,payload:JSON.parse(b)});}catch{}}); // Đăng ký xử lý sự kiện message.
 await new Promise((r,j)=>{client.once('connect',r);client.once('error',j)});await client.subscribeAsync(cfg.topicRoot+'/#',{qos:1}); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
 const port=await freePort();await launch(port); // Khai báo cổng mạng để lưu kết quả freePort.
 const boot=sample().boot_id;assert.equal(sample().temperature,25);assert.equal(sample().mode,'AUTO'); // Khai báo phiên khởi động để lưu mã Boot.
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true}); // Cập nhật browser bằng kết quả chromium.launch.
 const page=await browser.newPage();await page.goto(`http://127.0.0.1:${port}/dashboard/cnc`); // Khai báo page để lưu kết quả browser.newPage.
 await until(async()=>!await page.getByTestId('boost').isDisabled(),'actual dashboard fresh'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 const before=sample().chip_temperature;await command(page,'boost','boost'); // Khai báo dữ liệu trước thao tác để lưu nhiệt mô hình.
 await until(()=>sample().mode==='BOOST'&&sample().pwm_raw===255,'actual launcher BOOST');const first=sample().seq; // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await until(()=>sample().seq>=first+3,'BOOST sensor independence'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 assert.equal(sample().ds18b20_temperature,25);assert.ok(sample().chip_temperature<before); // Xác nhận số đo DS18B20 bằng 25.
 await command(page,'auto','mode');await until(()=>sample().mode==='AUTO','AUTO'); // Chờ hoàn tất: Gọi command để tiếp tục bước xử lý.
 report.checks.push('PASS actual npm launch targets load current files; BOOST cools the model while DS18B20 stays 25C without automatic slider edits'); // Lưu mục mới vào checks.
 const previous=sample(),offset=report.messages.length; // Khai báo previous để lưu kết quả sample; Khai báo vị trí đã xử lý để lưu độ dài dữ liệu.
 // A second connection using OUR currently running device client ID asks the broker
 // to close that device transport. It sends no telemetry or command packets.
 collider=mqtt.connect(`mqtt://${cfg.broker}:${cfg.brokerPort}`,{clientId:cfg.deviceId+'-'+boot,clean:true,reconnectPeriod:0,connectTimeout:10000}); // Cập nhật collider bằng kết quả mqtt.connect.
 collider.on('error',e=>{report.disconnectProbeError=e.message;}); // Đăng ký xử lý sự kiện error.
 await new Promise((r,j)=>{collider.once('connect',r);collider.once('error',j)}); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
 await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/status'&&m.payload.online===false),'actual ESP32 transport lost / last will'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await until(async()=>await page.getByTestId('boost').isDisabled(),'dashboard disabled during transport loss',15000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await collider.endAsync(true);collider=null; // Chờ hoàn tất: Gọi collider.endAsync để tiếp tục bước xử lý.
 await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/status'&&m.payload.online===true)&&sample().seq>previous.seq,'actual ESP32 MQTT reconnect',60000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 assert.equal(sample().boot_id,boot);assert.equal(sample().sensor_ok,true); // Xác nhận mã Boot bằng phiên khởi động.
 await until(async()=>!await page.getByTestId('boost').isDisabled(),'dashboard restored on fresh telemetry',30000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await command(page,'boost','boost');await until(()=>sample().mode==='BOOST','BOOST after reconnect'); // Chờ hoàn tất: Gọi command để tiếp tục bước xử lý.
 await command(page,'auto','mode');await until(()=>sample().mode==='AUTO','AUTO after reconnect'); // Chờ hoàn tất: Gọi command để tiếp tục bước xử lý.
 report.checks.push('PASS actual ESP32 MQTT transport disconnect/LWT and reconnect without reboot; dashboard locks and recovers; BOOST/AUTO/ACK work again'); // Lưu mục mới vào checks.
 await stop(launcher);launcher=null;await stop(red);red=null; // Chờ hoàn tất: Dừng đúng các tiến trình thuộc phiên hiện tại.
 const firstBoot=sample().boot_id; // Khai báo firstBoot để lưu mã Boot.
 await wait(5500);await launch(port); // Chờ hoàn tất: Gọi wait để tiếp tục bước xử lý.
 await until(()=>sample().boot_id!==firstBoot&&sample().sensor_ok===true&&sample().temperature===25,'whole-system fresh boot',120000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await until(async()=>!await page.getByTestId('boost').isDisabled(),'dashboard reconnect after whole-system restart',45000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 assert.equal(sample().state,'AUTO');assert.equal(sample().mode,'AUTO');assert.equal(sample().pwm_raw,77); // Xác nhận trạng thái bằng chuỗi "AUTO".
 report.checks.push('PASS both actual launch scripts stop and restart on the same port; fresh ESP32 boot restores AUTO/SENSOR/PWM77 without replaying BOOST'); // Lưu mục mới vào checks.
 report.result='PASS'; // Cập nhật kết quả xử lý bằng chuỗi "PASS".
}catch(e){report.result='INCOMPLETE';report.error=e.stack;process.exitCode=1;console.error(e.stack);} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
finally{ // Tiếp tục: Gọi callback để tiếp tục bước xử lý.
 if(collider)await collider.endAsync(true); // Chỉ xử lý nhánh này khi collider.
 if(browser)await browser.close(); // Chỉ xử lý nhánh này khi browser.
 for(const child of [launcher,red])try{await stop(child);}catch(e){report.cleanupError=e.message;report.result='INCOMPLETE';process.exitCode=1;} // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
 if(client)await client.endAsync(true); // Chỉ xử lý nhánh này khi MQTT client.
 report.ended=new Date().toISOString();fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2)); // Cập nhật ended bằng kết quả .toISOString.
 fs.writeFileSync(path.join(dir,'node-red.log'),redLog);fs.writeFileSync(path.join(dir,'launcher.log'),launcherLog); // Ghi dữ liệu vào tệp đã chọn.
 fs.writeFileSync(path.join(root,'evidence/latest-launcher.json'),JSON.stringify(report,null,2)); // Ghi dữ liệu vào tệp đã chọn.
 console.log(JSON.stringify({...report,messages:report.messages.length},null,2)); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
}})().catch(e=>{console.error(e);process.exitCode=1;}); // Sử dụng catch cho biểu thức đang xử lý.
