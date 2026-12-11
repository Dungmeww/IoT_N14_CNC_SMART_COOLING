// Local UI/Node-RED integration only. All device telemetry and ACKs are synthetic.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),assert=require('node:assert/strict'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:net để sử dụng net; Nạp node:assert/strict để sử dụng assert.
const {spawn}=require('node:child_process'),{chromium}=require('playwright'),mqtt=require('mqtt'); // Nạp node:child_process để sử dụng spawn; Nạp playwright để sử dụng chromium; Nạp mqtt để sử dụng mqtt.
const defaults=require('../config.json'),{buildWokwiFlow}=require('../scripts/build-flow.cjs'); // Nạp ../config.json để sử dụng defaults; Nạp ../scripts/build-flow.cjs để sử dụng buildWokwiFlow.
const root=path.resolve(__dirname,'..'),workspace=path.resolve(root,'..'); // Khai báo thư mục gốc để lưu kết quả path.resolve; Khai báo workspace để lưu kết quả path.resolve.
const dir=path.join(root,'evidence',`synthetic-ui-${Date.now()}`);fs.mkdirSync(dir,{recursive:true}); // Khai báo thư mục để lưu kết quả path.join.
const wait=ms=>new Promise(r=>setTimeout(r,ms)); // Khai báo wait để lưu hàm xử lý.
async function freePort(){const s=net.createServer();await new Promise((r,j)=>{s.once('error',j);s.listen(0,'127.0.0.1',r)});const p=s.address().port;await new Promise(r=>s.close(r));return p;} // Hàm freePort: xử lý freePort trong mô-đun hiện tại.
async function until(fn,label,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return;await wait(100);}throw Error('Timeout: '+label);} // Hàm until: chờ điều kiện đạt trong giới hạn thời gian.
const report={source:'SYNTHETIC ESP32 telemetry/ACK; local Aedes broker, real Node-RED and Chrome; no Wokwi or physical device',started:new Date().toISOString(),checks:[],commands:[]}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
let broker,brokerServer,publisher,browser,child,heartbeat,redLog=''; // Khai báo broker MQTT cho bước xử lý sau; Khai báo brokerServer cho bước xử lý sau; Khai báo publisher cho bước xử lý sau; Khai báo browser cho bước xử lý sau; Khai báo tiến trình con cho bước xử lý sau; Khai báo heartbeat cho…
let state={control_source:'SENSOR',cnc_load:'NORMAL_LOAD',heat_watts:50,ambient_temperature:25,temperature:25,filtered:25,chip_temperature:45, // Khai báo trạng thái để lưu đối tượng dữ liệu.
  pwm:30.2,pwm_raw:77,mode:'AUTO',state:'AUTO',sensor_ok:true,ds18b20_temperature:25,ds18b20_ok:true,overheat:false}; // Đặt trường công suất quạt của đối tượng dữ liệu hoặc cấu hình.
