// Opens an interactive Wokwi session with the workspace sketch. Does not click Save.
const fs=require('node:fs'),path=require('node:path'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path.
const {chromium}=require('playwright'),mqtt=require('mqtt'); // Nạp playwright để sử dụng chromium; Nạp mqtt để sử dụng mqtt.
const {loadWorkspaceFiles,readCloudFiles,verifySerial}=require('./session-files.cjs'); // Nạp ./session-files.cjs để sử dụng loadWorkspaceFiles, readCloudFiles, verifySerial.
const {buildFirmware}=require('./build-firmware.cjs'); // Nạp ./build-firmware.cjs để sử dụng buildFirmware.
const {attachDs18b20Bridge}=require('./ds18b20-boost.cjs'); // Nạp ./ds18b20-boost.cjs để sử dụng attachDs18b20Bridge.
const {acquire,checkOtherSimulator}=require('./ownership.cjs'); // Nạp ./ownership.cjs để sử dụng acquire, checkOtherSimulator.
const {preparePreview}=require('./preview-policy.cjs'); // Nạp ./preview-policy.cjs để sử dụng preparePreview.
const {waitForMqtt}=require('./mqtt-ready.cjs'); // Nạp ./mqtt-ready.cjs để sử dụng waitForMqtt.
const cfg=require('../config.json'),root=path.resolve(__dirname,'..'); // Nạp ../config.json để sử dụng cfg.
const delay=ms=>new Promise(r=>setTimeout(r,ms)); // Hàm delay: chờ trong khoảng mili giây yêu cầu trước khi tiếp tục.
const assertOpen=()=>{if(closing)throw Error('Startup cancelled');}; // Khai báo assertOpen để lưu hàm xử lý.
let browser,client,page,bridge,release,closing=false,statusTimer,verifiedBoot; // Khai báo browser cho bước xử lý sau; Khai báo MQTT client cho bước xử lý sau; Khai báo page cho bước xử lý sau; Khai báo bridge cho bước xử lý sau; Khai báo hàm trả khóa sở hữu cho bước xử lý sau; Khai báo cờ đang dừng để lưu…
async function close(){ // Hàm close: xử lý close trong mô-đun hiện tại.
 if(closing)return;closing=true; // Chỉ xử lý nhánh này khi cờ đang dừng.
 clearInterval(statusTimer);bridge?.dispose(); // Hủy bộ hẹn giờ không còn cần dùng.
 if(page&&!page.isClosed())await page.getByRole('button',{name:'Stop the simulation',exact:true}).click({timeout:3000}).catch(()=>{}); // Chỉ xử lý nhánh này khi page và không có hoặc không đúng kết quả page.isClosed.
 if(browser)await browser.close().catch(()=>{}); // Chỉ xử lý nhánh này khi browser.
 if(client)await new Promise(r=>client.end(true,r)); // Chỉ xử lý nhánh này khi MQTT client.
 release?.(); // Gọi release để tiếp tục bước xử lý.
 if(process.connected)process.disconnect(); // Chỉ xử lý nhánh này khi cờ đã kết nối.
} // Kết thúc hàm close.
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>close()); // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
process.on('message',message=>{if(message==='shutdown')close();}); // Đăng ký xử lý sự kiện message.
(async()=>{try{ // Gọi callback để tiếp tục bước xử lý.
 release=acquire('wokwi-session'); // Cập nhật hàm trả khóa sở hữu bằng kết quả giữ khóa sở hữu để ngăn mở phiên trùng.
 buildFirmware(); // Ghép firmware theo cấu hình và profile được chọn.
 await checkOtherSimulator();assertOpen(); // Chờ hoàn tất: Gọi checkOtherSimulator để tiếp tục bước xử lý.
 client=mqtt.connect(`mqtt://${cfg.broker}:${cfg.brokerPort}`,{clientId:'cnc-wokwi-open-'+Date.now(),reconnectPeriod:1000,connectTimeout:12000}); // Cập nhật MQTT client bằng kết quả mqtt.connect.
 let active=false;client.on('message',(t,b,p)=>{if(t===cfg.topicRoot+'/telemetry'&&!p.retain){try{const d=JSON.parse(b);if(d.device_id===cfg.deviceId&&d.schema===1)active=true; // Khai báo active để lưu sai.
  if(verifiedBoot&&d.boot_id===verifiedBoot&&d.device_id===cfg.deviceId&&d.source==='WOKWI'&&d.firmware_revision==='ds-loop-v1')fs.writeFileSync(path.join(root,'runtime/last-telemetry.json'),JSON.stringify({received_at:Date.now(),retain:false,payload:d})); // Chỉ xử lý nhánh này khi verifiedBoot và mã Boot bằng verifiedBoot và mã thiết bị bằng mã thiết bị và mã nguồn hoặc nguồn dữ liệu bằng chuỗi "WOKWI" và phiên bản firmware bằng chuỗi "ds-loop-v1".
 }catch{}}}); // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
 client.on('error',e=>console.error('MQTT:',e.message)); // Đăng ký xử lý sự kiện error.
 console.log('MQTT_PREFLIGHT: waiting up to 60 seconds for HiveMQ; transient errors retry on this same client.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
 await waitForMqtt(client);assertOpen(); // Chờ hoàn tất: Gọi waitForMqtt để tiếp tục bước xử lý.
 await new Promise((r,j)=>client.subscribe(cfg.topicRoot+'/telemetry',e=>e?j(e):r())); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
 await delay(3000);assertOpen();if(active)throw Error('Đang có Wokwi phát telemetry trên topic này. Dừng phiên cũ trước; không tạo nguồn thứ hai.'); // Chờ hoàn tất: Chờ theo khoảng thời gian đã chỉ định.
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:process.env.WOKWI_HEADLESS==='1'}); // Cập nhật browser bằng kết quả chromium.launch.
 assertOpen(); // Gọi assertOpen để tiếp tục bước xử lý.
 browser.on('disconnected',()=>{browser=null;close();}); // Đăng ký xử lý sự kiện disconnected.
 // Interactive layout must follow the real Chrome window. A forced 1000px
 // viewport can place Serial Monitor below the user's visible screen.
 page=await browser.newPage({viewport:process.env.WOKWI_HEADLESS==='1'?{width:1500,height:1000}:null}); // Cập nhật page bằng kết quả browser.newPage.
 await page.goto(cfg.projectUrl,{waitUntil:'domcontentloaded',timeout:45000});assertOpen(); // Chờ hoàn tất: Gọi page.goto để tiếp tục bước xử lý.
 await page.waitForFunction(()=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith('sketch.ino'))); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
 const upgraded=fs.readFileSync(path.join(root,'firmware/sketch.ino'),'utf8'); // Khai báo upgraded để lưu kết quả fs.readFileSync.
 const cloudFiles=await readCloudFiles(page,{includeContent:true}); // Khai báo cloudFiles để lưu kết quả readCloudFiles.
 const preflight=preparePreview({root,projectUrl:page.url().split(/[?#]/)[0]})(cloudFiles); // Khai báo preflight để lưu kết quả hàm xử lý.
 console.log('CLOUD_PREFLIGHT: '+preflight.approvedBy+'; exact Cloud backup: '+preflight.backup); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
 const manual=process.argv.includes('--manual'); // Khai báo manual để lưu danh sách có chuỗi "--manual".
 const loaded=await loadWorkspaceFiles(page,{overrides:manual?{'sketch.ino':upgraded.replace('bool sensorDriveModel=true;','bool sensorDriveModel=false;')}: {}}); // Khai báo loaded để lưu kết quả loadWorkspaceFiles.
 const evidence=path.join(root,'evidence');fs.mkdirSync(evidence,{recursive:true}); // Khai báo bằng chứng kiểm thử để lưu kết quả path.join.
 // Bridge mirrors only the firmware model into the actual DS18B20 UI control.
 fs.writeFileSync(path.join(evidence,'last-open-files.json'),JSON.stringify({at:new Date().toISOString(),owners:{launcher:process.ppid,wokwi:process.pid,nodeRed:JSON.parse(fs.readFileSync(path.join(root,'runtime/node-red.lock'))).pid},url:page.url(),files:loaded,saved:false,cloudPreflight:preflight,sensorControl:manual?'MANUAL':'MODEL_VIA_DS18B20_UI'},null,2)); // Ghi dữ liệu vào tệp đã chọn.
 assertOpen(); // Gọi assertOpen để tiếp tục bước xử lý.
 await page.getByRole('button',{name:'Start the simulation',exact:true}).click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
 console.log(`Đã mở Wokwi tương tác và Start phiên dùng sketch nâng cấp.\nChưa lưu lên tài khoản Wokwi. Source chuẩn ở wokwi-cooling/firmware/sketch.ino.\nDashboard: http://127.0.0.1:${process.env.WOKWI_RED_PORT||cfg.nodeRedPort}/dashboard/cnc\nGiữ terminal/cửa sổ Wokwi mở. Ctrl+C để dừng phiên này.`); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
 console.log('Đã nạp và đối chiếu SHA256 đủ sketch.ino, diagram.json, libraries.txt. Đang chờ Serial Monitor...'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
 const serial=await verifySerial(page);assertOpen(); // Khai báo serial để lưu kết quả verifySerial.
 verifiedBoot=[...serial.text.matchAll(/\[BOOT\] id=([\w-]+)/g)].at(-1)?.[1]; // Cập nhật verifiedBoot bằng 1.
 const logDir=path.join(root,'logs');fs.mkdirSync(logDir,{recursive:true}); // Khai báo logDir để lưu kết quả path.join.
 const bridgeEvents=[]; // Khai báo bridgeEvents để lưu danh sách 0 mục.
 bridge=await attachDs18b20Bridge(page,client,{...cfg,onEvent:e=>{ // Cập nhật bridge bằng kết quả attachDs18b20Bridge.
  bridgeEvents.push(e);if(bridgeEvents.length>12000)bridgeEvents.shift(); // Lưu mục mới vào bridgeEvents.
  console.log('[BRIDGE]',JSON.stringify(e)); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
  try{fs.appendFileSync(path.join(logDir,'bridge.jsonl'),JSON.stringify(e)+'\n');}catch(err){console.error('Bridge log:',err.message);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
 }}); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 statusTimer=setInterval(async()=>{ // Cập nhật statusTimer bằng kết quả setInterval.
  if(closing)return; // Chỉ xử lý nhánh này khi cờ đang dừng.
  const state={...bridge.state,at:Date.now()}; // Khai báo trạng thái để lưu đối tượng dữ liệu.
  try{fs.writeFileSync(path.join(root,'runtime/bridge-state.json'),JSON.stringify(state));}catch(e){console.error(e.message);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  if(page&&!page.isClosed())await page.evaluate(s=>{let b=document.getElementById('cnc-bridge-badge');if(!b){b=document.createElement('div');b.id='cnc-bridge-badge';b.style.cssText='position:fixed;bottom:8px;right:8px;z-index:9999;background:#e7f5f3;color:#173849;padding:10px;border:1px solid #168889;font:12px Segoe UI;pointer-events:none';document.body.append(b);}b.textContent='DS18B20 '+s.mode+' | '+s.reason;},state).catch(()=>{}); // Chỉ xử lý nhánh này khi page và không có hoặc không đúng kết quả page.isClosed.
 },1000); // Cung cấp 1000 cho cấu hình hoặc phép kiểm.
 fs.writeFileSync(path.join(evidence,'last-open-serial.json'),JSON.stringify({at:new Date().toISOString(),...serial},null,2)); // Ghi dữ liệu vào tệp đã chọn.
 await page.screenshot({path:path.join(evidence,'last-open-serial.png'),fullPage:true}); // Chờ hoàn tất: Gọi page.screenshot để tiếp tục bước xử lý.
 console.log('WOKWI_READY: ds-loop-v1 loaded; bridge attached. Switch MODEL/MANUAL in dashboard. No cloud save.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
 console.log('ĐÃ KIỂM CHỨNG: Serial Monitor hiển thị và [DATA] đang cập nhật.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
 if(process.argv.some(a=>['--acceptance','--acceptance-stale','--acceptance-stability'].includes(a)))await require('./acceptance-live.cjs').runAcceptance({page,client,cfg,bridge,bridgeEvents,root,startupSerial:serial,isClosing:()=>closing}); // Chỉ xử lý nhánh này khi kết quả process.argv.some.
}catch(e){console.error(e.message);process.exitCode=1;if(closing){if(browser)await browser.close().catch(()=>{});client?.end(true);release?.();}else await close();}})(); // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
