// Focused live diagnostic: actual Wokwi simulation + public HiveMQ, no synthetic device frames.
// All diagram/source changes are unsaved editor edits in the existing FINAL project.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:assert/strict để sử dụng assert.
const mqtt=require('mqtt'),{chromium}=require('playwright'); // Nạp mqtt để sử dụng mqtt; Nạp playwright để sử dụng chromium.
const cfg=require('../config.json'),root=path.resolve(__dirname,'..'); // Nạp ../config.json để sử dụng cfg.
const {loadWorkspaceFiles,readCloudFiles,serialPanel}=require('../scripts/session-files.cjs'); // Nạp ../scripts/session-files.cjs để sử dụng loadWorkspaceFiles, readCloudFiles, serialPanel.
const dir=path.join(root,'evidence','sensorfault-reboot-'+Date.now());fs.mkdirSync(dir,{recursive:true}); // Khai báo thư mục để lưu kết quả path.join.
const report={started:new Date().toISOString(),projectUrl:cfg.finalProjectUrl,source:'Actual Wokwi simulation + public HiveMQ; no synthetic telemetry; unsaved editor changes only',checks:[],messages:[],networkSerial:[],directory:dir}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
const pause=ms=>new Promise(r=>setTimeout(r,ms)); // Khai báo pause để lưu hàm xử lý.
async function waitFor(fn,label,timeout=120000){const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return true;await pause(100);}report.timeouts??=[];report.timeouts.push(label);return false;} // Hàm waitFor: xử lý waitFor trong mô-đun hiện tại.
let browser,page,client,simulationStarted=false,serialSeen=new Set(),serialSnapshots=[]; // Khai báo browser cho bước xử lý sau; Khai báo page cho bước xử lý sau; Khai báo MQTT client cho bước xử lý sau; Khai báo simulationStarted để lưu sai; Khai báo serialSeen để lưu kết quả Set; Khai báo serialSnapshots để lưu danh…
const serial=async()=>serialPanel(page).innerText().catch(()=> ''); // Khai báo serial để lưu hàm xử lý.
async function captureSerial(phase){ // Hàm captureSerial: xử lý captureSerial trong mô-đun hiện tại.
 const text=await serial(); // Khai báo nội dung văn bản để lưu kết quả serial.
 const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean); // Khai báo lines để lưu kết quả .filter.
 for(const line of lines){ // Duyệt từng mục trong lines để xử lý độc lập.
  if(/^\[(WIFI|MQTT|TELEMETRY|BOOT)\]/.test(line)&&!serialSeen.has(phase+'|'+line)){ // Chỉ xử lý nhánh này khi kết quả /^\[(WIFI|MQTT|TELEMETRY|BOOT)\]/.test và không có hoặc không đúng tập đã có mục tương ứng.
   serialSeen.add(phase+'|'+line);report.networkSerial.push({phase,at:new Date().toISOString(),line}); // Lưu mục mới vào serialSeen.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 serialSnapshots.push({phase,at:new Date().toISOString(),text:text.slice(-5000)}); // Lưu mục mới vào serialSnapshots.
} // Kết thúc hàm captureSerial.
const latest=()=>report.messages.filter(m=>m.topic===cfg.topicRoot+'/telemetry'&&!m.retain&&m.payload.source==='WOKWI').at(-1)?.payload; // Khai báo mẫu mới nhất để lưu hàm xử lý.
async function start(){await page.getByRole('button',{name:'Start the simulation',exact:true}).click();simulationStarted=true;} // Hàm start: xử lý start trong mô-đun hiện tại.
async function stop(){if(!simulationStarted)return;await page.getByRole('button',{name:'Stop the simulation',exact:true}).click({timeout:10000});await page.getByRole('button',{name:'Start the simulation',exact:true}).waitFor({timeout:20000});simulationStarted=false;} // Hàm stop: dừng đúng các tiến trình thuộc phiên hiện tại.
async function observe(phase,condition,timeout){const end=Date.now()+timeout;let next=Date.now();while(Date.now()<end){await captureSerial(phase);if(condition())return true;if(Date.now()>=next){console.log(`Waiting ${phase}: ${report.messages.length} MQTT messages, boot=${latest()?.boot_id||'none'}, serial network lines=${report.networkSerial.filter(x=>x.phase===phase).length}`);next=Date.now()+15000;}await pause(500);}return false;} // Hàm observe: xử lý observe trong mô-đun hiện tại.
(async()=>{try{ // Gọi callback để tiếp tục bước xử lý.
 client=mqtt.connect(`mqtt://${cfg.broker}:${cfg.brokerPort}`,{clientId:'n14-sensorfault-diag-'+Date.now(),reconnectPeriod:1000,connectTimeout:12000}); // Cập nhật MQTT client bằng kết quả mqtt.connect.
 client.on('error',e=>{report.mqttClientError={code:e.code,message:e.message};}); // Đăng ký xử lý sự kiện error.
 client.on('message',(topic,b,packet)=>{try{report.messages.push({at:Date.now(),topic,retain:packet.retain,payload:JSON.parse(b)});}catch(e){report.invalidMessages=(report.invalidMessages||0)+1;}}); // Đăng ký xử lý sự kiện message.
 await new Promise((resolve,reject)=>{client.once('connect',resolve);client.once('error',reject);}); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
 await client.subscribeAsync(cfg.topicRoot+'/#',{qos:1});report.checks.push('PASS HiveMQ test subscriber connected before Wokwi start'); // Chờ hoàn tất: Gọi client.subscribeAsync để tiếp tục bước xử lý.
 await pause(4000); // Chờ hoàn tất: Gọi pause để tiếp tục bước xử lý.
 const otherTelemetry=report.messages.find(m=>m.topic===cfg.topicRoot+'/telemetry'&&!m.retain&&m.payload.source==='WOKWI'); // Khai báo otherTelemetry để lưu kết quả report.messages.find.
 if(otherTelemetry)throw Error('Refusing to start a second simulator: a Wokwi publisher is already active on the FINAL MQTT topic'); // Chỉ xử lý nhánh này khi otherTelemetry.
 report.checks.push('PASS no other Wokwi publisher active on the FINAL MQTT topic before starting'); // Lưu mục mới vào checks.

 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:process.env.WOKWI_HEADLESS==='1'}); // Cập nhật browser bằng kết quả chromium.launch.
 page=await browser.newPage({viewport:{width:1500,height:1100}});page.setDefaultTimeout(30000); // Cập nhật page bằng kết quả browser.newPage.
 await page.goto(cfg.finalProjectUrl,{waitUntil:'domcontentloaded',timeout:60000}); // Chờ hoàn tất: Gọi page.goto để tiếp tục bước xử lý.
 await page.waitForFunction(()=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith('sketch.ino')),null,{timeout:60000}); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
 const cloud=await readCloudFiles(page),known=JSON.parse(fs.readFileSync(path.join(root,'cloud-final.json'),'utf8')); // Khai báo cloud để lưu kết quả readCloudFiles; Khai báo known để lưu kết quả JSON.parse.
 assert.equal(page.url().split('?')[0],known.projectUrl);assert.deepEqual(cloud.map(({name,sha256})=>({name,sha256})),known.sourceFiles.map(({name,sha256})=>({name,sha256})),'Refuse local edits if saved Cloud baseline changed'); // Xác nhận 0 bằng projectUrl.
 report.cloudFilesBefore=cloud;report.checks.push('PASS exact FINAL project URL and saved Cloud baseline hashes checked before unsaved test edits'); // Cập nhật cloudFilesBefore bằng cloud.
 const stopButton=page.getByRole('button',{name:'Stop the simulation',exact:true});if(await stopButton.count())await stopButton.click(); // Khai báo stopButton để lưu kết quả page.getByRole.
 await loadWorkspaceFiles(page);await start(); // Chờ hoàn tất: Gọi loadWorkspaceFiles để tiếp tục bước xử lý.
 const healthy=await observe('healthy-start',()=>Boolean(latest()?.sensor_ok&&latest()?.temperature===25),180000); // Khai báo healthy để lưu kết quả observe.
 assert.ok(healthy,'No MQTT telemetry from healthy Wokwi boot'); // Yêu cầu healthy.
 report.healthyBoot=latest().boot_id;report.checks.push('PASS healthy ESP32 boot publishes actual SENSOR telemetry to HiveMQ'); // Cập nhật healthyBoot bằng mã Boot.

 await stop(); // Chờ hoàn tất: Dừng đúng các tiến trình thuộc phiên hiện tại.
 const faultDiagram=JSON.parse(fs.readFileSync(path.join(root,'firmware/diagram.json'),'utf8')); // Khai báo faultDiagram để lưu kết quả JSON.parse.
 const wires=faultDiagram.connections.filter(c=>c.some(p=>typeof p==='string'&&(p.startsWith('ds1:')||p.startsWith('pullup:')))); // Khai báo wires để lưu kết quả faultDiagram.connections.filter.
 assert.equal(wires.length,5,'Expected all five sensor/pull-up links for fault injection'); // Xác nhận độ dài dữ liệu bằng 5.
 faultDiagram.connections=faultDiagram.connections.filter(c=>!c.some(p=>typeof p==='string'&&(p.startsWith('ds1:')||p.startsWith('pullup:')))); // Cập nhật connections bằng kết quả faultDiagram.connections.filter.
 report.sensorFaultInjection={method:'remove the five DS18B20/pull-up wires in the unsaved diagram, stop/start the actual Wokwi simulation',connectionsRemoved:wires.length}; // Cập nhật sensorFaultInjection bằng đối tượng dữ liệu.
 await loadWorkspaceFiles(page,{overrides:{'diagram.json':JSON.stringify(faultDiagram,null,2)+'\n'}});await start(); // Chờ hoàn tất: Gọi loadWorkspaceFiles để tiếp tục bước xử lý.
 const fault=await observe('sensor-fault-boot',()=>{const p=latest();return Boolean(p&&p.boot_id!==report.healthyBoot&&p.sensor_ok===false&&p.ds18b20_ok===false&&p.state==='SENSOR_FAULT'&&p.pwm_raw===255);},120000); // Khai báo fault để lưu kết quả observe.
 if(fault){report.sensorFaultBoot=latest().boot_id;report.sensorFaultTelemetry={...latest()};report.checks.push('PASS reboot with disconnected DS18B20 publishes SENSOR_FAULT/PWM255 telemetry to HiveMQ');} // Chỉ xử lý nhánh này khi fault.
 else report.diagnosis='Wokwi serial and broker events captured through 120s timeout after sensor-fault boot'; // Cập nhật diagnosis bằng chuỗi "Wokwi serial and broker events capt".
 report.sensorFaultSerialTail=(await serial()).slice(-12000); // Cập nhật sensorFaultSerialTail bằng kết quả .slice.
 report.sensorFaultSerialEvidence={ // Cập nhật sensorFaultSerialEvidence bằng đối tượng dữ liệu.
  state:(report.sensorFaultSerialTail.match(/state=SENSOR_FAULT/g)||[]).length>0, // Đặt trường trạng thái của đối tượng dữ liệu hoặc cấu hình.
  faultTone650:report.sensorFaultSerialTail.includes('pattern=SENSOR_FAULT tone=650Hz'), // Đặt trường faultTone650 của đối tượng dữ liệu hoặc cấu hình.
  faultTone1300:report.sensorFaultSerialTail.includes('pattern=SENSOR_FAULT tone=1300Hz'), // Đặt trường faultTone1300 của đối tượng dữ liệu hoặc cấu hình.
  wifiConnected:report.networkSerial.some(x=>x.phase==='sensor-fault-boot'&&x.line.startsWith('[WIFI] Connected')), // Đặt trường wifiConnected của đối tượng dữ liệu hoặc cấu hình.
  mqttConnected:report.networkSerial.some(x=>x.phase==='sensor-fault-boot'&&x.line.startsWith('[MQTT] Connected')), // Đặt trường mqttConnected của đối tượng dữ liệu hoặc cấu hình.
  telemetrySent:report.networkSerial.some(x=>x.phase==='sensor-fault-boot'&&x.line.startsWith('[TELEMETRY] Sent')) // Đặt trường telemetrySent của đối tượng dữ liệu hoặc cấu hình.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 report.sensorFaultSerialEvidence.reconnectAttempts=report.networkSerial.filter(x=>x.phase==='sensor-fault-boot'&&x.line.includes('[WIFI] Reconnect attempt=')).length; // Cập nhật reconnectAttempts bằng độ dài dữ liệu.
 if(report.sensorFaultSerialEvidence.state&&report.sensorFaultSerialEvidence.faultTone650&&report.sensorFaultSerialEvidence.faultTone1300) // Chỉ xử lý nhánh này khi trạng thái và faultTone650 và faultTone1300.
  report.checks.push('PASS SENSOR_FAULT state and distinct 650/1300Hz tones confirmed in Wokwi serial'); // Lưu mục mới vào checks.
 if(!fault){ // Chỉ xử lý nhánh này khi không có hoặc không đúng fault.
  const e=report.sensorFaultSerialEvidence; // Khai báo e để lưu sensorFaultSerialEvidence.
  report.diagnosis=!e.wifiConnected // Cập nhật diagnosis bằng giá trị tùy điều kiện.
   ? `No MQTT telemetry because the ESP32 did not associate with Wokwi Wi-Fi during the 120s fault boot (${e.reconnectAttempts} reconnect attempt(s)); no MQTT connect/publish or Node-RED request occurred.` // Sử dụng reconnectAttempts cho biểu thức đang xử lý.
   : !e.mqttConnected // Chọn giá trị theo điều kiện không có hoặc không đúng mqttConnected.
    ? 'Wi-Fi associated, but the ESP32 did not establish MQTT during the 120s fault boot.' // Cung cấp chuỗi "Wi-Fi associated, but the ESP32 did" cho cấu hình hoặc phép kiểm.
    : !e.telemetrySent // Chọn giá trị theo điều kiện không có hoặc không đúng telemetrySent.
     ? 'Wi-Fi and MQTT connected, but the firmware did not report telemetry publishes during the 120s fault boot.' // Cung cấp chuỗi "Wi-Fi and MQTT connected, but the f" cho cấu hình hoặc phép kiểm.
     : 'Firmware reported telemetry publishes, but the test subscriber did not receive them during the 120s fault boot.'; // Cung cấp chuỗi "Firmware reported telemetry publish" cho cấu hình hoặc phép kiểm.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 await page.screenshot({path:path.join(dir,'sensor-fault-snapshot.png'),fullPage:true}).catch(()=>{}); // Chờ hoàn tất: Gọi .catch để tiếp tục bước xử lý.

 await stop();await loadWorkspaceFiles(page);await start(); // Chờ hoàn tất: Dừng đúng các tiến trình thuộc phiên hiện tại.
 const restored=await observe('restored-sensor-boot',()=>{const p=latest();return Boolean(p&&p.boot_id!==report.healthyBoot&&p.sensor_ok===true&&p.temperature===25&&p.state==='AUTO'&&p.pwm_raw===77);},180000); // Khai báo restored để lưu kết quả observe.
 if(restored){report.restoredBoot=latest().boot_id;report.restoredTelemetry={...latest()};report.checks.push('PASS restored wiring and reboot publishes healthy SENSOR/AUTO/PWM77 telemetry to HiveMQ');} // Chỉ xử lý nhánh này khi restored.
 else report.diagnosis+='; after restoring the sensor, healthy telemetry also did not return within 180s'; // Cập nhật diagnosis bằng chuỗi "; after restoring the sensor, healt".
 report.restoredSerialTail=(await serial()).slice(-12000); // Cập nhật restoredSerialTail bằng kết quả .slice.
 // Read saved Cloud source in a fresh page; the current editor models intentionally hold unsaved test files.
 await stop(); // Chờ hoàn tất: Dừng đúng các tiến trình thuộc phiên hiện tại.
 await page.close();page=await browser.newPage({viewport:{width:1500,height:1100}});page.setDefaultTimeout(30000); // Chờ hoàn tất: Kết thúc hoặc giải phóng page theo vòng đời phiên.
 await page.goto(cfg.finalProjectUrl,{waitUntil:'domcontentloaded',timeout:60000}); // Chờ hoàn tất: Gọi page.goto để tiếp tục bước xử lý.
 await page.waitForFunction(()=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith('sketch.ino')),null,{timeout:60000}); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
 report.cloudFilesAfter=await readCloudFiles(page);assert.deepEqual(report.cloudFilesAfter,report.cloudFilesBefore,'Fresh Cloud page must retain the saved baseline source'); // Cập nhật cloudFilesAfter bằng kết quả readCloudFiles.
 report.checks.push('PASS saved Cloud files unchanged by diagnostic'); // Lưu mục mới vào checks.
 report.result=fault&&restored?'PASS':'INCOMPLETE'; // Cập nhật kết quả xử lý bằng giá trị tùy điều kiện.
}catch(e){report.result='INCOMPLETE';report.error=e.stack;process.exitCode=1;console.error(e.stack);if(page){report.body=(await page.locator('body').innerText().catch(()=>'' )).slice(-12000);}} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
finally{ // Tiếp tục: Gọi callback để tiếp tục bước xử lý.
 try{await captureSerial('cleanup');await stop();}catch(e){report.cleanupError=e.message;report.result='INCOMPLETE';process.exitCode=1;} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
 if(browser)await browser.close().catch(()=>{});if(client)await client.endAsync(true).catch(()=>{}); // Chỉ xử lý nhánh này khi browser.
 report.ended=new Date().toISOString();fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(dir,'serial-snapshots.json'),JSON.stringify(serialSnapshots,null,2)); // Cập nhật ended bằng kết quả .toISOString.
 console.log(JSON.stringify({...report,serialSnapshots:`${serialSnapshots.length} snapshots in ${path.join(dir,'serial-snapshots.json')}`},null,2)); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
}})(); // Hoàn tất các tham số của bước xử lý hiện tại.
