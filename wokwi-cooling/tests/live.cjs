// Actual Wokwi firmware, public MQTT, actual Node-RED + Chrome. No fake telemetry.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),dns=require('node:dns').promises,assert=require('node:assert/strict'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:net để sử dụng net; Nạp node:assert/strict để sử dụng assert.
const {spawn}=require('node:child_process'),{createHash}=require('node:crypto'); // Nạp node:child_process để sử dụng spawn; Nạp node:crypto để sử dụng createHash.
const {chromium}=require('playwright'),mqtt=require('mqtt'); // Nạp playwright để sử dụng chromium; Nạp mqtt để sử dụng mqtt.
const defaults=require('../config.json'),cfg={...defaults,topicRoot:process.env.WOKWI_TEST_TOPIC||defaults.topicRoot},{buildWokwiFlow}=require('../scripts/build-flow.cjs'); // Nạp ../config.json để sử dụng defaults; Nạp ../scripts/build-flow.cjs để sử dụng buildWokwiFlow.
const {loadWorkspaceFiles,readCloudFiles,serialPanel,verifySerial}=require('../scripts/session-files.cjs'); // Nạp ../scripts/session-files.cjs để sử dụng loadWorkspaceFiles, readCloudFiles, serialPanel, verifySerial.
const {temperatureSlider}=require('../scripts/ds18b20-boost.cjs'); // Nạp ../scripts/ds18b20-boost.cjs để sử dụng temperatureSlider.
const {buildFirmware}=require('../scripts/build-firmware.cjs'); // Nạp ../scripts/build-firmware.cjs để sử dụng buildFirmware.
const root=path.resolve(__dirname,'..'),workspace=path.dirname(root); // Khai báo thư mục gốc để lưu kết quả path.resolve; Khai báo workspace để lưu kết quả path.dirname.
const projectUrl=process.env.WOKWI_PROJECT_URL||cfg.finalProjectUrl; // Khai báo projectUrl để lưu WOKWI_PROJECT_URL hoặc finalProjectUrl.
const dir=path.join(root,'evidence','live-'+Date.now());fs.mkdirSync(dir,{recursive:true}); // Khai báo thư mục để lưu kết quả path.join.
const delay=ms=>new Promise(r=>setTimeout(r,ms)); // Hàm delay: chờ trong khoảng mili giây yêu cầu trước khi tiếp tục.
async function until(fn,label,ms=30000){const end=Date.now()+ms;let next=Date.now()+15000;while(Date.now()<end){if(await fn())return;if(Date.now()>next){console.log('Đang chờ: '+label);next=Date.now()+15000;}await delay(200);}throw Error('Timeout: '+label);} // Hàm until: chờ điều kiện đạt trong giới hạn thời gian.
async function freePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;} // Hàm freePort: xử lý freePort trong mô-đun hiện tại.
async function setSensorTemperature(value){ // Hàm setSensorTemperature: xử lý setSensorTemperature trong mô-đun hiện tại.
 const slider=await temperatureSlider(wokwi),step=await slider.evaluate(e=>Number(e.step)),current=Number(await slider.inputValue()); // Khai báo slider để lưu kết quả tìm đúng thanh nhiệt độ DS18B20 của Wokwi; Khai báo step để lưu kết quả slider.evaluate; Khai báo current để lưu kết quả Number.
 const count=Math.round(Math.abs(value-current)/step);assert.ok(count<=2000); // Khai báo số lượng để lưu kết quả Math.round.
 for(let i=0;i<count;i++)await slider.press(value>current?'ArrowRight':'ArrowLeft'); // Lặp các bước xử lý trong giới hạn bộ đếm hoặc điều kiện đã đặt.
 assert.ok(Math.abs(Number(await slider.inputValue())-value)<step/2); // Yêu cầu kết quả Math.abs nhỏ hơn step chia 2.
 await until(()=>last()?.control_source==='SENSOR'&&Math.abs(last()?.temperature-value)<0.15,'actual Wokwi DS18B20 '+value+'C'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
} // Kết thúc hàm setSensorTemperature.
const buzzerLines=async()=> (await serialPanel(wokwi).innerText()).split(/\r?\n/).filter(line=>line.includes('[BUZZER]')); // Khai báo buzzerLines để lưu hàm xử lý.
async function waitForBuzzerEvent(pattern,frequency,label,after=0){ // Hàm waitForBuzzerEvent: xử lý waitForBuzzerEvent trong mô-đun hiện tại.
 await until(async()=> (await buzzerLines()).slice(after).some(line=>line.includes(`pattern=${pattern} tone=${frequency}Hz`)),label); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
} // Kết thúc hàm waitForBuzzerEvent.
async function waitForBuzzerQuiet(label){ // Hàm waitForBuzzerQuiet: xử lý waitForBuzzerQuiet trong mô-đun hiện tại.
 await until(async()=>{const line=(await buzzerLines()).at(-1)||'';return line.includes('pattern=OFF tone=0Hz');},label); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
} // Kết thúc hàm waitForBuzzerQuiet.
const protectedFiles=['src/engine.js','src/dashboard.vue','scripts/build.js','scripts/start.js','runtime/flows.json','exports/cnc-flow.json']; // Khai báo protectedFiles để lưu danh sách 6 mục.
const hashes=()=>Object.fromEntries(protectedFiles.map(f=>[f,createHash('sha256').update(fs.readFileSync(path.join(workspace,f))).digest('hex')])); // Khai báo hashes để lưu hàm xử lý.
const before=hashes(); // Khai báo dữ liệu trước thao tác để lưu kết quả hashes.
const report={started:new Date().toISOString(),source:'ACTUAL ESP32 Wokwi simulation + public HiveMQ + actual Node-RED + Chrome; calculated chip temperature is not DS18B20',project:projectUrl,checks:[],messages:[],requests:[],directory:dir,editorEdits:'Unsaved session only. No Save or external project overwrite.'}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
let browser,client,child,wokwi,dash,redLog=''; // Khai báo browser cho bước xử lý sau; Khai báo MQTT client cho bước xử lý sau; Khai báo tiến trình con cho bước xử lý sau; Khai báo wokwi cho bước xử lý sau; Khai báo dash cho bước xử lý sau; Khai báo redLog để lưu chuỗi "".
async function launchNodeRed(port){ // Hàm launchNodeRed: xử lý launchNodeRed trong mô-đun hiện tại.
 const at=redLog.length; // Khai báo at để lưu độ dài dữ liệu.
 child=spawn(process.execPath,[path.join(workspace,'node_modules/node-red/red.js'),'-u',dir,'-s',path.join(root,'node-red/settings.cjs'),'-p',String(port)],{cwd:workspace,windowsHide:true}); // Cập nhật tiến trình con bằng kết quả spawn.
 child.stdout.on('data',b=>redLog+=b);child.stderr.on('data',b=>redLog+=b); // Đăng ký xử lý sự kiện data.
 child.on('error',e=>redLog+='\nCHILD ERROR '+e.stack); // Đăng ký xử lý sự kiện error.
 await until(()=>redLog.slice(at).includes('Started flows'),'Node-RED ready',60000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
} // Kết thúc hàm launchNodeRed.
report.process={pid:process.pid,execPath:process.execPath,node:process.version,platform:process.platform}; // Cập nhật process bằng đối tượng dữ liệu.
report.broker={host:cfg.broker,port:cfg.brokerPort,topicRoot:cfg.topicRoot}; // Cập nhật broker MQTT bằng đối tượng dữ liệu.
const last=()=>report.messages.filter(m=>m.topic===cfg.topicRoot+'/telemetry'&&!m.retain&&m.payload.source==='WOKWI').at(-1)?.payload; // Khai báo last để lưu hàm xử lý.
async function clickCommand(button,action){const offset=report.messages.length;await dash.getByTestId(button).click();await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/cmd/'+action),'MQTT command '+action);const cmd=report.messages.slice(offset).find(m=>m.topic===cfg.topicRoot+'/cmd/'+action);assert.equal(cmd.retain,false);await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/ack'&&m.payload.id===cmd.payload.id&&m.payload.accepted),'ACK '+action);return cmd;} // Hàm clickCommand: xử lý clickCommand trong mô-đun hiện tại.
(async()=>{try{ // Gọi .catch để tiếp tục bước xử lý.
 buildFirmware(); // Ghép firmware theo cấu hình và profile được chọn.
 try{report.dns=await dns.lookup(cfg.broker,{all:true,verbatim:true});}catch(e){report.dnsError={code:e.code,syscall:e.syscall,message:e.message};} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
 client=mqtt.connect(`mqtt://${cfg.broker}:${cfg.brokerPort}`,{clientId:'cnc-wokwi-test-'+Date.now(),reconnectPeriod:1000,connectTimeout:12000}); // Cập nhật MQTT client bằng kết quả mqtt.connect.
 client.on('message',(topic,b,packet)=>{try{report.messages.push({at:Date.now(),topic,retain:packet.retain,payload:JSON.parse(b)});}catch{}}); // Đăng ký xử lý sự kiện message.
 client.on('error',e=>{const detail={name:e.name,message:e.message,code:e.code,errno:e.errno,syscall:e.syscall,address:e.address,port:e.port,errors:Array.isArray(e.errors)?e.errors.map(x=>({code:x.code,errno:x.errno,syscall:x.syscall,address:x.address,port:x.port,localAddress:x.localAddress,localPort:x.localPort,message:x.message})):undefined};report.mqttErrors??=[];report.mqttErrors.push(detail);console.log('MQTT:',JSON.stringify(detail));}); // Đăng ký xử lý sự kiện error.
 await new Promise((r,j)=>{client.once('connect',r);client.once('error',j);}); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
 await new Promise((r,j)=>client.subscribe(cfg.topicRoot+'/#',{qos:1},e=>e?j(e):r())); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
 await delay(3000); // Chờ hoàn tất: Chờ theo khoảng thời gian đã chỉ định.
 if(report.messages.some(m=>m.topic===cfg.topicRoot+'/telemetry'&&!m.retain))throw Error('Topic đang có nguồn telemetry hoạt động. Không khởi chạy nguồn Wokwi thứ hai.'); // Chỉ xử lý nhánh này khi kết quả report.messages.some.
 report.checks.push('PASS public HiveMQ reachable; no active publisher on Wokwi topic before startup'); // Lưu mục mới vào checks.
 const sim=await fetch('http://127.0.0.1:3001/api/state').then(r=>r.json()).catch(()=>null); // Khai báo sim để lưu kết quả .catch.
 if(sim?.mode==='SIMULATION')assert.notEqual(sim.topicRoot,cfg.topicRoot); // Chỉ xử lý nhánh này khi mode bằng chuỗi "SIMULATION".
 report.nodeSimulator={mode:sim?.mode,topicRoot:sim?.topicRoot}; // Cập nhật nodeSimulator bằng đối tượng dữ liệu.
 const port=await freePort();fs.writeFileSync(path.join(dir,'flows.json'),JSON.stringify(buildWokwiFlow({topicRoot:cfg.topicRoot,logFile:path.join(dir,'history.jsonl')}))); // Khai báo cổng mạng để lưu kết quả freePort.
 await launchNodeRed(port); // Chờ hoàn tất: Gọi launchNodeRed để tiếp tục bước xử lý.
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:process.env.WOKWI_HEADLESS!=='0'}); // Cập nhật browser bằng kết quả chromium.launch.
 wokwi=await browser.newPage({viewport:{width:1500,height:1100}}); // Cập nhật wokwi bằng kết quả browser.newPage.
 wokwi.on('requestfailed',r=>report.requests.push({url:r.url(),failure:r.failure()})); // Đăng ký xử lý sự kiện requestfailed.
 wokwi.on('response',r=>{if(/compile|build|firmware/.test(r.url()))report.requests.push({url:r.url(),status:r.status()});}); // Đăng ký xử lý sự kiện response.
 await wokwi.goto(projectUrl,{waitUntil:'domcontentloaded',timeout:45000}); // Chờ hoàn tất: Gọi wokwi.goto để tiếp tục bước xử lý.
 await wokwi.waitForFunction(()=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith('sketch.ino'))); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
 report.cloudFilesBefore=await readCloudFiles(wokwi); // Cập nhật cloudFilesBefore bằng kết quả readCloudFiles.
 const knownCloud=JSON.parse(fs.readFileSync(path.join(root,'cloud-final.json'),'utf8')); // Khai báo knownCloud để lưu kết quả JSON.parse.
 assert.equal(projectUrl,knownCloud.projectUrl,'Preflight must use the existing FINAL project URL'); // Xác nhận projectUrl bằng projectUrl.
 assert.deepEqual(report.cloudFilesBefore.map(({name,sha256})=>({name,sha256})),knownCloud.sourceFiles.map(({name,sha256})=>({name,sha256})),'Saved FINAL changed since its recorded Cloud source; refuse unsaved test edits'); // Đối chiếu toàn bộ cấu trúc kết quả report.cloudFilesBefore.map với kết quả knownCloud.sourceFiles.map.
 report.checks.push('PASS existing Wokwi FINAL URL and Cloud source matched the recorded baseline before unsaved test edits'); // Lưu mục mới vào checks.
 const source=fs.readFileSync(path.join(root,'firmware/sketch.ino'),'utf8').replace(`const char* ROOT = "${defaults.topicRoot}";`,`const char* ROOT = "${cfg.topicRoot}";`); // Khai báo mã nguồn hoặc nguồn dữ liệu để lưu kết quả .replace.
 report.loadedFiles=await loadWorkspaceFiles(wokwi,{overrides:{'sketch.ino':source}}); // Cập nhật loadedFiles bằng kết quả loadWorkspaceFiles.
 assert.equal(await wokwi.evaluate(()=>window.monaco.editor.getModels().find(m=>m.uri.toString().endsWith('sketch.ino')).getValue()),source); // Xác nhận kết quả wokwi.evaluate bằng mã nguồn hoặc nguồn dữ liệu.
 await wokwi.getByRole('button',{name:'Start the simulation',exact:true}).click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
 console.log('Đã Start Wokwi với sketch nâng cấp trong phiên chưa lưu. Chờ biên dịch và telemetry (tối đa 300 giây).'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
 await until(()=>last(),'Wokwi telemetry with chip model',300000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 report.serialStartup=await verifySerial(wokwi); // Cập nhật serialStartup bằng kết quả verifySerial.
 assert.ok(report.serialStartup.text.includes('=== CNC SMART COOLING ===')); // Yêu cầu danh sách có chuỗi "=== CNC SMART COOLING ===".
 assert.ok(report.serialStartup.text.includes('[BOOT] Serial ready at 115200')); // Yêu cầu danh sách có chuỗi "[BOOT] Serial ready at 115200".
 assert.ok(report.serialStartup.text.includes('[WIFI] Connected')); // Yêu cầu danh sách có chuỗi "[WIFI] Connected".
 assert.ok(report.serialStartup.text.includes('[MQTT] Connected')); // Yêu cầu danh sách có chuỗi "[MQTT] Connected".
 await wokwi.screenshot({path:path.join(dir,'serial-startup.png'),fullPage:true}); // Chờ hoàn tất: Gọi wokwi.screenshot để tiếp tục bước xử lý.
 report.checks.push('PASS Serial Monitor visible with noncollapsed height, actual startup/WiFi/MQTT/DATA logs'); // Lưu mục mới vào checks.
 report.checks.push('PASS upgraded sketch compiled and actual Wokwi emitted labeled chip model + independent DS18B20 over public MQTT'); // Lưu mục mới vào checks.
 assert.equal(last().temperature_source,'DS18B20_WOKWI');assert.equal(last().chip_temperature_source,'THERMAL_MODEL');assert.equal(last().control_source,'SENSOR'); // Xác nhận nhãn nguồn nhiệt bằng chuỗi "DS18B20_WOKWI".
 assert.equal(last().temperature,25);assert.equal(last().pwm_raw,77);assert.equal(last().state,'AUTO'); // Xác nhận nhiệt độ bằng 25.
 dash=await browser.newPage({viewport:{width:1500,height:1100}});const errors=[];dash.on('pageerror',e=>errors.push(e.message)); // Cập nhật dash bằng kết quả browser.newPage.
 await dash.goto(`http://127.0.0.1:${port}/dashboard/cnc`);await dash.getByTestId('boost').waitFor();await until(async()=>!await dash.getByTestId('boost').isDisabled(),'dashboard fresh'); // Chờ hoàn tất: Gọi dash.goto để tiếp tục bước xử lý.
 assert.match(await dash.getByTestId('temperature').innerText(),/25.0/);assert.match(await dash.locator('.sim-banner').innerText(),/WOKWI.*SIMULATION MODE/); // Kiểm tra kết quả .innerText đúng mẫu quy định.
 const baseline=last().chip_temperature,seqBefore=last().seq;await until(()=>last().seq>=seqBefore+4,'baseline thermal warming',30000);assert.ok(last().chip_temperature>baseline); // Khai báo baseline để lưu nhiệt mô hình; Khai báo seqBefore để lưu số thứ tự mẫu.
 const beforeBoost={...last()},durationBefore=await dash.getByTestId('fan').evaluate(e=>getComputedStyle(e).animationDuration); // Khai báo beforeBoost để lưu đối tượng dữ liệu; Khai báo durationBefore để lưu kết quả .evaluate.
 const boost=await clickCommand('boost','boost');assert.deepEqual(boost.payload,{id:boost.payload.id,device_id:cfg.deviceId,command:'BOOST',duration:10}); // Khai báo boost để lưu kết quả clickCommand.
 await until(()=>last()?.mode==='BOOST'&&last()?.pwm_raw===255,'Wokwi BOOST PWM'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await until(async()=>await dash.getByTestId('pwm-raw').innerText()==='255','fan PWM displayed'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 assert.ok(parseFloat(await dash.getByTestId('fan').evaluate(e=>getComputedStyle(e).animationDuration))<parseFloat(durationBefore)); // Yêu cầu kết quả parseFloat nhỏ hơn kết quả parseFloat.
 report.checks.push('PASS Node-RED BOOST -> original command topic/payload -> correlated Wokwi ACK -> PWM 255 and faster virtual fan'); // Lưu mục mới vào checks.
 const boot=last().boot_id,boostUptime=last().uptime_ms; // Khai báo phiên khởi động để lưu mã Boot; Khai báo boostUptime để lưu thời gian ESP32 đã chạy.
 await until(()=>last()?.boot_id===boot&&last()?.uptime_ms>=boostUptime+5000,'5 simulated seconds of BOOST',45000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 assert.ok(last().chip_temperature<beforeBoost.chip_temperature-1);assert.equal(last().temperature,25); // Yêu cầu nhiệt mô hình nhỏ hơn nhiệt mô hình trừ 1.
 const duringBoost={...last()};await dash.screenshot({path:path.join(dir,'boost-dashboard.png'),fullPage:true}); // Khai báo duringBoost để lưu đối tượng dữ liệu.
 const duplicateStart=report.messages.length; // Khai báo duplicateStart để lưu độ dài dữ liệu.
 await client.publishAsync(boost.topic,JSON.stringify(boost.payload),{qos:1,retain:false}); // Chờ hoàn tất: Gọi client.publishAsync để tiếp tục bước xử lý.
 await until(()=>report.messages.slice(duplicateStart).some(m=>m.topic===cfg.topicRoot+'/ack'&&m.payload.id===boost.payload.id&&m.payload.duplicate===true),'actual duplicate BOOST ACK'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 report.serialDuringBoost=await serialPanel(wokwi).innerText(); // Cập nhật serialDuringBoost bằng kết quả .innerText.
 assert.ok(report.serialDuringBoost.includes(`[COMMAND] BOOST 10s id=${boost.payload.id}`)); // Yêu cầu danh sách có chuỗi có ghép dữ liệu.
 assert.ok(report.serialDuringBoost.includes(`[ACK] Accepted id=${boost.payload.id}`)); // Yêu cầu danh sách có chuỗi có ghép dữ liệu.
 assert.ok(report.serialDuringBoost.includes('[STATE] BOOST'));assert.ok(report.serialDuringBoost.includes('[PWM] 255/255 (100.0%)')); // Yêu cầu danh sách có chuỗi "[STATE] BOOST".
 await wokwi.screenshot({path:path.join(dir,'serial-boost.png'),fullPage:true}); // Chờ hoàn tất: Gọi wokwi.screenshot để tiếp tục bước xử lý.
 await until(()=>last()?.mode==='AUTO'&&last()?.uptime_ms>boostUptime+8000,'BOOST expiry',60000);assert.equal(last().pwm_raw,77); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 const afterExpiry={...last()};await until(()=>last()?.uptime_ms>afterExpiry.uptime_ms+3000,'warming after BOOST',30000);assert.ok(last().chip_temperature>afterExpiry.chip_temperature); // Khai báo afterExpiry để lưu đối tượng dữ liệu.
 assert.ok(afterExpiry.uptime_ms-boostUptime<=11000,'duplicate BOOST must not restart the original timer'); // Yêu cầu thời gian ESP32 đã chạy trừ boostUptime không vượt quá 11000.
 report.checks.push('PASS repeated QoS1 BOOST ID receives duplicate ACK without extending the firmware timer'); // Lưu mục mới vào checks.
 report.thermalTrace={beforeBoost,duringBoost,afterExpiry,afterRecovery:{...last()}}; // Cập nhật thermalTrace bằng đối tượng dữ liệu.
 report.serialAfterBoost=await serialPanel(wokwi).innerText(); // Cập nhật serialAfterBoost bằng kết quả .innerText.
 assert.ok(report.serialAfterBoost.includes('[BOOST] Finished'));assert.ok(report.serialAfterBoost.includes('[TELEMETRY] Sent')); // Yêu cầu danh sách có chuỗi "[BOOST] Finished".
 const rows=[...report.serialAfterBoost.matchAll(/\[DATA\] sensor=([\d.-]+)C sensor_ok=(true|false) chip_model=([\d.-]+)C pwm_raw=(\d+) pwm=([\d.]+)% state=(\w+) boost_ms=(\d+) seq=(\d+) uptime_ms=(\d+) boot=(\w+)/g)].map(m=>({sensor:Number(m[1]),chip:Number(m[3]),raw:Number(m[4]),state:m[6],remaining:Number(m[7]),seq:Number(m[8]),uptime:Number(m[9]),boot:m[10]})); // Khai báo các mục dữ liệu để lưu kết quả .map.
 assert.ok(rows.length>=10);assert.equal(new Set(rows.map(r=>r.boot)).size,1); // Yêu cầu độ dài dữ liệu ít nhất bằng 10.
 for(let i=1;i<rows.length;i++)assert.ok(rows[i].uptime>rows[i-1].uptime,'no reset / increasing heartbeat'); // Lặp các bước xử lý trong giới hạn bộ đếm hoặc điều kiện đã đặt.
 const cooling=rows.filter(r=>r.state==='BOOST');assert.ok(cooling.length>=3&&cooling.at(-1).chip<cooling[0].chip);assert.ok(cooling.every(r=>r.sensor===25&&r.raw===255)); // Khai báo cooling để lưu kết quả rows.filter.
 assert.ok(!/Guru Meditation|panic'ed|Stack canary|watchdog got triggered|assert failed|Brownout/i.test(report.serialAfterBoost)); // Yêu cầu không có hoặc không đúng kết quả /Guru Meditation|panic'ed|Stack canary|watchdog got triggered|assert failed|Brownout/i.test.
 report.serialRows=rows;fs.writeFileSync(path.join(dir,'serial.log'),report.serialAfterBoost); // Cập nhật serialRows bằng các mục dữ liệu.
 await wokwi.screenshot({path:path.join(dir,'serial-after-boost.png'),fullPage:true}); // Chờ hoàn tất: Gọi wokwi.screenshot để tiếp tục bước xử lý.
 report.checks.push('PASS Serial COMMAND/ACK match MQTT UUID; live chip/PWM/remaining logs, BOOST Finished, same boot/increasing uptime, no panic/reset'); // Lưu mục mới vào checks.
 for(const k of ['temperature','pwm'])assert.match(await dash.getByTestId('chart-'+k).locator('path').getAttribute('d'),/M.*L/); // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
 report.checks.push('PASS chip cools gradually during BOOST while DS18B20 stays 25°C; automatic 10s expiry; both charts show before/during/after'); // Lưu mục mới vào checks.
 const watts=last().heat_watts;const heat=await clickCommand('heat-up','heat');assert.equal(heat.payload.heat_watts,watts+25);await until(()=>last().heat_watts===watts+25,'heat change telemetry'); // Khai báo watts để lưu công suất nguồn nhiệt.
 report.checks.push('PASS increase heat button -> MQTT cmd/heat -> Wokwi ACK -> updated heat_watts, without changing DS18B20'); // Lưu mục mới vào checks.
 const simStart=report.messages.length;await dash.getByTestId('control-source-select').selectOption('THERMAL_SIM'); // Khai báo simStart để lưu độ dài dữ liệu.
 await until(()=>report.messages.slice(simStart).some(m=>m.topic===cfg.topicRoot+'/cmd/simulation'&&m.payload.control_source==='THERMAL_SIM'),'THERMAL_SIM command'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 const simCommand=report.messages.slice(simStart).find(m=>m.topic===cfg.topicRoot+'/cmd/simulation'&&m.payload.control_source==='THERMAL_SIM'); // Khai báo simCommand để lưu kết quả .find.
 assert.equal(simCommand.retain,false);assert.equal(simCommand.payload.device_id,cfg.deviceId);assert.ok(simCommand.payload.id); // Xác nhận cờ lưu bản tin retained bằng sai.
 await until(()=>report.messages.slice(simStart).some(m=>m.topic===cfg.topicRoot+'/ack'&&m.payload.id===simCommand.payload.id&&m.payload.accepted),'THERMAL_SIM ACK'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await until(()=>last()?.control_source==='THERMAL_SIM'&&last()?.temperature_source==='THERMAL_MODEL'&&last()?.sensor_ok===true,'valid THERMAL_SIM telemetry'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 assert.equal(last().ds18b20_temperature,25);assert.equal(last().ds18b20_ok,true); // Xác nhận số đo DS18B20 bằng 25.
 await until(async()=>await dash.getByTestId('control-source').innerText()==='THERMAL_SIM','Node-RED accepts THERMAL_SIM sample'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 assert.equal(await dash.getByTestId('control-source').innerText(),'THERMAL_SIM'); // Xác nhận kết quả .innerText bằng chuỗi "THERMAL_SIM".
 await until(async()=>Math.abs(parseFloat(await dash.getByTestId('control-temperature').innerText())-last().temperature)<0.15,'thermal-model temperature rendered'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 report.checks.push('PASS dashboard source selection -> /cmd/simulation -> matching ACK -> labeled thermal-model control temperature; DS18B20 remains separately 25°C'); // Lưu mục mới vào checks.
 const loadStart=report.messages.length;await dash.getByTestId('cnc-load').selectOption('HEAVY_LOAD'); // Khai báo loadStart để lưu độ dài dữ liệu.
 await until(()=>report.messages.slice(loadStart).some(m=>m.topic===cfg.topicRoot+'/cmd/simulation'&&m.payload.cnc_load==='HEAVY_LOAD'),'HEAVY_LOAD command'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 const loadCommand=report.messages.slice(loadStart).find(m=>m.topic===cfg.topicRoot+'/cmd/simulation'&&m.payload.cnc_load==='HEAVY_LOAD'); // Khai báo loadCommand để lưu kết quả .find.
 assert.equal(loadCommand.retain,false);assert.equal(loadCommand.payload.device_id,cfg.deviceId);assert.ok(loadCommand.payload.id); // Xác nhận cờ lưu bản tin retained bằng sai.
 await until(()=>report.messages.slice(loadStart).some(m=>m.topic===cfg.topicRoot+'/ack'&&m.payload.id===loadCommand.payload.id&&m.payload.accepted),'HEAVY_LOAD ACK'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await until(()=>last()?.cnc_load==='HEAVY_LOAD'&&last()?.heat_watts===225,'HEAVY_LOAD telemetry'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 const modelAtLoad=last().chip_temperature;await until(()=>last()?.chip_temperature>modelAtLoad+2,'thermal model heats under heavy load',45000); // Khai báo modelAtLoad để lưu nhiệt mô hình.
 await until(()=>last()?.state==='OVERHEAT'&&last()?.pwm_raw===255,'THERMAL_SIM OVERHEAT with full fan',90000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 assert.equal(last().ds18b20_temperature,25);assert.equal(last().control_source,'THERMAL_SIM'); // Xác nhận số đo DS18B20 bằng 25.
 report.heavyLoad={...last()};await dash.screenshot({path:path.join(dir,'thermal-overheat.png'),fullPage:true}); // Cập nhật heavyLoad bằng đối tượng dữ liệu.
 report.checks.push('PASS HEAVY_LOAD sets 225 W; model temperature rises into OVERHEAT and PWM 255 while independent DS18B20 stays 25°C'); // Lưu mục mới vào checks.
 const idleStart=report.messages.length;await dash.getByTestId('cnc-load').selectOption('IDLE'); // Khai báo idleStart để lưu độ dài dữ liệu.
 await until(()=>report.messages.slice(idleStart).some(m=>m.topic===cfg.topicRoot+'/cmd/simulation'&&m.payload.cnc_load==='IDLE'),'IDLE command'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 const idleCommand=report.messages.slice(idleStart).find(m=>m.topic===cfg.topicRoot+'/cmd/simulation'&&m.payload.cnc_load==='IDLE'); // Khai báo idleCommand để lưu kết quả .find.
 await until(()=>report.messages.slice(idleStart).some(m=>m.topic===cfg.topicRoot+'/ack'&&m.payload.id===idleCommand.payload.id&&m.payload.accepted),'IDLE ACK'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await until(()=>last()?.cnc_load==='IDLE'&&last()?.heat_watts===5,'IDLE telemetry'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await until(()=>last()?.temperature<=57&&last()?.state==='AUTO','THERMAL_SIM hysteresis recovery',90000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 report.idleRecovery={...last()}; // Cập nhật idleRecovery bằng đối tượng dữ liệu.
 const sensorStart=report.messages.length;await dash.getByTestId('control-source-select').selectOption('SENSOR'); // Khai báo sensorStart để lưu độ dài dữ liệu.
 await until(()=>report.messages.slice(sensorStart).some(m=>m.topic===cfg.topicRoot+'/cmd/simulation'&&m.payload.control_source==='SENSOR'),'SENSOR command'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 const sensorCommand=report.messages.slice(sensorStart).find(m=>m.topic===cfg.topicRoot+'/cmd/simulation'&&m.payload.control_source==='SENSOR'); // Khai báo sensorCommand để lưu kết quả .find.
 await until(()=>report.messages.slice(sensorStart).some(m=>m.topic===cfg.topicRoot+'/ack'&&m.payload.id===sensorCommand.payload.id&&m.payload.accepted),'SENSOR ACK'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await until(()=>last()?.control_source==='SENSOR'&&last()?.temperature_source==='DS18B20_WOKWI'&&last()?.temperature===25,'SENSOR source restored'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 report.checks.push('PASS IDLE reduces heat source; model recovers through 57°C release; SENSOR returns control to actual Wokwi DS18B20'); // Lưu mục mới vào checks.
 await clickCommand('boost','boost');await until(()=>last()?.mode==='BOOST','second BOOST');await clickCommand('auto','mode');await until(()=>last()?.mode==='AUTO','AUTO cancels'); // Chờ hoàn tất: Gọi clickCommand để tiếp tục bước xử lý.
 report.checks.push('PASS existing AUTO command cancels Wokwi BOOST'); // Lưu mục mới vào checks.
 await setSensorTemperature(45);assert.equal(last().state,'AUTO'); // Chờ hoàn tất: Gọi setSensorTemperature để tiếp tục bước xử lý.
 await waitForBuzzerQuiet('45C buzzer off'); // Chờ hoàn tất: Gọi waitForBuzzerQuiet để tiếp tục bước xử lý.
 report.checks.push('PASS actual DS18B20 at 45C: AUTO, buzzer output off'); // Lưu mục mới vào checks.
 let buzzerMark=(await buzzerLines()).length; // Khai báo buzzerMark để lưu độ dài dữ liệu.
 await setSensorTemperature(55); // Chờ hoàn tất: Gọi setSensorTemperature để tiếp tục bước xử lý.
 await waitForBuzzerEvent('TEMP_WARN',2000,'55C periodic short warning',buzzerMark); // Chờ hoàn tất: Gọi waitForBuzzerEvent để tiếp tục bước xử lý.
 report.checks.push('PASS actual DS18B20 at 55C: periodic TEMP_WARN tone generated'); // Lưu mục mới vào checks.
 buzzerMark=(await buzzerLines()).length; // Cập nhật buzzerMark bằng độ dài dữ liệu.
 await setSensorTemperature(60);assert.equal(last().state,'OVERHEAT');assert.equal(last().pwm_raw,255); // Chờ hoàn tất: Gọi setSensorTemperature để tiếp tục bước xử lý.
 await waitForBuzzerEvent('OVERHEAT',2400,'60C latched overheat pattern',buzzerMark); // Chờ hoàn tất: Gọi waitForBuzzerEvent để tiếp tục bước xử lý.
 buzzerMark=(await buzzerLines()).length; // Cập nhật buzzerMark bằng độ dài dữ liệu.
 await setSensorTemperature(59);assert.equal(last().state,'OVERHEAT'); // Chờ hoàn tất: Gọi setSensorTemperature để tiếp tục bước xử lý.
 await waitForBuzzerEvent('OVERHEAT',2400,'59C keeps latched overheat alarm',buzzerMark); // Chờ hoàn tất: Gọi waitForBuzzerEvent để tiếp tục bước xử lý.
 buzzerMark=(await buzzerLines()).length; // Cập nhật buzzerMark bằng độ dài dữ liệu.
 await setSensorTemperature(57);assert.equal(last().state,'AUTO'); // Chờ hoàn tất: Gọi setSensorTemperature để tiếp tục bước xử lý.
 await waitForBuzzerEvent('TEMP_WARN',2000,'57C clears overheat and selects normal temperature warning',buzzerMark); // Chờ hoàn tất: Gọi waitForBuzzerEvent để tiếp tục bước xử lý.
 await setSensorTemperature(45);assert.equal(last().state,'AUTO'); // Chờ hoàn tất: Gọi setSensorTemperature để tiếp tục bước xử lý.
 await waitForBuzzerQuiet('safe recovery stops buzzer'); // Chờ hoàn tất: Gọi waitForBuzzerQuiet để tiếp tục bước xử lý.
 report.checks.push('PASS 60C OVERHEAT/PWM255, 59C alarm latch holds, 57C releases to normal warning, and 45C safely silences the buzzer'); // Lưu mục mới vào checks.
 const restartBoot=last().boot_id,oldNodeRed=child; // Khai báo restartBoot để lưu mã Boot; Khai báo oldNodeRed để lưu tiến trình con.
 await new Promise(resolve=>{oldNodeRed.once('exit',resolve);oldNodeRed.kill();});child=null; // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
 await until(async()=>await dash.getByTestId('boost').isDisabled(),'dashboard hides data after Node-RED stop',15000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await launchNodeRed(port); // Chờ hoàn tất: Gọi launchNodeRed để tiếp tục bước xử lý.
 await until(async()=>!await dash.getByTestId('boost').isDisabled(),'Node-RED restart / MQTT resubscription / dashboard recovery',45000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 assert.equal(last().boot_id,restartBoot,'ESP32 stays running while Node-RED restarts'); // Xác nhận mã Boot bằng restartBoot.
 await clickCommand('boost','boost');await until(()=>last()?.mode==='BOOST','BOOST after Node-RED restart'); // Chờ hoàn tất: Gọi clickCommand để tiếp tục bước xử lý.
 await clickCommand('auto','mode');await until(()=>last()?.mode==='AUTO','AUTO after Node-RED restart'); // Chờ hoàn tất: Gọi clickCommand để tiếp tục bước xử lý.
 report.checks.push('PASS Node-RED restart reconnects HiveMQ and browser; ESP32 local control continues; BOOST/AUTO/ACK recover'); // Lưu mục mới vào checks.
 const healthyBoot=last().boot_id; // Khai báo healthyBoot để lưu mã Boot.
 await wokwi.getByRole('button',{name:'Stop the simulation',exact:true}).click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
 await wokwi.getByRole('button',{name:'Start the simulation',exact:true}).waitFor({timeout:15000}); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
 const faultDiagram=JSON.parse(fs.readFileSync(path.join(root,'firmware/diagram.json'),'utf8')); // Khai báo faultDiagram để lưu kết quả JSON.parse.
 const disconnected=faultDiagram.connections.filter(c=>c.some(p=>typeof p==='string'&&(p.startsWith('ds1:')||p.startsWith('pullup:')))); // Khai báo disconnected để lưu kết quả faultDiagram.connections.filter.
 if(disconnected.length!==5)throw Error(`Expected five DS18B20/pull-up wires to isolate; found ${disconnected.length}`); // Chỉ xử lý nhánh này khi độ dài dữ liệu khác 5.
 faultDiagram.connections=faultDiagram.connections.filter(c=>!c.some(p=>typeof p==='string'&&(p.startsWith('ds1:')||p.startsWith('pullup:')))); // Cập nhật connections bằng kết quả faultDiagram.connections.filter.
 report.sensorFaultInjection={method:'unsaved Wokwi diagram edit removes the five DS18B20/pull-up wires; no sketch or saved project edit',disconnectedConnections:disconnected}; // Cập nhật sensorFaultInjection bằng đối tượng dữ liệu.
 await loadWorkspaceFiles(wokwi,{overrides:{'diagram.json':JSON.stringify(faultDiagram,null,2)+'\n'}}); // Chờ hoàn tất: Gọi loadWorkspaceFiles để tiếp tục bước xử lý.
 await wokwi.getByRole('button',{name:'Start the simulation',exact:true}).click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
 await until(()=>last()?.boot_id!==healthyBoot&&last()?.control_source==='SENSOR'&&last()?.sensor_ok===false&&last()?.ds18b20_ok===false,'disconnected DS18B20 telemetry',120000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 assert.equal(last().temperature,null);assert.equal(last().filtered,null);assert.equal(last().state,'SENSOR_FAULT');assert.equal(last().pwm_raw,255); // Xác nhận nhiệt độ bằng null.
 await until(async()=>await dash.getByTestId('state').innerText()==='SENSOR_FAULT'&&await dash.getByTestId('sensor').innerText()==='FAULT'&&await dash.getByTestId('pwm-raw').innerText()==='255','Node-RED displays sensor fault and safe PWM'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 report.serialSensorFault=await serialPanel(wokwi).innerText(); // Cập nhật serialSensorFault bằng kết quả .innerText.
 assert.match(report.serialSensorFault,/sensor_ok=false/);assert.match(report.serialSensorFault,/state=SENSOR_FAULT/); // Kiểm tra serialSensorFault đúng mẫu quy định.
 assert.match(report.serialSensorFault,/\[BUZZER\] pattern=SENSOR_FAULT tone=650Hz/); // Kiểm tra serialSensorFault đúng mẫu quy định.
 assert.match(report.serialSensorFault,/\[BUZZER\] pattern=SENSOR_FAULT tone=1300Hz/); // Kiểm tra serialSensorFault đúng mẫu quy định.
 report.sensorFault={...last()};await dash.screenshot({path:path.join(dir,'sensor-fault.png'),fullPage:true}); // Cập nhật sensorFault bằng đối tượng dữ liệu.
 report.checks.push('PASS physically disconnected simulated DS18B20 -> SENSOR_FAULT/PWM255 and distinct 650/1300Hz fault beeps in actual Wokwi and Node-RED'); // Lưu mục mới vào checks.
 const faultBoot=last().boot_id; // Khai báo faultBoot để lưu mã Boot.
 await wokwi.getByRole('button',{name:'Stop the simulation',exact:true}).click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
 await loadWorkspaceFiles(wokwi); // Chờ hoàn tất: Gọi loadWorkspaceFiles để tiếp tục bước xử lý.
 await delay(5500); // Chờ hoàn tất: Chờ theo khoảng thời gian đã chỉ định.
 await wokwi.getByRole('button',{name:'Start the simulation',exact:true}).click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
 await until(()=>last()?.boot_id!==faultBoot&&last()?.temperature===25&&last()?.sensor_ok===true&&last()?.state==='AUTO','healthy ESP32 restart after sensor restoration',120000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 assert.equal(last().ds18b20_ok,true);assert.equal(last().control_source,'SENSOR');assert.equal(last().mode,'AUTO');assert.equal(last().pwm_raw,77); // Xác nhận cờ DS18B20 hợp lệ bằng đúng.
 await until(async()=>await dash.getByTestId('sensor').innerText()==='OK'&&!await dash.getByTestId('boost').isDisabled(),'dashboard recovery after ESP32 reboot',45000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 report.restoredSensor={...last()}; // Cập nhật restoredSensor bằng đối tượng dữ liệu.
 report.checks.push('PASS restored original diagram and rebooted ESP32: new MQTT session, DS18B20 OK at 25C, AUTO/PWM77, no stale BOOST replay'); // Lưu mục mới vào checks.
 const boots=new Set(report.messages.filter(m=>m.topic===cfg.topicRoot+'/telemetry'&&!m.retain).map(m=>m.payload.boot_id)); // Khai báo boots để lưu kết quả Set.
 assert.deepEqual([...boots].sort(),[healthyBoot,faultBoot,last().boot_id].sort());assert.equal(boots.size,3); // Đối chiếu toàn bộ cấu trúc kết quả .sort với kết quả .sort.
 assert.deepEqual(errors,[]);assert.deepEqual(hashes(),before);report.protectedSha256=before; // Đối chiếu toàn bộ cấu trúc errors với danh sách 0 mục.
 report.checks.push('PASS one Wokwi source per phase and only expected reboot boot IDs; Node.js separate topic; legacy sources/runtime/dashboard unchanged; no browser JS errors'); // Lưu mục mới vào checks.
 await wokwi.screenshot({path:path.join(dir,'wokwi-running.png'),fullPage:true}); // Chờ hoàn tất: Gọi wokwi.screenshot để tiếp tục bước xử lý.
 await dash.screenshot({path:path.join(dir,'after-boost.png'),fullPage:true}); // Chờ hoàn tất: Gọi dash.screenshot để tiếp tục bước xử lý.
 report.result='PASS'; // Cập nhật kết quả xử lý bằng chuỗi "PASS".
}catch(e){report.result='INCOMPLETE';report.error=e.stack;process.exitCode=1;console.error(e.stack);if(wokwi){report.body=(await wokwi.locator('body').innerText().catch(()=>'' )).slice(-20000);await wokwi.screenshot({path:path.join(dir,'wokwi-failure.png'),fullPage:true}).catch(()=>{});}} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
finally{ // Tiếp tục: Gọi callback để tiếp tục bước xử lý.
 try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  if(wokwi&&!wokwi.isClosed()){const stop=wokwi.getByRole('button',{name:'Stop the simulation',exact:true});if(await stop.count())await stop.click();} // Chỉ xử lý nhánh này khi wokwi và không có hoặc không đúng kết quả wokwi.isClosed.
  if(dash && report.result==='PASS'){await delay(6500);report.stoppedControlsDisabled=await dash.getByTestId('boost').isDisabled();assert.equal(report.stoppedControlsDisabled,true);report.checks.push('PASS stopping Wokwi hides stale telemetry and disables controls');} // Chỉ xử lý nhánh này khi dash và kết quả xử lý bằng chuỗi "PASS".
 }catch(e){report.result='INCOMPLETE';report.cleanupError=e.stack;process.exitCode=1;} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
 if(browser)await browser.close().catch(e=>{report.cleanupError=e.message;process.exitCode=1;report.result='INCOMPLETE';}); // Chỉ xử lý nhánh này khi browser.
 if(client)await new Promise(r=>client.end(true,r));if(child){child.kill();await delay(500);} // Chỉ xử lý nhánh này khi MQTT client.
 report.ended=new Date().toISOString();fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(dir,'node-red.log'),redLog); // Cập nhật ended bằng kết quả .toISOString.
 fs.writeFileSync(path.join(root,'evidence/latest-live.json'),JSON.stringify(report,null,2)); // Ghi dữ liệu vào tệp đã chọn.
 console.log(JSON.stringify({...report,messages:`${report.messages.length} MQTT messages; see ${path.join(dir,'report.json')}`,requests:report.requests.length,body:report.body?.slice(-3000)},null,2)); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
}})().catch(e=>{console.error(e);process.exitCode=1;}); // Sử dụng catch cho biểu thức đang xử lý.
