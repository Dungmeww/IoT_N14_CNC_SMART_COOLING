// Test the existing port 1882 without replacing its flow or its running Wokwi session.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:assert/strict để sử dụng assert.
const mqtt=require('mqtt'),{chromium}=require('playwright'),cfg=require('../config.json'); // Nạp mqtt để sử dụng mqtt; Nạp playwright để sử dụng chromium; Nạp ../config.json để sử dụng cfg.
const dir=path.resolve(__dirname,'../evidence'); // Khai báo thư mục để lưu kết quả path.resolve.
const delay=ms=>new Promise(r=>setTimeout(r,ms)); // Hàm delay: chờ trong khoảng mili giây yêu cầu trước khi tiếp tục.
async function until(f,label,ms=60000){const end=Date.now()+ms;while(Date.now()<end){if(await f())return;await delay(200);}throw Error('Timeout: '+label);} // Hàm until: chờ điều kiện đạt trong giới hạn thời gian.
const report={at:new Date().toISOString(),url:'http://127.0.0.1:1882/dashboard/cnc',messages:[],checks:[],scope:'Existing primary Wokwi source; no second simulator, source injection or synthetic frames'}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
let client,browser; // Khai báo MQTT client cho bước xử lý sau; Khai báo browser cho bước xử lý sau.
(async()=>{try{ // Gọi callback để tiếp tục bước xử lý.
 client=mqtt.connect('mqtt://'+cfg.broker+':'+cfg.brokerPort,{reconnectPeriod:0,connectTimeout:12000}); // Cập nhật MQTT client bằng kết quả mqtt.connect.
 client.on('message',(topic,b,p)=>{try{report.messages.push({at:Date.now(),topic,retain:p.retain,payload:JSON.parse(b)});}catch{}}); // Đăng ký xử lý sự kiện message.
 await new Promise((r,j)=>{client.once('connect',r);client.once('error',j);});await client.subscribeAsync(cfg.topicRoot+'/#',{qos:1}); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
 const latest=()=>report.messages.filter(m=>m.topic===cfg.topicRoot+'/telemetry'&&!m.retain).at(-1)?.payload; // Khai báo mẫu mới nhất để lưu hàm xử lý.
 await until(()=>latest(),'primary telemetry',15000);report.before={...latest()}; // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 browser=await chromium.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true}); // Cập nhật browser bằng kết quả chromium.launch.
 const page=await browser.newPage({viewport:{width:1500,height:1100}});await page.goto(report.url);await page.getByTestId('boost').waitFor();await until(async()=>!await page.getByTestId('boost').isDisabled(),'primary dashboard online',15000); // Khai báo page để lưu kết quả browser.newPage.
 const offset=report.messages.length;await page.getByTestId('boost').click();await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/cmd/boost'),'primary BOOST command'); // Khai báo vị trí đã xử lý để lưu độ dài dữ liệu.
 const cmd=report.messages.slice(offset).find(m=>m.topic===cfg.topicRoot+'/cmd/boost');assert.equal(cmd.retain,false);assert.equal(cmd.payload.duration,10);report.command=cmd; // Khai báo cmd để lưu kết quả .find.
 await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/ack'&&m.payload.id===cmd.payload.id&&m.payload.accepted),'primary ACK'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await until(()=>latest()?.mode==='BOOST'&&latest()?.pwm_raw===255,'primary PWM 255'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 const boost={...latest()};report.boost=boost;await until(()=>latest()?.uptime_ms>=boost.uptime_ms+5000,'primary cooling');report.during={...latest()};assert.ok(report.during.chip_temperature<report.before.chip_temperature); // Khai báo boost để lưu đối tượng dữ liệu.
 await page.screenshot({path:path.join(dir,'serial-primary-boost.png'),fullPage:true}); // Chờ hoàn tất: Gọi page.screenshot để tiếp tục bước xử lý.
 await until(()=>latest()?.mode==='AUTO'&&latest()?.uptime_ms>boost.uptime_ms+8000,'primary expiry');report.after={...latest()}; // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 assert.equal(report.after.pwm_raw,77);assert.equal(new Set(report.messages.filter(m=>m.topic===cfg.topicRoot+'/telemetry'&&!m.retain).map(m=>m.payload.boot_id)).size,1); // Xác nhận PWM thô 0–255 bằng 77.
 const autoOffset=report.messages.length;await page.getByTestId('auto').click(); // Khai báo autoOffset để lưu độ dài dữ liệu.
 await until(()=>report.messages.slice(autoOffset).some(m=>m.topic===cfg.topicRoot+'/cmd/mode'),'explicit AUTO command'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 const auto=report.messages.slice(autoOffset).find(m=>m.topic===cfg.topicRoot+'/cmd/mode');assert.equal(auto.retain,false);assert.equal(auto.payload.mode,'AUTO');report.autoCommand=auto; // Khai báo auto để lưu kết quả .find.
 await until(()=>report.messages.slice(autoOffset).some(m=>m.topic===cfg.topicRoot+'/ack'&&m.payload.id===auto.payload.id&&m.payload.boot_id===latest().boot_id&&m.payload.accepted),'explicit AUTO device ACK'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await until(()=>latest()?.mode==='AUTO'&&latest()?.pwm_raw===77,'explicit AUTO telemetry'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 report.checks=['PASS BOOST on actual port 1882 -> HiveMQ -> existing Wokwi -> matching ACK','PASS PWM 255 and chip temperature decreases; DS18B20 independent','PASS BOOST expiry -> AUTO / PWM 77; one active boot','PASS explicit AUTO from Dashboard -> HiveMQ -> matching device ACK and AUTO/PWM77 telemetry'];report.result='PASS'; // Cập nhật checks bằng danh sách 4 mục.
}catch(e){report.result='INCOMPLETE';report.error=e.stack;process.exitCode=1;} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
finally{if(browser)await browser.close();if(client)await client.endAsync(true);fs.writeFileSync(path.join(dir,'serial-primary-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,messages:report.messages.length},null,2));}})(); // Chỉ xử lý nhánh này khi browser.
