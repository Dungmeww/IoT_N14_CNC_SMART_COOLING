// Actual Wokwi Cloud simulator with local, unsaved firmware files.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:assert/strict để sử dụng assert.
const {chromium}=require('playwright'); // Nạp playwright để sử dụng chromium.
const cfg=require('../config.json'),root=path.resolve(__dirname,'..'); // Nạp ../config.json để sử dụng cfg.
const {loadWorkspaceFiles,readCloudFiles,serialPanel}=require('../scripts/session-files.cjs'); // Nạp ../scripts/session-files.cjs để sử dụng loadWorkspaceFiles, readCloudFiles, serialPanel.
const {temperatureSlider}=require('../scripts/ds18b20-boost.cjs'); // Nạp ../scripts/ds18b20-boost.cjs để sử dụng temperatureSlider.
const dir=path.join(root,'evidence','buzzer-'+Date.now());fs.mkdirSync(dir,{recursive:true}); // Khai báo thư mục để lưu kết quả path.join.
const report={started:new Date().toISOString(),projectUrl:cfg.finalProjectUrl,source:'Wokwi Cloud browser simulation; local source loaded into unsaved editor only',checks:[],directory:dir}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
const delay=ms=>new Promise(r=>setTimeout(r,ms)); // Hàm delay: chờ trong khoảng mili giây yêu cầu trước khi tiếp tục.
async function until(fn,label,timeout=30000){const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return;await delay(100);}throw Error('Timeout: '+label);} // Hàm until: chờ điều kiện đạt trong giới hạn thời gian.
let browser,page,simulationStarted=false; // Khai báo browser cho bước xử lý sau; Khai báo page cho bước xử lý sau; Khai báo simulationStarted để lưu sai.
const panel=()=>serialPanel(page); // Khai báo panel để lưu hàm xử lý.
const serial=async()=>panel().innerText(); // Khai báo serial để lưu hàm xử lý.
const buzzerLines=async()=> (await serial()).split(/\r?\n/).filter(line=>line.includes('[BUZZER]')); // Khai báo buzzerLines để lưu hàm xử lý.
const hasData=(value,state)=>serial().then(text=>text.split(/\r?\n/).some(line=>line.includes(`sensor=${value.toFixed(2)}C`)&&line.includes(`state=${state}`))); // Khai báo hasData để lưu hàm xử lý.
async function waitForTone(pattern,frequency,label,after=0){ // Hàm waitForTone: xử lý waitForTone trong mô-đun hiện tại.
 await until(async()=> (await buzzerLines()).slice(after).some(line=>line.includes(`pattern=${pattern} tone=${frequency}Hz`)),label); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
} // Kết thúc hàm waitForTone.
async function waitForQuiet(label){ // Hàm waitForQuiet: xử lý waitForQuiet trong mô-đun hiện tại.
 await until(async()=> ((await buzzerLines()).at(-1)||'').includes('pattern=OFF tone=0Hz'),label); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
} // Kết thúc hàm waitForQuiet.
async function setTemperature(value){ // Hàm setTemperature: cập nhật nhiệt ds1 sau khi xác minh phiên và giới hạn.
 const slider=await temperatureSlider(page),step=await slider.evaluate(e=>Number(e.step)),current=Number(await slider.inputValue()); // Khai báo slider để lưu kết quả tìm đúng thanh nhiệt độ DS18B20 của Wokwi; Khai báo step để lưu kết quả slider.evaluate; Khai báo current để lưu kết quả Number.
 const count=Math.round(Math.abs(value-current)/step);assert.ok(count<=2000); // Khai báo số lượng để lưu kết quả Math.round.
 for(let i=0;i<count;i++)await slider.press(value>current?'ArrowRight':'ArrowLeft'); // Lặp các bước xử lý trong giới hạn bộ đếm hoặc điều kiện đã đặt.
 await until(async()=> (await serial()).includes(`sensor=${value.toFixed(2)}C`),`DS18B20 ${value}C`); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
} // Kết thúc hàm setTemperature.
async function start(){ // Hàm start: xử lý start trong mô-đun hiện tại.
 await page.getByRole('button',{name:'Start the simulation',exact:true}).click();simulationStarted=true; // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
 await until(async()=>/\[DATA\]/.test(await serial()),'Wokwi serial data',180000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
} // Kết thúc hàm start.
async function stop(){ // Hàm stop: dừng đúng các tiến trình thuộc phiên hiện tại.
 if(!simulationStarted)return; // Chỉ xử lý nhánh này khi không có hoặc không đúng simulationStarted.
 await page.getByRole('button',{name:'Stop the simulation',exact:true}).click({timeout:5000}); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
 await page.getByRole('button',{name:'Start the simulation',exact:true}).waitFor({timeout:15000});simulationStarted=false; // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
} // Kết thúc hàm stop.
(async()=>{try{ // Gọi callback để tiếp tục bước xử lý.
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:process.env.WOKWI_HEADLESS!=='0'}); // Cập nhật browser bằng kết quả chromium.launch.
 page=await browser.newPage({viewport:{width:1500,height:1100}}); // Cập nhật page bằng kết quả browser.newPage.
 page.setDefaultTimeout(30000); // Gọi page.setDefaultTimeout để tiếp tục bước xử lý.
 await page.goto(cfg.finalProjectUrl,{waitUntil:'domcontentloaded',timeout:60000}); // Chờ hoàn tất: Gọi page.goto để tiếp tục bước xử lý.
 await page.waitForFunction(()=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith('sketch.ino')),null,{timeout:60000}); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
 const cloud=await readCloudFiles(page),known=JSON.parse(fs.readFileSync(path.join(root,'cloud-final.json'),'utf8')); // Khai báo cloud để lưu kết quả readCloudFiles; Khai báo known để lưu kết quả JSON.parse.
 assert.equal(page.url().split('?')[0],known.projectUrl);assert.deepEqual(cloud.map(({name,sha256})=>({name,sha256})),known.sourceFiles.map(({name,sha256})=>({name,sha256})),'Refuse local test edits if the saved Cloud files changed'); // Xác nhận 0 bằng projectUrl.
 report.cloudFilesBefore=cloud;report.checks.push('PASS correct FINAL project URL; saved Cloud hashes match baseline before any unsaved test edits'); // Cập nhật cloudFilesBefore bằng cloud.
 report.loadedFiles=await loadWorkspaceFiles(page);await start(); // Cập nhật loadedFiles bằng kết quả loadWorkspaceFiles.
 await until(async()=> (await serial()).includes('sensor=25.00C sensor_ok=true'),'healthy DS18B20 startup'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await setTemperature(45);await waitForQuiet('45C silent'); // Chờ hoàn tất: Cập nhật nhiệt ds1 sau khi xác minh phiên và giới hạn.
 report.checks.push('PASS 45C: buzzer is off'); // Lưu mục mới vào checks.
 marks=(await buzzerLines()).length; // Cập nhật marks bằng độ dài dữ liệu.
 await setTemperature(55);await waitForTone('TEMP_WARN',2000,'55C short warning tone',marks); // Chờ hoàn tất: Cập nhật nhiệt ds1 sau khi xác minh phiên và giới hạn.
 report.checks.push('PASS 55C: periodic short warning tone'); // Lưu mục mới vào checks.
 marks=(await buzzerLines()).length; // Cập nhật marks bằng độ dài dữ liệu.
 await setTemperature(60);await until(()=>hasData(60,'OVERHEAT'),'60C OVERHEAT latch'); // Chờ hoàn tất: Cập nhật nhiệt ds1 sau khi xác minh phiên và giới hạn.
 await waitForTone('OVERHEAT',2400,'60C overheat cadence',marks); // Chờ hoàn tất: Gọi waitForTone để tiếp tục bước xử lý.
 report.checks.push('PASS 60C: OVERHEAT and high-priority cadence'); // Lưu mục mới vào checks.
 marks=(await buzzerLines()).length; // Cập nhật marks bằng độ dài dữ liệu.
 await setTemperature(59);await until(()=>hasData(59,'OVERHEAT'),'59C latch stays active'); // Chờ hoàn tất: Cập nhật nhiệt ds1 sau khi xác minh phiên và giới hạn.
 await waitForTone('OVERHEAT',2400,'59C latched overheat cadence',marks); // Chờ hoàn tất: Gọi waitForTone để tiếp tục bước xử lý.
 report.checks.push('PASS 59C: OVERHEAT latch and buzzer continue'); // Lưu mục mới vào checks.
 marks=(await buzzerLines()).length; // Cập nhật marks bằng độ dài dữ liệu.
 await setTemperature(57);await until(()=>hasData(57,'AUTO'),'57C latch release'); // Chờ hoàn tất: Cập nhật nhiệt ds1 sau khi xác minh phiên và giới hạn.
 await waitForTone('TEMP_WARN',2000,'57C ordinary warning after latch release',marks); // Chờ hoàn tất: Gọi waitForTone để tiếp tục bước xử lý.
 await setTemperature(45); // Chờ hoàn tất: Cập nhật nhiệt ds1 sau khi xác minh phiên và giới hạn.
 await waitForQuiet('safe temperature silences buzzer'); // Chờ hoàn tất: Gọi waitForQuiet để tiếp tục bước xử lý.
 report.checks.push('PASS 57C: OVERHEAT latch releases; normal 50–<60C warning takes over, then 45C silences buzzer'); // Lưu mục mới vào checks.
 await page.screenshot({path:path.join(dir,'temperature-warning.png'),fullPage:true}); // Chờ hoàn tất: Gọi page.screenshot để tiếp tục bước xử lý.

 await stop(); // Chờ hoàn tất: Dừng đúng các tiến trình thuộc phiên hiện tại.
 const faultDiagram=JSON.parse(fs.readFileSync(path.join(root,'firmware/diagram.json'),'utf8')); // Khai báo faultDiagram để lưu kết quả JSON.parse.
 const sensorWires=faultDiagram.connections.filter(c=>c.some(p=>typeof p==='string'&&(p.startsWith('ds1:')||p.startsWith('pullup:')))); // Khai báo sensorWires để lưu kết quả faultDiagram.connections.filter.
 assert.equal(sensorWires.length,5);faultDiagram.connections=faultDiagram.connections.filter(c=>!c.some(p=>typeof p==='string'&&(p.startsWith('ds1:')||p.startsWith('pullup:')))); // Xác nhận độ dài dữ liệu bằng 5.
 await loadWorkspaceFiles(page,{overrides:{'diagram.json':JSON.stringify(faultDiagram,null,2)+'\n'}});await start();marks=0; // Chờ hoàn tất: Gọi loadWorkspaceFiles để tiếp tục bước xử lý.
 await until(async()=> (await serial()).includes('state=SENSOR_FAULT'),'SENSOR_FAULT state after disconnected DS18B20'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await waitForTone('SENSOR_FAULT',650,'SENSOR_FAULT first note',marks); // Chờ hoàn tất: Gọi waitForTone để tiếp tục bước xử lý.
 await waitForTone('SENSOR_FAULT',1300,'SENSOR_FAULT second note',marks); // Chờ hoàn tất: Gọi waitForTone để tiếp tục bước xử lý.
 report.sensorFaultSerial=(await serial()).split(/\r?\n/).filter(line=>line.includes('[BUZZER]')); // Cập nhật sensorFaultSerial bằng kết quả .filter.
 report.checks.push('PASS disconnected DS18B20: SENSOR_FAULT has its distinct two-note 650/1300Hz cadence'); // Lưu mục mới vào checks.

 await stop();await loadWorkspaceFiles(page);await start(); // Chờ hoàn tất: Dừng đúng các tiến trình thuộc phiên hiện tại.
 await until(async()=> (await serial()).includes('sensor=25.00C sensor_ok=true'),'healthy reboot after restoring sensor'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 const latest=(await serial()).split('=== CNC SMART COOLING ===').at(-1)||''; // Khai báo mẫu mới nhất để lưu kết quả .at hoặc chuỗi "".
 assert.ok(!latest.includes('pattern=SENSOR_FAULT tone=650Hz'),'healthy startup must not emit a false SENSOR_FAULT beep'); // Yêu cầu không có hoặc không đúng danh sách có chuỗi "pattern=SENSOR_FAULT tone=650Hz".
 assert.ok(!/Guru Meditation|panic'ed|Stack canary|watchdog got triggered|assert failed|Brownout/i.test(latest)); // Yêu cầu không có hoặc không đúng kết quả /Guru Meditation|panic'ed|Stack canary|watchdog got triggered|assert failed|Brownout/i.test.
 report.checks.push('PASS restored wiring and reboot: DS18B20 healthy, AUTO resumes, no startup fault beep or reset error'); // Lưu mục mới vào checks.
 report.serial=await serial();await page.screenshot({path:path.join(dir,'healthy-restart.png'),fullPage:true}); // Cập nhật serial bằng kết quả serial.
 report.result='PASS'; // Cập nhật kết quả xử lý bằng chuỗi "PASS".
}catch(e){report.result='INCOMPLETE';report.error=e.stack;process.exitCode=1;console.error(e.stack);if(page){report.body=(await page.locator('body').innerText().catch(()=>'' )).slice(-12000);await page.screenshot({path:path.join(dir,'failure.png'),fullPage:true}).catch(()=>{});}} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
finally{ // Tiếp tục: Gọi callback để tiếp tục bước xử lý.
 try{await stop();}catch(e){report.cleanupError=e.message;report.result='INCOMPLETE';process.exitCode=1;} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
 if(browser)await browser.close().catch(()=>{}); // Chỉ xử lý nhánh này khi browser.
 report.ended=new Date().toISOString();fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2)); // Cập nhật ended bằng kết quả .toISOString.
 console.log(JSON.stringify({...report,serial:report.serial?'captured':'not captured'},null,2)); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
}})(); // Hoàn tất các tham số của bước xử lý hiện tại.