let seq=0,boot='synthetic-ui-boot'; // Khai báo số thứ tự mẫu để lưu 0; Khai báo phiên khởi động để lưu chuỗi "synthetic-ui-boot".
;(async()=>{try{ // Giữ câu lệnh rỗng theo cú pháp của vòng lặp hoặc nhánh hiện tại.
  const mqttPort=await freePort(),redPort=await freePort(),topicRoot=`n14/cnc/ui-synthetic-${Date.now()}`; // Khai báo mqttPort để lưu kết quả freePort; Khai báo redPort để lưu kết quả freePort; Khai báo topicRoot để lưu chuỗi có ghép dữ liệu.
  broker=require('aedes')();brokerServer=net.createServer(broker.handle); // Cập nhật broker MQTT bằng kết quả hàm xử lý.
  await new Promise((r,j)=>{brokerServer.once('error',j);brokerServer.listen(mqttPort,'127.0.0.1',r)}); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
  const flow=buildWokwiFlow({broker:'127.0.0.1',brokerPort:mqttPort,topicRoot,logFile:path.join(dir,'history.jsonl')}); // Khai báo sơ đồ Node-RED để lưu kết quả tạo flow Monitor từ mã nguồn hiện hành.
  fs.writeFileSync(path.join(dir,'flows.json'),JSON.stringify(flow)); // Ghi dữ liệu vào tệp đã chọn.
  child=spawn(process.execPath,[path.join(workspace,'node_modules/node-red/red.js'),'-u',dir,'-s',path.join(root,'node-red/settings.cjs'),'-p',String(redPort)],{cwd:workspace,windowsHide:true}); // Cập nhật tiến trình con bằng kết quả spawn.
  child.stdout.on('data',b=>redLog+=b);child.stderr.on('data',b=>redLog+=b);child.on('error',e=>redLog+='\nCHILD ERROR '+e.stack); // Đăng ký xử lý sự kiện data.
  await until(()=>redLog.includes('Started flows'),'Node-RED startup',60000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  publisher=mqtt.connect(`mqtt://127.0.0.1:${mqttPort}`,{reconnectPeriod:1000}); // Cập nhật publisher bằng kết quả mqtt.connect.
  await new Promise((r,j)=>{publisher.once('connect',r);publisher.once('error',j)}); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
  const commands=[]; // Khai báo danh sách lệnh để lưu danh sách 0 mục.
  publisher.on('message',(topic,bytes,packet)=>{if(topic.startsWith(topicRoot+'/cmd/')){try{commands.push({topic,payload:JSON.parse(bytes),retain:packet.retain,qos:packet.qos});}catch{}}}); // Đăng ký xử lý sự kiện message.
  await publisher.subscribeAsync(topicRoot+'/cmd/#',{qos:1}); // Chờ hoàn tất: Gọi publisher.subscribeAsync để tiếp tục bước xử lý.
  const deviceId=defaults.deviceId; // Khai báo mã thiết bị để lưu mã thiết bị.
  const publish=()=>{ // Khai báo publish để lưu hàm xử lý.
    seq++; // Tăng số thứ tự mẫu sau lượt xử lý.
    const modelSource=state.control_source==='THERMAL_SIM'; // Khai báo modelSource để lưu nguồn phản hồi điều khiển bằng chuỗi "THERMAL_SIM".
    const temperature=modelSource?state.temperature:state.ds18b20_temperature; // Khai báo nhiệt độ để lưu giá trị tùy điều kiện.
    const packet={schema:1,device_id:deviceId,boot_id:boot,seq,uptime_ms:seq*1000,temperature,filtered:modelSource?state.filtered:state.ds18b20_temperature, // Khai báo packet để lưu đối tượng dữ liệu.
      pwm:state.pwm,pwm_raw:state.pwm_raw,mode:state.mode,state:state.state,sensor_ok:state.sensor_ok,overheat:state.overheat,boost_remaining_ms:0, // Đặt trường công suất quạt của đối tượng dữ liệu hoặc cấu hình.
      source:'WOKWI',temperature_source:modelSource?'THERMAL_MODEL':'DS18B20_WOKWI',ds18b20_temperature:state.ds18b20_ok?state.ds18b20_temperature:null,ds18b20_ok:state.ds18b20_ok, // Đặt trường mã nguồn hoặc nguồn dữ liệu của đối tượng dữ liệu hoặc cấu hình.
      chip_temperature:state.chip_temperature,chip_temperature_source:'THERMAL_MODEL',heat_watts:state.heat_watts,ambient_temperature:state.ambient_temperature, // Đặt trường nhiệt mô hình của đối tượng dữ liệu hoặc cấu hình.
      chip_overheat:state.chip_temperature>=60,control_source:state.control_source,cnc_load:state.cnc_load}; // Đặt trường chip_overheat của đối tượng dữ liệu hoặc cấu hình.
    publisher.publish(topicRoot+'/telemetry',JSON.stringify(packet),{qos:1,retain:false}); // Gửi bản tin MQTT theo topic, QoS và cờ retained đã đặt.
  }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  heartbeat=setInterval(publish,500);publish(); // Cập nhật heartbeat bằng kết quả setInterval.
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true}); // Cập nhật browser bằng kết quả chromium.launch.
  const page=await browser.newPage({viewport:{width:1500,height:1100}}),errors=[];page.on('pageerror',e=>errors.push(e.message)); // Khai báo page để lưu kết quả browser.newPage; Khai báo errors để lưu danh sách 0 mục.
  await page.goto(`http://127.0.0.1:${redPort}/dashboard/cnc`);await page.getByTestId('control-source-select').waitFor(); // Chờ hoàn tất: Gọi page.goto để tiếp tục bước xử lý.
  await until(async()=>!await page.getByTestId('boost').isDisabled(),'fresh synthetic telemetry'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  assertText(await page.getByTestId('control-source').innerText(),'SENSOR'); // Gọi assertText để tiếp tục bước xử lý.
  assertText(await page.getByTestId('temperature').innerText(),'25.0'); // Gọi assertText để tiếp tục bước xử lý.
  assertText(await page.getByTestId('chip-temperature').innerText(),'45.0'); // Gọi assertText để tiếp tục bước xử lý.
  report.checks.push('PASS labeled SENSOR telemetry renders DS18B20 and separate model temperature'); // Lưu mục mới vào checks.
  async function commandAndAck(commandTopic,predicate,ackMutation,telemetryCheck,label){ // Hàm commandAndAck: xử lý commandAndAck trong mô-đun hiện tại.
    const offset=commands.length; // Khai báo vị trí đã xử lý để lưu độ dài dữ liệu.
    const command=await waitForCommand(offset,predicate,label); // Khai báo command để lưu kết quả waitForCommand.
    if(!command)throw Error('Missing command: '+label); // Chỉ xử lý nhánh này khi không có hoặc không đúng command.
    if(command.retain||command.qos!==1||command.payload.device_id!==deviceId||typeof command.payload.id!=='string')throw Error('Bad command envelope: '+label); // Chỉ xử lý nhánh này khi cờ lưu bản tin retained hoặc mức đảm bảo chuyển bản tin khác 1 hoặc mã thiết bị khác mã thiết bị hoặc kiểu dữ liệu của mã nhận diện khác chuỗi "string".
    report.commands.push(command); // Lưu mục mới vào danh sách lệnh.
    ackMutation();publish(); // Gọi ackMutation để tiếp tục bước xử lý.
    await publisher.publishAsync(topicRoot+'/ack',JSON.stringify({device_id:deviceId,boot_id:boot,id:command.payload.id,accepted:true,duplicate:false}),{qos:1,retain:false}); // Chờ hoàn tất: Gọi publisher.publishAsync để tiếp tục bước xử lý.
    await until(()=>commands.length>=offset+1,label+' command observed'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
    await until(()=>telemetryCheck(),label+' telemetry'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
    await waitAckFor(command,label); // Chờ hoàn tất: Gọi waitAckFor để tiếp tục bước xử lý.
    return command; // Trả về command cho nơi gọi.
  } // Kết thúc hàm commandAndAck.
  async function waitForCommand(offset,predicate,label){ // Hàm waitForCommand: xử lý waitForCommand trong mô-đun hiện tại.
    const start=Date.now();while(Date.now()-start<10000){const c=commands.slice(offset).find(predicate);if(c)return c;await wait(50);}throw Error('Timeout MQTT '+label); // Khai báo start để lưu kết quả Date.now.
  } // Kết thúc hàm waitForCommand.
  async function waitAckFor(command,label){ // Hàm waitAckFor: xử lý waitAckFor trong mô-đun hiện tại.
    await until(async()=>{ // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
      const row=page.locator('tr').filter({hasText:command.payload.id}); // Khai báo row để lưu kết quả .filter.
      return (await row.count())>0&&(await row.innerText()).includes('ĐƯỢC CHẤP NHẬN'); // Trả về kết quả row.count lớn hơn 0 và danh sách có chuỗi "ĐƯỢC CHẤP NHẬN" cho nơi gọi.
    },label+' correlated ACK'); // Tiếp tục đối chiếu label cộng chuỗi " correlated ACK".
  } // Kết thúc hàm waitAckFor.
  await page.getByTestId('control-source-select').selectOption('THERMAL_SIM'); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  await commandAndAck(topicRoot+'/cmd/simulation',c=>c.topic===topicRoot+'/cmd/simulation'&&c.payload.control_source==='THERMAL_SIM',()=>{ // Chờ hoàn tất: Gọi commandAndAck để tiếp tục bước xử lý.
    state.control_source='THERMAL_SIM';state.temperature=45;state.filtered=45; // Cập nhật nguồn phản hồi điều khiển bằng chuỗi "THERMAL_SIM".
  },()=>state.control_source==='THERMAL_SIM'&&state.temperature===45,'THERMAL_SIM'); // Khai báo callback xử lý kết quả của thao tác.
  assertText(await page.getByTestId('control-source').innerText(),'THERMAL_SIM');assertText(await page.getByTestId('temperature').innerText(),'25.0'); // Gọi assertText để tiếp tục bước xử lý.
  assertText(await page.getByTestId('control-temperature').innerText(),'45.0'); // Gọi assertText để tiếp tục bước xử lý.
  report.checks.push('PASS source selector publishes /cmd/simulation; UI separates model control value from real DS18B20 field'); // Lưu mục mới vào checks.
  await page.getByTestId('cnc-load').selectOption('HEAVY_LOAD'); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  await commandAndAck(topicRoot+'/cmd/simulation',c=>c.topic===topicRoot+'/cmd/simulation'&&c.payload.cnc_load==='HEAVY_LOAD',()=>{ // Chờ hoàn tất: Gọi commandAndAck để tiếp tục bước xử lý.
    state.cnc_load='HEAVY_LOAD';state.heat_watts=225;state.chip_temperature=61;state.temperature=61;state.filtered=60;state.state='OVERHEAT';state.overheat=true;state.pwm=100;state.pwm_raw=255; // Cập nhật mức tải CNC bằng chuỗi "HEAVY_LOAD".
  },()=>state.cnc_load==='HEAVY_LOAD'&&state.heat_watts===225,'HEAVY_LOAD'); // Khai báo callback xử lý kết quả của thao tác.
  assertText(await page.getByTestId('state').innerText(),'OVERHEAT');assertText(await page.getByTestId('pwm-raw').innerText(),'255'); // Gọi assertText để tiếp tục bước xử lý.
  assertText(await page.getByTestId('temperature').innerText(),'25.0'); // Gọi assertText để tiếp tục bước xử lý.
  report.checks.push('PASS HEAVY_LOAD command is ACK-correlated; synthetic OVERHEAT display stays explicit and DS reading remains independent'); // Lưu mục mới vào checks.
  const beforeBoost=commands.length; // Khai báo beforeBoost để lưu độ dài dữ liệu.
  await page.getByTestId('boost').click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  const boost=await waitForCommand(beforeBoost,c=>c.topic===topicRoot+'/cmd/boost'&&c.payload.command==='BOOST','BOOST'); // Khai báo boost để lưu kết quả waitForCommand.
  report.commands.push(boost);assert.equal(boost.payload.duration,10); // Lưu mục mới vào danh sách lệnh.
  state.temperature=50;state.filtered=50;state.chip_temperature=50;state.state='BOOST';state.overheat=false;state.mode='BOOST';state.pwm=100;state.pwm_raw=255;publish(); // Cập nhật nhiệt độ bằng 50.
  await publisher.publishAsync(topicRoot+'/ack',JSON.stringify({device_id:deviceId,boot_id:boot,id:boost.payload.id,accepted:true,duplicate:false}),{qos:1,retain:false}); // Chờ hoàn tất: Gọi publisher.publishAsync để tiếp tục bước xử lý.
  await until(async()=>await page.getByTestId('state').innerText()==='BOOST','BOOST display'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  await waitAckFor(boost,'BOOST'); // Chờ hoàn tất: Gọi waitAckFor để tiếp tục bước xử lý.
  const autoStart=commands.length;await page.getByTestId('auto').click(); // Khai báo autoStart để lưu độ dài dữ liệu.
  const auto=await waitForCommand(autoStart,c=>c.topic===topicRoot+'/cmd/mode'&&c.payload.mode==='AUTO','AUTO'); // Khai báo auto để lưu kết quả waitForCommand.
  report.commands.push(auto);state.mode='AUTO';state.state='AUTO';state.pwm=70.2;state.pwm_raw=179;publish(); // Lưu mục mới vào danh sách lệnh.
  await publisher.publishAsync(topicRoot+'/ack',JSON.stringify({device_id:deviceId,boot_id:boot,id:auto.payload.id,accepted:true,duplicate:false}),{qos:1,retain:false}); // Chờ hoàn tất: Gọi publisher.publishAsync để tiếp tục bước xử lý.
  await until(async()=>await page.getByTestId('state').innerText()==='AUTO','AUTO display'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  await waitAckFor(auto,'AUTO'); // Chờ hoàn tất: Gọi waitAckFor để tiếp tục bước xử lý.
  report.checks.push('PASS BOOST/AUTO continue on legacy topics; device ACK appears separately from telemetry state'); // Lưu mục mới vào checks.
  assert.match(await page.getByTestId('chart-temperature').locator('path').getAttribute('d'),/M.*L/); // Kiểm tra kết quả .getAttribute đúng mẫu quy định.
  const sensorStart=commands.length;await page.getByTestId('control-source-select').selectOption('SENSOR'); // Khai báo sensorStart để lưu độ dài dữ liệu.
  const sensor=await waitForCommand(sensorStart,c=>c.topic===topicRoot+'/cmd/simulation'&&c.payload.control_source==='SENSOR','SENSOR'); // Khai báo sensor để lưu kết quả waitForCommand.
  report.commands.push(sensor);state.control_source='SENSOR';state.temperature=25;state.filtered=25;state.state='AUTO';state.overheat=false;state.pwm=30.2;state.pwm_raw=77;publish(); // Lưu mục mới vào danh sách lệnh.
  await publisher.publishAsync(topicRoot+'/ack',JSON.stringify({device_id:deviceId,boot_id:boot,id:sensor.payload.id,accepted:true,duplicate:false}),{qos:1,retain:false}); // Chờ hoàn tất: Gọi publisher.publishAsync để tiếp tục bước xử lý.
  await until(async()=>await page.getByTestId('control-source').innerText()==='SENSOR','SENSOR restored'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  clearInterval(heartbeat);heartbeat=null; // Hủy bộ hẹn giờ không còn cần dùng.
  const reconnectLogStart=redLog.length; // Khai báo reconnectLogStart để lưu độ dài dữ liệu.
  for(const c of Object.values(broker.clients))c.conn.destroy(); // Duyệt từng mục trong kết quả Object.values để xử lý độc lập.
  await new Promise(r=>brokerServer.close(r)); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
  await until(async()=>await page.getByTestId('boost').isDisabled(),'MQTT transport failure disables controls',8000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  await new Promise((r,j)=>{brokerServer.once('error',j);brokerServer.listen(mqttPort,'127.0.0.1',r)}); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
  await until(()=>publisher.connected&&redLog.slice(reconnectLogStart).includes('Connected to broker:'),'MQTT resubscription',45000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  assert.equal(await page.getByTestId('boost').isDisabled(),true,'reconnect alone must not restore stale controls'); // Xác nhận kết quả .isDisabled bằng đúng.
  publish();heartbeat=setInterval(publish,500); // Gọi publish để tiếp tục bước xử lý.
  await until(async()=>!await page.getByTestId('boost').isDisabled(),'fresh telemetry after MQTT reconnect'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  report.checks.push('PASS real MQTT transport interruption/reconnect with local broker; controls recover only after fresh synthetic telemetry'); // Lưu mục mới vào checks.
  // Model input can be invalid while the independent DS18B20 remains healthy.
  state.control_source='THERMAL_SIM';state.temperature=null;state.filtered=null;state.sensor_ok=false; // Cập nhật nguồn phản hồi điều khiển bằng chuỗi "THERMAL_SIM".
  state.chip_temperature=140;state.state='SENSOR_FAULT';state.pwm_raw=255;state.pwm=100;publish(); // Cập nhật nhiệt mô hình bằng 140.
  await until(async()=>await page.getByTestId('control-fault').isVisible(),'model input fault alert'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  assertText(await page.getByTestId('sensor').innerText(),'OK');assertText(await page.getByTestId('pwm-raw').innerText(),'255'); // Gọi assertText để tiếp tục bước xử lý.
  assertText(await page.getByTestId('temperature').innerText(),'25.0');assertText(await page.getByTestId('chip-temperature').innerText(),'140.0'); // Gọi assertText để tiếp tục bước xử lý.
  state.control_source='SENSOR';state.sensor_ok=true;state.temperature=25;state.filtered=25;state.chip_temperature=45;state.state='AUTO';state.pwm=30.2;state.pwm_raw=77;publish(); // Cập nhật nguồn phản hồi điều khiển bằng chuỗi "SENSOR".
  await until(async()=>await page.getByTestId('state').innerText()==='AUTO','model input fault recovery'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  report.checks.push('PASS model-input SENSOR_FAULT stays connected, shows safe PWM and separate healthy DS18B20, then recovers'); // Lưu mục mới vào checks.
  clearInterval(heartbeat);heartbeat=null; // Hủy bộ hẹn giờ không còn cần dùng.
  await until(async()=>await page.getByTestId('boost').isDisabled(),'stale telemetry watchdog',8000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  assertText(await page.getByTestId('temperature').innerText(),'—');assert.deepEqual(errors,[]); // Gọi assertText để tiếp tục bước xử lý.
  report.checks.push('PASS SENSOR source restored; stale telemetry hides data, disables commands, and UI has no JavaScript errors'); // Lưu mục mới vào checks.
  report.result='PASS'; // Cập nhật kết quả xử lý bằng chuỗi "PASS".
}catch(e){report.result='FAIL';report.error=e.stack;console.error(e.stack);process.exitCode=1;} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
finally{ // Tiếp tục: Gọi callback để tiếp tục bước xử lý.
  if(heartbeat)clearInterval(heartbeat);if(browser)await browser.close();if(publisher)await publisher.endAsync(true); // Chỉ xử lý nhánh này khi heartbeat.
  if(child){child.kill();await wait(500);}if(brokerServer)await new Promise(r=>broker.close(r));if(brokerServer)await new Promise(r=>brokerServer.close(r)); // Chỉ xử lý nhánh này khi tiến trình con.
  report.ended=new Date().toISOString();fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(dir,'node-red.log'),redLog); // Cập nhật ended bằng kết quả .toISOString.
  fs.writeFileSync(path.join(root,'evidence/latest-synthetic-ui.json'),JSON.stringify({directory:dir,...report},null,2));console.log(JSON.stringify(report,null,2)); // Ghi dữ liệu vào tệp đã chọn.
} // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
})(); // Hoàn tất các tham số của bước xử lý hiện tại.
function assertText(actual,expected){if(!actual.includes(expected))throw Error(`Expected text ${JSON.stringify(expected)} in ${JSON.stringify(actual)}`);} // Hàm assertText: xử lý assertText trong mô-đun hiện tại.
