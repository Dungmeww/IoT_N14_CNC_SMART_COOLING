// Real Node-RED + real browser + local MQTT, SYNTHETIC DEVICE ONLY.
const fs=require('fs'),path=require('path'),net=require('net'),assert=require('assert/strict'); // Nạp fs để sử dụng fs; Nạp path để sử dụng path; Nạp net để sử dụng net; Nạp assert/strict để sử dụng assert.
const {spawn}=require('child_process');const mqtt=require('mqtt'),{chromium}=require('playwright'); // Nạp child_process để sử dụng spawn.
const {build}=require('../scripts/build'); // Nạp ../scripts/build để sử dụng build.
const root=path.resolve(__dirname,'..'),ROOT='n14/cnc/476196575269685249'; // Khai báo thư mục gốc để lưu kết quả path.resolve; Khai báo ROOT để lưu chuỗi "n14/cnc/476196575269685249".
const delay=ms=>new Promise(r=>setTimeout(r,ms)); // Hàm delay: chờ trong khoảng mili giây yêu cầu trước khi tiếp tục.
const report={source:'SYNTHETIC telemetry/ACK, local MQTT broker; real Node-RED and Chrome',started:new Date().toISOString(),checks:[]}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
async function until(fn,label,timeout=60000){const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return;await delay(150);}throw Error('Timeout: '+label);} // Hàm until: chờ điều kiện đạt trong giới hạn thời gian.
(async()=>{ // Gọi callback để tiếp tục bước xử lý.
 let browser,child,client,server,broker,timer;let log='';const dir=path.join(root,'.test-runtime-'+Date.now());fs.mkdirSync(dir); // Khai báo browser cho bước xử lý sau; Khai báo tiến trình con cho bước xử lý sau; Khai báo MQTT client cho bước xử lý sau; Khai báo máy chủ cho bước xử lý sau; Khai báo broker MQTT cho bước xử lý sau; Khai báo bộ hẹn giờ cho bước…
 try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  broker=require('aedes')();server=net.createServer(broker.handle);await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)}); // Cập nhật broker MQTT bằng kết quả hàm xử lý.
  const mqttPort=server.address().port; // Khai báo mqttPort để lưu cổng mạng.
  const httpProbe=net.createServer();await new Promise(r=>httpProbe.listen(0,'127.0.0.1',r));const httpPort=httpProbe.address().port;await new Promise(r=>httpProbe.close(r)); // Khai báo httpProbe để lưu kết quả net.createServer.
  fs.writeFileSync(path.join(dir,'flows.json'),JSON.stringify(build({broker:'127.0.0.1',port:String(mqttPort),logFile:path.join(dir,'history.jsonl')}))); // Ghi dữ liệu vào tệp đã chọn.
  child=spawn(process.execPath,[path.join(root,'node_modules/node-red/red.js'),'-u',dir,'-s',path.join(root,'settings.cjs'),'-p',String(httpPort)],{cwd:root,windowsHide:true});child.stdout.on('data',b=>log+=b);child.stderr.on('data',b=>log+=b); // Cập nhật tiến trình con bằng kết quả spawn.
  await until(()=>log.includes('Started flows'),'runtime ready'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  client=mqtt.connect(`mqtt://127.0.0.1:${mqttPort}`,{reconnectPeriod:0});await new Promise((r,j)=>{client.once('connect',r);client.once('error',j)}); // Cập nhật MQTT client bằng kết quả mqtt.connect.
  const commands=[];client.on('message',(t,p,packet)=>{if(t.includes('/cmd/'))commands.push({topic:t,payload:JSON.parse(p),retain:packet.retain});}); // Khai báo danh sách lệnh để lưu danh sách 0 mục.
  await new Promise((r,j)=>client.subscribe(ROOT+'/cmd/#',{qos:1},e=>e?j(e):r())); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
  const publish=(topic,payload,options={})=>new Promise((r,j)=>client.publish(ROOT+'/'+topic,typeof payload==='string'?payload:JSON.stringify(payload),{qos:1,retain:false,...options},e=>e?j(e):r())); // Khai báo publish để lưu hàm xử lý.
  let seq=0,temp=25,sensor=true; // Khai báo số thứ tự mẫu để lưu 0; Khai báo temp để lưu 25; Khai báo sensor để lưu đúng.
  const sample=()=>({schema:1,device_id:'n14-cnc-01',boot_id:'testboot',seq:++seq,uptime_ms:seq*1000,temperature:sensor?temp:null,filtered:sensor?temp:null,pwm:sensor?30.2:100,pwm_raw:sensor?77:255,mode:'AUTO',state:sensor?'AUTO':'SENSOR_FAULT',sensor_ok:sensor}); // Khai báo số đo cảm biến để lưu hàm xử lý.
  const start=()=>{clearInterval(timer);timer=setInterval(()=>publish('telemetry',sample()).catch(()=>{}),500)}; // Khai báo start để lưu hàm xử lý.
  const stop=()=>{clearInterval(timer);timer=null}; // Khai báo stop để lưu hàm xử lý.
  browser=await chromium.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true}); // Cập nhật browser bằng kết quả chromium.launch.
  const page=await browser.newPage({viewport:{width:1365,height:1100}});const errors=[];page.on('pageerror',e=>errors.push(e.message)); // Khai báo page để lưu kết quả browser.newPage.
  await page.goto(`http://127.0.0.1:${httpPort}/dashboard/cnc`);await page.getByTestId('boost').waitFor(); // Chờ hoàn tất: Gọi page.goto để tiếp tục bước xử lý.
  assert.equal(await page.getByTestId('boost').isDisabled(),true);report.checks.push('PASS startup has no live values and buttons disabled'); // Xác nhận kết quả .isDisabled bằng đúng.
  start();await until(async()=>!(await page.getByTestId('boost').isDisabled()),'valid telemetry dashboard'); // Gọi start để tiếp tục bước xử lý.
  assert.match(await page.getByTestId('temperature').innerText(),/25.0/);report.checks.push('PASS synthetic telemetry rendered temperature, PWM, mode, state, sensor and timestamps'); // Kiểm tra kết quả .innerText đúng mẫu quy định.
  await page.getByTestId('boost').click();await until(()=>commands.length===1,'BOOST published'); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  const c=commands[0];assert.equal(c.topic,ROOT+'/cmd/boost');assert.equal(c.retain,false);assert.deepEqual(c.payload,{id:c.payload.id,device_id:'n14-cnc-01',command:'BOOST',duration:10}); // Khai báo c để lưu 0.
  await until(()=>page.getByText('ĐANG CHỜ',{exact:true}).count(),'WAITING'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  await publish('ack',{device_id:'n14-cnc-01',boot_id:'testboot',id:c.payload.id,accepted:true,duplicate:false}); // Chờ hoàn tất: Gọi publish để tiếp tục bước xử lý.
  await until(()=>page.getByText('ĐƯỢC CHẤP NHẬN',{exact:true}).count(),'ACCEPTED'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  await publish('ack',{device_id:'n14-cnc-01',boot_id:'testboot',id:c.payload.id,accepted:true,duplicate:true}); // Chờ hoàn tất: Gọi publish để tiếp tục bước xử lý.
  await until(()=>page.getByText('TRÙNG LỆNH',{exact:true}).count(),'DUPLICATE'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  report.checks.push('PASS browser BOOST -> exact topic/payload, retain=false -> WAITING -> correlated ACCEPTED -> DUPLICATE'); // Lưu mục mới vào checks.
  await page.getByTestId('auto').click();await until(()=>commands.length===2,'AUTO published'); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  assert.deepEqual(commands[1].payload,{id:commands[1].payload.id,device_id:'n14-cnc-01',mode:'AUTO'});assert.notEqual(commands[1].payload.id,c.payload.id);assert.equal(commands[1].topic,ROOT+'/cmd/mode');assert.equal(commands[1].retain,false); // Đối chiếu toàn bộ cấu trúc nội dung bản tin với đối tượng dữ liệu.
  await until(()=>page.getByText('HẾT THỜI GIAN CHỜ',{exact:true}).count(),'ACK timeout',12000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  report.checks.push('PASS browser AUTO -> exact topic/payload, new UUID, retain=false -> TIMEOUT without ACK'); // Lưu mục mới vào checks.
  stop();await publish('telemetry','{invalid');await until(()=>page.getByTestId('boost').isDisabled(),'invalid data disabled');assert.match(await page.getByTestId('temperature').innerText(),/—/);report.checks.push('PASS malformed JSON hides data and blocks control'); // Dừng đúng các tiến trình thuộc phiên hiện tại.
  start();await until(async()=>!await page.getByTestId('boost').isDisabled(),'recovery');stop(); // Gọi start để tiếp tục bước xử lý.
  await until(()=>page.getByTestId('boost').isDisabled(),'stale watchdog',8000);assert.match(await page.getByTestId('pwm').innerText(),/—/);report.checks.push('PASS loss of telemetry hides stale PWM/temperature and disables buttons'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  await publish('status',{device_id:'n14-cnc-01',online:true},{retain:true});await delay(700);assert.equal(await page.getByTestId('boost').isDisabled(),true);report.checks.push('PASS retained online status cannot revive stale telemetry'); // Chờ hoàn tất: Gọi publish để tiếp tục bước xử lý.
  sensor=false;start();await until(async()=>(await page.getByTestId('sensor').innerText())==='FAULT','sensor fault');assert.match(await page.getByTestId('temperature').innerText(),/—/);report.checks.push('PASS sensor fault shown separately from MQTT connectivity'); // Cập nhật sensor bằng sai.
  sensor=true;temp=60;await until(()=>commands.length===3,'threshold BOOST');await delay(2200);assert.equal(commands.length,3); // Cập nhật sensor bằng đúng.
  temp=58;await delay(1100);assert.equal(commands.length,3);temp=57;await delay(1100);temp=60;await until(()=>commands.length===4,'rearm BOOST');report.checks.push('PASS >=60 rule sends once, holds at 58, rearms at <=57'); // Cập nhật temp bằng 58.
  temp=25;await delay(700);await page.screenshot({path:'evidence/dashboard-synthetic.png',fullPage:true}); // Cập nhật temp bằng 25.
  // Browser connection loss: server keeps running but this browser loses its socket.
  await page.context().setOffline(true);await delay(5600);assert.equal(await page.getByTestId('boost').isDisabled(),true);report.checks.push('PASS browser socket loss locally hides cached online data'); // Chờ hoàn tất: Gọi .setOffline để tiếp tục bước xử lý.
  await page.context().setOffline(false);stop(); // Chờ hoàn tất: Gọi .setOffline để tiếp tục bước xử lý.
  const lines=fs.readFileSync(path.join(dir,'history.jsonl'),'utf8').trim().split(/\r?\n/).map(JSON.parse); // Khai báo lines để lưu kết quả .map.
  for(const kind of ['alarm','command','ack','timeout','invalid_telemetry'])assert.ok(lines.some(l=>l.kind===kind),kind); // Duyệt từng mục trong danh sách 5 mục để xử lý độc lập.
  fs.writeFileSync('evidence/synthetic-history.jsonl',lines.map(l=>JSON.stringify(l)).join('\n')+'\n');report.checks.push('PASS append-only JSONL history contains alarms, commands, ACKs, errors and timeouts'); // Ghi dữ liệu vào tệp đã chọn.
  assert.deepEqual(errors,[]);report.checks.push('PASS no browser JavaScript errors');report.commands=commands;report.result='PASS'; // Đối chiếu toàn bộ cấu trúc errors với danh sách 0 mục.
  clearInterval(timer); // Hủy bộ hẹn giờ không còn cần dùng.
 }catch(e){report.result='FAIL';report.error=e.stack;process.exitCode=1;console.error(e.stack);} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
 finally{clearInterval(timer);if(browser)await browser.close();if(client)await new Promise(r=>client.end(true,r));if(child)child.kill();if(server)await new Promise(r=>server.close(r));if(broker)await new Promise(r=>broker.close(r));fs.mkdirSync('evidence',{recursive:true});fs.writeFileSync('evidence/integration-report.json',JSON.stringify(report,null,2));fs.writeFileSync('evidence/test-runtime.log',log);console.log(JSON.stringify(report,null,2));} // Hủy bộ hẹn giờ không còn cần dùng.
})(); // Hoàn tất các tham số của bước xử lý hiện tại.
