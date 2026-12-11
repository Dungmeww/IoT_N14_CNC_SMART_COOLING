// Real existing Wokwi project, unmodified firmware. No synthetic MQTT publishes.
const {chromium}=require('playwright'),mqtt=require('mqtt'),fs=require('fs'),assert=require('assert/strict'); // Nạp playwright để sử dụng chromium; Nạp mqtt để sử dụng mqtt; Nạp fs để sử dụng fs; Nạp assert/strict để sử dụng assert.
const ROOT='n14/cnc/476196575269685249',report={source:'REAL Wokwi simulation + public HiveMQ + Node-RED + Chrome',started:new Date().toISOString(),checks:[],messages:[]}; // Khai báo ROOT để lưu chuỗi "n14/cnc/476196575269685249"; Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
const delay=ms=>new Promise(r=>setTimeout(r,ms)); // Hàm delay: chờ trong khoảng mili giây yêu cầu trước khi tiếp tục.
async function until(fn,label,ms=30000){const end=Date.now()+ms;let next=Date.now()+15000;while(Date.now()<end){if(await fn())return;if(Date.now()>next){console.log('Still waiting: '+label);next=Date.now()+15000;}await delay(250)}throw Error('Timeout: '+label);} // Hàm until: chờ điều kiện đạt trong giới hạn thời gian.
(async()=>{let browser,client,wokwi,dash;try{ // Gọi callback để tiếp tục bước xử lý.
 client=mqtt.connect('mqtt://broker.hivemq.com:1883',{clientId:'n14-evidence-'+require('crypto').randomBytes(6).toString('hex'),reconnectPeriod:0,connectTimeout:12000}); // Cập nhật MQTT client bằng kết quả mqtt.connect.
 await new Promise((r,j)=>{client.once('connect',r);client.once('error',j)}); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
 await new Promise((r,j)=>client.subscribe([ROOT+'/telemetry',ROOT+'/ack',ROOT+'/status',ROOT+'/cmd/#'],{qos:1},e=>e?j(e):r())); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
 client.on('message',(topic,p,packet)=>{try{report.messages.push({time:new Date().toISOString(),topic,retain:packet.retain,payload:JSON.parse(p)})}catch{}}); // Đăng ký xử lý sự kiện message.
 browser=await chromium.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true}); // Cập nhật browser bằng kết quả chromium.launch.
 wokwi=await browser.newPage({viewport:{width:1500,height:1100}}); // Cập nhật wokwi bằng kết quả browser.newPage.
 await wokwi.goto('https://wokwi.com/projects/477576818528089089',{waitUntil:'domcontentloaded',timeout:45000}); // Chờ hoàn tất: Gọi wokwi.goto để tiếp tục bước xử lý.
 await wokwi.getByRole('button',{name:'Start the simulation',exact:true}).click();console.log('Started original Wokwi project; waiting for live telemetry (up to 300 seconds)'); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
 await until(()=>report.messages.some(m=>m.topic===ROOT+'/telemetry'&&!m.retain),'real telemetry',300000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 report.checks.push('PASS real Wokwi emitted live telemetry via public HiveMQ'); // Lưu mục mới vào checks.
 dash=await browser.newPage({viewport:{width:1400,height:1100}});await dash.goto('http://127.0.0.1:1880/dashboard/cnc');await dash.getByTestId('boost').waitFor(); // Cập nhật dash bằng kết quả browser.newPage.
 await until(async()=>!await dash.getByTestId('boost').isDisabled(),'real dashboard online'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 report.checks.push('PASS real telemetry -> dashboard online'); // Lưu mục mới vào checks.
 const baseline=report.messages.filter(m=>m.topic===ROOT+'/telemetry').at(-1).payload;report.baseline=baseline; // Khai báo baseline để lưu nội dung bản tin.
 const offset=report.messages.length;await dash.getByTestId('boost').click(); // Khai báo vị trí đã xử lý để lưu độ dài dữ liệu.
 await until(()=>report.messages.slice(offset).some(m=>m.topic===ROOT+'/cmd/boost'),'BOOST command observed'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 const cmd=report.messages.slice(offset).find(m=>m.topic===ROOT+'/cmd/boost');report.boost=cmd; // Khai báo cmd để lưu kết quả .find.
 assert.deepEqual(cmd.payload,{id:cmd.payload.id,device_id:'n14-cnc-01',command:'BOOST',duration:10});assert.equal(cmd.retain,false); // Đối chiếu toàn bộ cấu trúc nội dung bản tin với đối tượng dữ liệu.
 await until(()=>report.messages.slice(offset).some(m=>m.topic===ROOT+'/ack'&&m.payload.id===cmd.payload.id&&m.payload.accepted&&!m.payload.duplicate),'correlated real ACK'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await until(()=>report.messages.slice(offset).some(m=>m.topic===ROOT+'/telemetry'&&m.payload.mode==='BOOST'&&m.payload.pwm_raw===255),'real BOOST PWM'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 report.checks.push('PASS dashboard BOOST -> correct non-retained command -> real matching accepted ACK -> telemetry BOOST / PWM 255'); // Lưu mục mới vào checks.
 await until(()=>dash.getByText('ĐƯỢC CHẤP NHẬN',{exact:true}).count(),'ACK displayed'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await dash.screenshot({path:'evidence/dashboard-wokwi-boost.png',fullPage:true}); // Chờ hoàn tất: Gọi dash.screenshot để tiếp tục bước xử lý.
 // Allow firmware to finish its ten-second BOOST before testing AUTO explicitly.
 await delay(11000);await until(()=>report.messages.filter(m=>m.topic===ROOT+'/telemetry').at(-1)?.payload.mode==='AUTO','BOOST expires'); // Chờ hoàn tất: Chờ theo khoảng thời gian đã chỉ định.
 assert.ok(report.messages.filter(m=>m.topic===ROOT+'/telemetry').at(-1).payload.pwm_raw<255);report.checks.push('PASS firmware BOOST expires and PWM returns below 255 at normal temperature'); // Yêu cầu PWM thô 0–255 nhỏ hơn 255.
 const autoOffset=report.messages.length;await dash.getByTestId('auto').click(); // Khai báo autoOffset để lưu độ dài dữ liệu.
 await until(()=>report.messages.slice(autoOffset).some(m=>m.topic===ROOT+'/cmd/mode'),'AUTO command observed'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 const auto=report.messages.slice(autoOffset).find(m=>m.topic===ROOT+'/cmd/mode');assert.deepEqual(auto.payload,{id:auto.payload.id,device_id:'n14-cnc-01',mode:'AUTO'});assert.notEqual(auto.payload.id,cmd.payload.id);assert.equal(auto.retain,false); // Khai báo auto để lưu kết quả .find.
 await until(()=>report.messages.slice(autoOffset).some(m=>m.topic===ROOT+'/ack'&&m.payload.id===auto.payload.id&&m.payload.accepted),'AUTO ACK');report.checks.push('PASS dashboard AUTO -> new ID, correct topic/payload -> real accepted ACK'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 await wokwi.screenshot({path:'evidence/wokwi-running.png',fullPage:true});report.result='PASS'; // Chờ hoàn tất: Gọi wokwi.screenshot để tiếp tục bước xử lý.
 }catch(e){report.result='INCOMPLETE';report.error=e.stack;process.exitCode=1;console.error(e.stack);if(wokwi){report.wokwiText=(await wokwi.locator('body').innerText().catch(()=>'' )).slice(-14000);await wokwi.screenshot({path:'evidence/wokwi-blocked.png',fullPage:true}).catch(()=>{});}} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
 finally{if(wokwi){const stop=wokwi.getByRole('button',{name:'Stop the simulation',exact:true});if(await stop.count())await stop.click().catch(()=>{});}if(dash){await delay(6500);report.offlineAfterStop=await dash.getByTestId('boost').isDisabled().catch(()=>null);if(report.offlineAfterStop)report.checks.push('PASS stopping real simulation disables controls');await dash.screenshot({path:'evidence/dashboard-wokwi-offline.png',fullPage:true}).catch(()=>{});}if(browser)await browser.close();if(client)await new Promise(r=>client.end(true,r));report.ended=new Date().toISOString();fs.writeFileSync('evidence/wokwi-live-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({...report,messages:'see evidence/wokwi-live-report.json'},null,2));} // Chỉ xử lý nhánh này khi wokwi.
})(); // Hoàn tất các tham số của bước xử lý hiện tại.
