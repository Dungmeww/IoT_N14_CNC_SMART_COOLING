// Read-only Cloud source acceptance: never uploads or replaces any project file.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),assert=require('node:assert/strict'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:net để sử dụng net; Nạp node:assert/strict để sử dụng assert.
const {spawn}=require('node:child_process'),mqtt=require('mqtt'),{chromium}=require('playwright'); // Nạp node:child_process để sử dụng spawn; Nạp mqtt để sử dụng mqtt; Nạp playwright để sử dụng chromium.
const cfg=require('../config.json'),{readCloudFiles,verifySerial}=require('../scripts/session-files.cjs'),{buildWokwiFlow}=require('../scripts/build-flow.cjs'); // Nạp ../config.json để sử dụng cfg; Nạp ../scripts/session-files.cjs để sử dụng readCloudFiles, verifySerial; Nạp ../scripts/build-flow.cjs để sử dụng buildWokwiFlow.
const primary=process.argv.includes('--primary'); // Khai báo primary để lưu danh sách có chuỗi "--primary".
const {temperatureSlider}=require('../scripts/ds18b20-boost.cjs'); // Nạp ../scripts/ds18b20-boost.cjs để sử dụng temperatureSlider.
const projectUrl=process.argv.find(arg=>/^https:\/\//.test(arg))||(primary?cfg.finalProjectUrl:null); // Khai báo projectUrl để lưu kết quả process.argv.find hoặc giá trị tùy điều kiện.
if(!projectUrl||!/^https:\/\/wokwi\.com\/projects\/\d+$/.test(projectUrl)||projectUrl!==cfg.finalProjectUrl)throw Error('Only the configured existing Wokwi FINAL project URL is accepted'); // Chỉ xử lý nhánh này khi không có hoặc không đúng projectUrl hoặc không có hoặc không đúng kết quả /^https:\/\/wokwi\.com\/projects\/\d+$/.test hoặc projectUrl khác finalProjectUrl.
const root=path.resolve(__dirname,'..'),workspace=path.dirname(root),dir=path.join(root,'evidence','cloud-final-'+Date.now());fs.mkdirSync(dir,{recursive:true}); // Khai báo thư mục gốc để lưu kết quả path.resolve; Khai báo workspace để lưu kết quả path.dirname; Khai báo thư mục để lưu kết quả path.join.
const accepted=JSON.parse(fs.readFileSync(path.join(root,'evidence/latest-live.json'),'utf8')); // Khai báo cờ chấp nhận lệnh để lưu kết quả JSON.parse.
assert.equal(accepted.result,'PASS'); // Xác nhận kết quả xử lý bằng chuỗi "PASS".
const expected=accepted.loadedFiles.map(({name,sha256})=>({name,sha256})); // Khai báo kết quả mong đợi để lưu kết quả accepted.loadedFiles.map.
const report={source:'SAVED WOKWI CLOUD FILES ONLY; fresh Chrome contexts, public HiveMQ and real Node-RED; no source injection or synthetic telemetry',primary,projectUrl,started:new Date().toISOString(),directory:dir,checks:[],messages:[]}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
const wait=ms=>new Promise(r=>setTimeout(r,ms)); // Khai báo wait để lưu hàm xử lý.
async function until(fn,label,timeout=30000){const end=Date.now()+timeout;let next=Date.now()+15000;while(Date.now()<end){if(await fn())return;if(Date.now()>next){console.log('Waiting: '+label);next=Date.now()+15000;}await wait(200);}throw Error('Timeout: '+label);} // Hàm until: chờ điều kiện đạt trong giới hạn thời gian.
async function freePort(){const s=net.createServer();await new Promise((r,j)=>{s.once('error',j);s.listen(0,'127.0.0.1',r)});const p=s.address().port;await new Promise(r=>s.close(r));return p;} // Hàm freePort: xử lý freePort trong mô-đun hiện tại.
let client,browser,wokwi,dash,child,redLog=''; // Khai báo MQTT client cho bước xử lý sau; Khai báo browser cho bước xử lý sau; Khai báo wokwi cho bước xử lý sau; Khai báo dash cho bước xử lý sau; Khai báo tiến trình con cho bước xử lý sau; Khai báo redLog để lưu chuỗi "".
const last=()=>report.messages.filter(m=>m.topic===cfg.topicRoot+'/telemetry'&&!m.retain&&m.payload.source==='WOKWI').at(-1)?.payload; // Khai báo last để lưu hàm xử lý.
async function setSensorTemperature(value){ // Hàm setSensorTemperature: xử lý setSensorTemperature trong mô-đun hiện tại.
 const slider=await temperatureSlider(wokwi),step=await slider.evaluate(e=>Number(e.step)),current=Number(await slider.inputValue()); // Khai báo slider để lưu kết quả tìm đúng thanh nhiệt độ DS18B20 của Wokwi; Khai báo step để lưu kết quả slider.evaluate; Khai báo current để lưu kết quả Number.
 const count=Math.round(Math.abs(value-current)/step);assert.ok(count<=2000); // Khai báo số lượng để lưu kết quả Math.round.
 for(let i=0;i<count;i++)await slider.press(value>current?'ArrowRight':'ArrowLeft'); // Lặp các bước xử lý trong giới hạn bộ đếm hoặc điều kiện đã đặt.
 await until(()=>last()?.control_source==='SENSOR'&&Math.abs(last()?.temperature-value)<0.15,`Cloud DS18B20 ${value}C`); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
} // Kết thúc hàm setSensorTemperature.
const buzzerLines=async()=> (await wokwi.locator('[class*="serial-monitor_serialMonitor"]').first().innerText()).split(/\r?\n/).filter(line=>line.includes('[BUZZER]')); // Khai báo buzzerLines để lưu hàm xử lý.
async function waitForBuzzerEvent(pattern,frequency,label,after=0){ // Hàm waitForBuzzerEvent: xử lý waitForBuzzerEvent trong mô-đun hiện tại.
 await until(async()=> (await buzzerLines()).slice(after).some(line=>line.includes(`pattern=${pattern} tone=${frequency}Hz`)),label); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
} // Kết thúc hàm waitForBuzzerEvent.
async function waitForBuzzerQuiet(label){ // Hàm waitForBuzzerQuiet: xử lý waitForBuzzerQuiet trong mô-đun hiện tại.
 await until(async()=> ((await buzzerLines()).at(-1)||'').includes('pattern=OFF tone=0Hz'),label); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
} // Kết thúc hàm waitForBuzzerQuiet.
async function readAndVerify(){ // Hàm readAndVerify: xử lý readAndVerify trong mô-đun hiện tại.
 await wokwi.goto(projectUrl,{waitUntil:'domcontentloaded',timeout:60000}); // Chờ hoàn tất: Gọi wokwi.goto để tiếp tục bước xử lý.
 await wokwi.waitForFunction(()=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith('sketch.ino')),null,{timeout:60000}); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
 assert.ok((await wokwi.title()).includes(cfg.finalProjectTitle||'N14 – CNC Smart Cooling – FINAL')); // Yêu cầu danh sách có finalProjectTitle hoặc chuỗi "N14 – CNC Smart Cooling – FINAL".
 const files=await readCloudFiles(wokwi);assert.deepEqual(files.map(({name,sha256})=>({name,sha256})),expected); // Khai báo danh sách tệp để lưu kết quả readCloudFiles.
 return files; // Trả về danh sách tệp cho nơi gọi.
} // Kết thúc hàm readAndVerify.
async function action(button,value,suffix){ // Hàm action: xử lý action trong mô-đun hiện tại.
 const offset=report.messages.length; // Khai báo vị trí đã xử lý để lưu độ dài dữ liệu.
 if(value)await dash.getByTestId(button).selectOption(value);else await dash.getByTestId(button).click(); // Chỉ xử lý nhánh này khi value.
 await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/cmd/'+suffix),'Cloud dashboard command'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 const command=report.messages.slice(offset).find(m=>m.topic===cfg.topicRoot+'/cmd/'+suffix);assert.equal(command.retain,false); // Khai báo command để lưu kết quả .find.
 await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/ack'&&m.payload.id===command.payload.id&&m.payload.boot_id===last().boot_id&&m.payload.accepted),'Cloud ESP32 command ACK'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 return command; // Trả về command cho nơi gọi.
} // Kết thúc hàm action.
(async()=>{try{ // Gọi .catch để tiếp tục bước xử lý.
 client=mqtt.connect(`mqtt://${cfg.broker}:${cfg.brokerPort}`,{clientId:'n14-cloud-check-'+Date.now(),reconnectPeriod:1000,connectTimeout:12000}); // Cập nhật MQTT client bằng kết quả mqtt.connect.
 client.on('error',e=>{report.mqttError={code:e.code,message:e.message,errors:e.errors?.map(x=>({code:x.code,address:x.address,port:x.port}))};}); // Đăng ký xử lý sự kiện error.
 client.on('message',(topic,bytes,p)=>{try{report.messages.push({at:Date.now(),topic,retain:p.retain,payload:JSON.parse(bytes)});}catch{}}); // Đăng ký xử lý sự kiện message.
 await new Promise((r,j)=>{client.once('connect',r);client.once('error',j)});await client.subscribeAsync(cfg.topicRoot+'/#',{qos:1}); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
 await wait(3000);if(report.messages.some(m=>m.topic===cfg.topicRoot+'/telemetry'&&!m.retain))throw Error('An existing Wokwi publisher is active; stop it before testing the Cloud project'); // Chờ hoàn tất: Gọi wait để tiếp tục bước xử lý.
 const port=primary?Number(process.env.WOKWI_RED_PORT||cfg.nodeRedPort):await freePort(); // Khai báo cổng mạng để lưu giá trị tùy điều kiện.
 report.nodeRedUrl=`http://127.0.0.1:${port}`; // Cập nhật nodeRedUrl bằng chuỗi có ghép dữ liệu.
 if(primary){ // Chỉ xử lý nhánh này khi primary.
  const res=await fetch(report.nodeRedUrl,{signal:AbortSignal.timeout(5000)});assert.equal(res.status,200); // Khai báo res để lưu kết quả fetch.
 }else{ // Tiếp tục: Chỉ xử lý nhánh này khi primary.
  fs.writeFileSync(path.join(dir,'flows.json'),JSON.stringify(buildWokwiFlow({logFile:path.join(dir,'history.jsonl')}))); // Ghi dữ liệu vào tệp đã chọn.
  child=spawn(process.execPath,[path.join(workspace,'node_modules/node-red/red.js'),'-u',dir,'-s',path.join(root,'node-red/settings.cjs'),'-p',String(port)],{cwd:workspace,windowsHide:true}); // Cập nhật tiến trình con bằng kết quả spawn.
  child.stdout.on('data',b=>redLog+=b);child.stderr.on('data',b=>redLog+=b);child.on('error',e=>redLog+=e.stack); // Đăng ký xử lý sự kiện data.
  await until(()=>redLog.includes('Started flows'),'Node-RED startup',60000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:process.env.WOKWI_HEADLESS!=='0'}); // Cập nhật browser bằng kết quả chromium.launch.
 wokwi=await browser.newPage({viewport:{width:1500,height:1050}}); // Cập nhật wokwi bằng kết quả browser.newPage.
 report.firstCloudRead=await readAndVerify();report.checks.push('PASS new saved FINAL URL is public and its three Cloud file hashes match the accepted live firmware before any simulation'); // Cập nhật firstCloudRead bằng kết quả readAndVerify.
 await wokwi.getByRole('button',{name:'Start the simulation',exact:true}).click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
 await until(()=>last()?.sensor_ok===true,'Cloud compile / ESP32 / real MQTT telemetry',300000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 report.serial=await verifySerial(wokwi);assert.match(report.serial.text,/\[WIFI\] Connected/);assert.match(report.serial.text,/\[MQTT\] Connected/); // Cập nhật serial bằng kết quả verifySerial.
 assert.equal(last().temperature,25);assert.equal(last().control_source,'SENSOR');assert.equal(last().pwm_raw,77); // Xác nhận nhiệt độ bằng 25.
 report.checks.push('PASS saved Cloud firmware compiled, ESP32 booted, DS18B20 25C and Wi-Fi/MQTT connected without launcher injection'); // Lưu mục mới vào checks.
 dash=await browser.newPage({viewport:{width:1500,height:1050}});await dash.goto(`http://127.0.0.1:${port}/dashboard/cnc`); // Cập nhật dash bằng kết quả browser.newPage.
 await until(async()=>!await dash.getByTestId('boost').isDisabled(),'Cloud telemetry in Node-RED dashboard'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 const start={...last()};await until(()=>last().seq>=start.seq+3,'normal-load thermal warming');assert.ok(last().chip_temperature>start.chip_temperature); // Khai báo start để lưu đối tượng dữ liệu.
 const before={...last()};await action('boost',null,'boost');await until(()=>last().mode==='BOOST'&&last().pwm_raw===255,'Cloud BOOST'); // Khai báo dữ liệu trước thao tác để lưu đối tượng dữ liệu.
 const boostAt=last().uptime_ms;await until(()=>last().uptime_ms>=boostAt+3000,'Cloud thermal cooling during BOOST',45000); // Khai báo boostAt để lưu thời gian ESP32 đã chạy.
 assert.ok(last().chip_temperature<before.chip_temperature);assert.equal(last().ds18b20_temperature,25);report.boostTrace={before,during:{...last()}}; // Yêu cầu nhiệt mô hình nhỏ hơn nhiệt mô hình.
 await action('auto',null,'mode');await until(()=>last().mode==='AUTO'&&last().pwm_raw===77,'Cloud AUTO'); // Chờ hoàn tất: Gọi action để tiếp tục bước xử lý.
 report.checks.push('PASS Cloud source -> HiveMQ -> Node-RED dashboard; BOOST/AUTO have device ACK, PWM effect and gradual thermal cooling with independent DS18B20'); // Lưu mục mới vào checks.
 await action('control-source-select','THERMAL_SIM','simulation');await until(()=>last().control_source==='THERMAL_SIM'&&last().sensor_ok,'Cloud THERMAL_SIM'); // Chờ hoàn tất: Gọi action để tiếp tục bước xử lý.
 await until(async()=>await dash.getByTestId('control-source').innerText()==='THERMAL_SIM','Cloud active-source label'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await action('cnc-load','HEAVY_LOAD','simulation');const initialModel=last().chip_temperature; // Chờ hoàn tất: Gọi action để tiếp tục bước xử lý.
 await until(()=>last().state==='OVERHEAT'&&last().pwm_raw===255,'Cloud thermal OVERHEAT',90000);assert.ok(last().chip_temperature>initialModel);report.overheat={...last()}; // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await action('cnc-load','IDLE','simulation');await until(()=>last().temperature<=57&&last().state==='AUTO','Cloud IDLE recovery',90000);report.idleRecovery={...last()}; // Chờ hoàn tất: Gọi action để tiếp tục bước xử lý.
 await action('control-source-select','SENSOR','simulation');await until(()=>last().control_source==='SENSOR'&&last().temperature===25,'Cloud SENSOR restored'); // Chờ hoàn tất: Gọi action để tiếp tục bước xử lý.
 report.checks.push('PASS saved thermal twin heats under HEAVY_LOAD into OVERHEAT/PWM255 and cools under IDLE through 57C; SENSOR remains DS18B20'); // Lưu mục mới vào checks.
 await setSensorTemperature(45);assert.equal(last().state,'AUTO');await waitForBuzzerQuiet('Cloud buzzer off at 45C'); // Chờ hoàn tất: Gọi setSensorTemperature để tiếp tục bước xử lý.
 let buzzerMark=(await buzzerLines()).length; // Khai báo buzzerMark để lưu độ dài dữ liệu.
 await setSensorTemperature(55);await waitForBuzzerEvent('TEMP_WARN',2000,'Cloud periodic warning at 55C',buzzerMark); // Chờ hoàn tất: Gọi setSensorTemperature để tiếp tục bước xử lý.
 buzzerMark=(await buzzerLines()).length; // Cập nhật buzzerMark bằng độ dài dữ liệu.
 await setSensorTemperature(60);assert.equal(last().state,'OVERHEAT');await waitForBuzzerEvent('OVERHEAT',2400,'Cloud overheat pattern at 60C',buzzerMark); // Chờ hoàn tất: Gọi setSensorTemperature để tiếp tục bước xử lý.
 buzzerMark=(await buzzerLines()).length; // Cập nhật buzzerMark bằng độ dài dữ liệu.
 await setSensorTemperature(59);assert.equal(last().state,'OVERHEAT');await waitForBuzzerEvent('OVERHEAT',2400,'Cloud overheat latch at 59C',buzzerMark); // Chờ hoàn tất: Gọi setSensorTemperature để tiếp tục bước xử lý.
 buzzerMark=(await buzzerLines()).length; // Cập nhật buzzerMark bằng độ dài dữ liệu.
 await setSensorTemperature(57);assert.equal(last().state,'AUTO');await waitForBuzzerEvent('TEMP_WARN',2000,'Cloud normal warning after latch releases at 57C',buzzerMark); // Chờ hoàn tất: Gọi setSensorTemperature để tiếp tục bước xử lý.
 await setSensorTemperature(45);assert.equal(last().state,'AUTO');await waitForBuzzerQuiet('Cloud buzzer stops after safe recovery'); // Chờ hoàn tất: Gọi setSensorTemperature để tiếp tục bước xử lý.
 report.buzzerSerial=(await wokwi.locator('[class*="serial-monitor_serialMonitor"]').first().innerText()).split('\n').filter(line=>line.includes('[BUZZER]')); // Cập nhật buzzerSerial bằng kết quả .filter.
 report.checks.push('PASS saved Cloud buzzer patterns: silent at 45C, short warning at 55C, OVERHEAT at 60/59C, latch release at 57C, silent again at 45C'); // Lưu mục mới vào checks.
 await dash.screenshot({path:path.join(dir,'cloud-dashboard.png'),fullPage:true}); // Chờ hoàn tất: Gọi dash.screenshot để tiếp tục bước xử lý.
 const firstBoot=last().boot_id;await wokwi.getByRole('button',{name:'Stop the simulation',exact:true}).click();await wokwi.close();await wait(6500); // Khai báo firstBoot để lưu mã Boot.
 wokwi=await browser.newPage({viewport:{width:1500,height:1050}});report.reopenedCloudRead=await readAndVerify(); // Cập nhật wokwi bằng kết quả browser.newPage.
 await wokwi.getByRole('button',{name:'Start the simulation',exact:true}).click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
 await until(()=>last()?.boot_id!==firstBoot&&last()?.temperature===25&&last()?.sensor_ok===true,'independent Cloud reopen / fresh ESP32 boot',180000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 assert.equal(last().state,'AUTO');assert.equal(last().pwm_raw,77); // Xác nhận trạng thái bằng chuỗi "AUTO".
 report.checks.push('PASS closed project page, opened the URL in another fresh context, reverified all three hashes and ran the saved project again'); // Lưu mục mới vào checks.
 await wokwi.screenshot({path:path.join(dir,'cloud-reopened-running.png'),fullPage:true}); // Chờ hoàn tất: Gọi wokwi.screenshot để tiếp tục bước xử lý.
 await wokwi.getByRole('button',{name:'Stop the simulation',exact:true}).click();await wait(6500);assert.equal(await dash.getByTestId('boost').isDisabled(),true); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
 report.checks.push('PASS stopping the saved Cloud project hides stale telemetry and disables dashboard commands');report.result='PASS'; // Lưu mục mới vào checks.
}catch(e){report.result='INCOMPLETE';report.error=e.stack;process.exitCode=1;console.error(e.stack);} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
finally{ // Tiếp tục: Gọi callback để tiếp tục bước xử lý.
 if(wokwi&&!wokwi.isClosed())await wokwi.getByRole('button',{name:'Stop the simulation',exact:true}).click({timeout:3000}).catch(()=>{}); // Chỉ xử lý nhánh này khi wokwi và không có hoặc không đúng kết quả wokwi.isClosed.
 if(browser)await browser.close();if(client)await client.endAsync(true);if(child)child.kill(); // Chỉ xử lý nhánh này khi browser.
 report.ended=new Date().toISOString();fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(dir,'node-red.log'),redLog); // Cập nhật ended bằng kết quả .toISOString.
 fs.writeFileSync(path.join(root,primary?'evidence/latest-primary-cloud.json':'evidence/latest-cloud-final.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,messages:report.messages.length},null,2)); // Ghi dữ liệu vào tệp đã chọn.
}})().catch(e=>{console.error(e);process.exitCode=1;}); // Sử dụng catch cho biểu thức đang xử lý.
