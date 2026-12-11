// Opt-in E2E inside the launcher's existing unsaved preview. Never generates
// telemetry, starts another ESP32, saves Cloud or deploys Node-RED flows.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:assert/strict để sử dụng assert.
const {AcceptanceRecorder}=require('./acceptance-recorder.cjs'); // Nạp ./acceptance-recorder.cjs để sử dụng AcceptanceRecorder.
const {setTemperature,localSession}=require('./ds18b20-boost.cjs'); // Nạp ./ds18b20-boost.cjs để sử dụng setTemperature, localSession.
const {serialPanel,loadWorkspaceFiles,verifySerial}=require('./session-files.cjs'); // Nạp ./session-files.cjs để sử dụng serialPanel, loadWorkspaceFiles, verifySerial.
const {waitForMqtt}=require('./mqtt-ready.cjs'); // Nạp ./mqtt-ready.cjs để sử dụng waitForMqtt.
const {createDashboard,consoleRecorder}=require('./acceptance-browser.cjs'); // Nạp ./acceptance-browser.cjs để sử dụng createDashboard, consoleRecorder.
const {nodeRedProbe}=require('./acceptance-nodered.cjs'); // Nạp ./acceptance-nodered.cjs để sử dụng nodeRedProbe.
const {readbackBudget,hasRecentReadback}=require('./acceptance-health.cjs'); // Nạp ./acceptance-health.cjs để sử dụng readbackBudget, hasRecentReadback.
const sleep=ms=>new Promise(r=>setTimeout(r,ms)); // Khai báo sleep để lưu hàm xử lý.
async function runAcceptance({page,client,cfg,bridge,bridgeEvents,root,startupSerial,isClosing=()=>false}){ // Hàm runAcceptance: xử lý runAcceptance trong mô-đun hiện tại.
 const dir=path.join(root,'evidence','acceptance-live-'+new Date().toISOString().replace(/[:.]/g,'-'));fs.mkdirSync(dir,{recursive:true}); // Khai báo thư mục để lưu kết quả path.join.
 const report={started:new Date().toISOString(),source:'ACTUAL MQTT + ESP32 DS18B20 + managed Wokwi + Dashboard',directory:dir,checks:[],console:[],ready_for_demo:false}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
 const selected=process.argv.includes('--acceptance-stability')?new Set(['fresh_session','stale_resume','stability10min','final_demo']):process.argv.includes('--acceptance-stale')?new Set(['fresh_session','stale_resume','final_demo']):null;report.selection=selected?[...selected]:'FULL'; // Khai báo lựa chọn build để lưu giá trị tùy điều kiện.
 report.source_hashes=Object.fromEntries(['scripts/acceptance-live.cjs','scripts/acceptance-recorder.cjs','scripts/acceptance-browser.cjs','scripts/acceptance-nodered.cjs','scripts/acceptance-health.cjs','scripts/ds18b20-boost.cjs','scripts/open.cjs','scripts/run.cjs','firmware/sketch.ino','firmware/diagram.json','runtime/flows.json'].map(n=>[n,require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(root,n))).digest('hex')])); // Cập nhật source_hashes bằng kết quả Object.fromEntries.
 assert.equal(page.url().split(/[?#]/)[0],cfg.projectUrl); // Xác nhận 0 bằng projectUrl.
 const expectedBoot=[...startupSerial.text.matchAll(/\[BOOT\] id=([\w-]+)/g)].at(-1)?.[1];assert.ok(expectedBoot,'Verified local Serial boot required'); // Khai báo expectedBoot để lưu 1.
 report.initial_boot=expectedBoot;report.project_url=page.url();report.owner_pid=process.pid; // Cập nhật initial_boot bằng expectedBoot.
 const csv=path.join(path.dirname(root),'THERMAL_TEST.csv');if(fs.existsSync(csv))fs.copyFileSync(csv,path.join(dir,'thermal-before.csv')); // Khai báo csv để lưu kết quả path.join.
 const rec=new AcceptanceRecorder({dir,csv,deviceId:cfg.deviceId,expectedBoot}); // Khai báo rec để lưu kết quả AcceptanceRecorder.
 const message=(...args)=>rec.packet(...args);client.on('message',message); // Khai báo message để lưu hàm xử lý.
 let dash,diagramChanged=false;const diagram=fs.readFileSync(path.join(root,'firmware/diagram.json'),'utf8'); // Khai báo dash cho bước xử lý sau; Khai báo diagramChanged để lưu sai.
 const save=()=>fs.writeFileSync(path.join(dir,'results.json'),JSON.stringify(report,null,2)); // Khai báo save để lưu hàm xử lý.
 const log=s=>{console.log('ACCEPTANCE: '+s);fs.appendFileSync(path.join(dir,'progress.log'),new Date().toISOString()+' '+s+'\n');}; // Khai báo log để lưu hàm xử lý.
 const until=async(fn,label,timeout=30000)=>{const end=Date.now()+timeout;let next=Date.now()+15000;while(Date.now()<end){if(isClosing())throw Error('Owned launcher is stopping');if(await fn())return;if(Date.now()>next){log('waiting: '+label);next=Date.now()+15000;}await sleep(200);}throw Error('Timeout: '+label);}; // Khai báo until để lưu hàm xử lý.
 const serial=async()=>{assert.equal(page.url().split(/[?#]/)[0],cfg.projectUrl);return serialPanel(page).textContent({timeout:1500});}; // Khai báo serial để lưu hàm xử lý.
 const snapshot=async name=>{ // Khai báo snapshot để lưu hàm xử lý.
  fs.writeFileSync(path.join(dir,name+'-serial.txt'),await serial());await page.screenshot({path:path.join(dir,name+'-wokwi.png'),fullPage:true}); // Ghi dữ liệu vào tệp đã chọn.
  if(dash){fs.writeFileSync(path.join(dir,name+'-dashboard.txt'),await dash.locator('body').innerText());await dash.screenshot({path:path.join(dir,name+'-dashboard.png'),fullPage:true});} // Chỉ xử lý nhánh này khi dash.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 const check=async(id,fn)=>{if(selected&&!selected.has(id)){report.checks.push({id,status:'NOT RUN',reason:'Outside selected targeted regression'});save();return false;}log('RUN '+id);const start=Date.now();try{const detail=await fn();report.checks.push({id,status:'PASS',layer:'RUNTIME_E2E',at:new Date().toISOString(),elapsed_ms:Date.now()-start,detail});log('PASS '+id);return true;}catch(e){report.checks.push({id,status:'FAIL',layer:'RUNTIME_E2E',at:new Date().toISOString(),elapsed_ms:Date.now()-start,error:e.message});log('FAIL '+id+': '+e.message);try{await snapshot('failure-'+id);}catch(err){report.checks.at(-1).evidence_error=err.message;}return false;}finally{save();}}; // Khai báo check để lưu hàm xử lý.
 const blocked=(id,reason)=>{report.checks.push({id,status:'BLOCKED',layer:'RUNTIME_E2E',reason});save();}; // Khai báo blocked để lưu hàm xử lý.
 const sample=()=>{assert.ok(rec.fresh(),'Need fresh non-retained telemetry');return rec.latest;}; // Khai báo số đo cảm biến để lưu hàm xử lý.
 const command=async(action,predicate)=>{ // Khai báo command để lưu hàm xử lý.
  const offset=rec.messages.length;await action();await page.bringToFront();let request; // Khai báo vị trí đã xử lý để lưu độ dài dữ liệu.
  await until(()=>{request=rec.messages.slice(offset).find(m=>!m.retain&&m.topic.startsWith(cfg.topicRoot+'/cmd/')&&m.payload.device_id===cfg.deviceId);return request;},'Dashboard command',12000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  assert.equal(request.payload.boot_id,sample().boot_id,'Command active boot'); // Xác nhận mã Boot bằng mã Boot.
  await until(()=>rec.messages.some(m=>!m.retain&&m.topic===cfg.topicRoot+'/ack'&&m.payload.id===request.payload.id&&m.payload.accepted===true),'device ACK',15000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  await until(()=>rec.fresh()&&rec.frames.some(d=>d.received_at>=request.at&&d.boot_id===request.payload.boot_id&&d.last_command_id===request.payload.id&&predicate(d)),'telemetry execution confirmation',20000);return request; // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 const source=mode=>command(()=>dash.getByTestId('control-source-select').selectOption(mode),d=>d.sensor_drive===mode); // Khai báo mã nguồn hoặc nguồn dữ liệu để lưu hàm xử lý.
 const load=name=>command(()=>dash.getByTestId('cnc-load').selectOption(name),d=>d.cnc_load===name&&d.heat_watts===({IDLE:5,NORMAL_LOAD:50,HEAVY_LOAD:225})[name]); // Khai báo load để lưu hàm xử lý.
 const auto=()=>command(()=>dash.getByTestId('auto').click(),d=>d.mode==='AUTO'&&d.boost_remaining_ms===0); // Khai báo auto để lưu hàm xử lý.
 const manualTemperature=async target=>{ // Khai báo manualTemperature để lưu hàm xử lý.
  await source('MANUAL');await until(()=>rec.fresh()&&sample().sensor_ok&&!bridge.state.busy&&bridge.state.mode==='MANUAL','bridge releases sensor'); // Chờ hoàn tất: Gọi source để tiếp tục bước xử lý.
  const n=bridgeEvents.filter(e=>e.type==='sensor').length; // Khai báo n để lưu độ dài dữ liệu.
  const changed=await setTemperature(page,target,async()=>rec.fresh()&&rec.latest.sensor_drive==='MANUAL'&&!bridge.state.busy&&await localSession(page,rec.latest));assert.ok(changed,'Manual UI session guard'); // Khai báo changed để lưu kết quả cập nhật nhiệt ds1 sau khi xác minh phiên và giới hạn.
  await until(()=>rec.fresh()&&rec.latest.sensor_drive==='MANUAL'&&rec.latest.sensor_ok&&Math.abs(rec.latest.ds18b20_temperature-target)<=0.3,'ESP reads manually changed DS',25000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  assert.equal(bridgeEvents.filter(e=>e.type==='sensor').length,n,'No bridge write in MANUAL'); // Xác nhận độ dài dữ liệu bằng n.
  await until(async()=>Math.abs(Number.parseFloat(await dash.getByTestId('temperature').innerText())-target)<=0.3,'Dashboard sensor matches actual DS'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 const model=async()=>{const request=await source('MODEL');await until(()=>rec.fresh()&&rec.latest.sensor_ok&&rec.latest.sensor_drive==='MODEL'&&bridge.state.mode==='MODEL'&&!bridge.state.fault&&bridgeEvents.some(e=>e.type==='readback'&&e.boot===rec.latest.boot_id&&Date.parse(e.at)>=request.at),'MODEL new sensor readback after execution');}; // Khai báo model để lưu hàm xử lý.
 const boost=async(seconds,{cool=true}={})=>{ // Khai báo boost để lưu hàm xử lý.
  const before={...sample()},begin=rec.frames.length; // Khai báo dữ liệu trước thao tác để lưu đối tượng dữ liệu; Khai báo begin để lưu độ dài dữ liệu.
  const request=await command(()=>dash.getByTestId(seconds===60?'boost60':'boost').click(),d=>d.mode==='BOOST'&&d.pwm_raw===255&&d.boost_remaining_ms>0&&d.boost_remaining_ms<=seconds*1000); // Khai báo yêu cầu xử lý để lưu kết quả command.
  await until(()=>rec.fresh()&&rec.latest.boot_id===before.boot_id&&rec.latest.uptime_ms>before.uptime_ms+seconds*1000&&rec.latest.mode==='AUTO'&&rec.latest.boost_remaining_ms===0,'BOOST '+seconds+' expires',seconds*7000+30000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  const during=rec.frames.slice(begin).filter(d=>d.state==='BOOST');assert.ok(during.length>=2);assert.ok(during.every(d=>d.pwm_raw===255));assert.ok(during.at(-1).boost_remaining_ms<during[0].boost_remaining_ms); // Khai báo during để lưu kết quả .filter.
  if(cool)assert.ok(sample().ds18b20_temperature<before.ds18b20_temperature-0.25,'Actual DS cools, not just chip model'); // Chỉ xử lý nhánh này khi cool.
  await snapshot('boost-'+seconds+'-'+request.payload.id);return {id:request.payload.id,boot:before.boot_id,sensor_before:before.ds18b20_temperature,sensor_after:sample().ds18b20_temperature}; // Chờ hoàn tất: Gọi snapshot để tiếp tục bước xử lý.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 const restartPreview=async override=>{ // Khai báo restartPreview để lưu hàm xử lý.
  assert.equal(page.url().split(/[?#]/)[0],cfg.projectUrl);const previous=rec.latest?.boot_id; // Xác nhận 0 bằng projectUrl.
  await page.getByRole('button',{name:'Stop the simulation',exact:true}).click();await loadWorkspaceFiles(page,{overrides:{'diagram.json':override}}); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  await page.getByRole('button',{name:'Start the simulation',exact:true}).click();await verifySerial(page); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  await until(async()=>{const boot=[...(await serial()).matchAll(/\[BOOT\] id=([\w-]+)/g)].at(-1)?.[1];if(boot&&boot!==previous){rec.expectedBoot=boot;return true;}return false;},'verified local new Serial boot',30000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  await until(()=>rec.fresh()&&rec.latest.boot_id!==previous,'new boot after preview restart',90000);return rec.latest.boot_id; // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  save();log('Subscribing the existing managed MQTT client; initial boot '+expectedBoot); // Gọi save để tiếp tục bước xử lý.
  const grants=await client.subscribeAsync(cfg.topicRoot+'/#',{qos:1});assert.ok(grants.every(g=>g.qos!==128)); // Khai báo grants để lưu kết quả client.subscribeAsync.
  const recordConsole=consoleRecorder(report,e=>fs.appendFileSync(path.join(dir,'console-summary.jsonl'),JSON.stringify(e)+'\n')); // Khai báo recordConsole để lưu kết quả consoleRecorder.
  const captureConsole=p=>{p.on('pageerror',e=>recordConsole('pageerror',e.message));p.on('console',m=>{if(m.type()==='error')recordConsole('console',m.text());});};captureConsole(page); // Khai báo captureConsole để lưu hàm xử lý.
  const healthy=await check('fresh_session',async()=>{ // Khai báo healthy để lưu kết quả đối chiếu kết quả với điều kiện nghiệm thu.
   await until(()=>rec.fresh()&&rec.latest.sensor_ok,'fresh ESP32 telemetry, not retained',90000);assert.ok(await localSession(page,sample()),'Local Serial matches MQTT session'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
   const runtime=await(await fetch('http://127.0.0.1:'+cfg.nodeRedPort+'/flows')).json(),nodes=Array.isArray(runtime)?runtime:runtime.flows; // Khai báo runtime để lưu kết quả .json; Khai báo nodes để lưu giá trị tùy điều kiện.
   for(const expected of JSON.parse(fs.readFileSync(path.join(root,'runtime/flows.json'))).filter(n=>n.type==='function'))assert.equal(nodes.find(n=>n.id===expected.id)?.func,expected.func); // Duyệt từng mục trong kết quả .filter để xử lý độc lập.
   ({page:dash}=await createDashboard(page,'http://127.0.0.1:'+cfg.nodeRedPort+'/dashboard/cnc'));captureConsole(dash);await until(()=>dash.getByTestId('boost').isEnabled(),'Dashboard fresh controls',20000);await snapshot('startup');return {boot:sample().boot_id,url:page.url()}; // Cập nhật giá trị bằng kết quả createDashboard.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(!healthy){for(const id of ['bridge_5_cycles','boost10','boost60','boost_repeated','refresh_boost','heavy_overheat','manual_hysteresis','sensor_fault','bridge_reconnect','esp_mqtt_reconnect','stale_resume','stability10min'])blocked(id,'No verified fresh device; no acceptance commands sent');return report;} // Chỉ xử lý nhánh này khi không có hoặc không đúng healthy.
  await check('bridge_5_cycles',async()=>{ // Chờ hoàn tất: Đối chiếu kết quả với điều kiện nghiệm thu.
   await load('NORMAL_LOAD');await auto();const cycles=[]; // Chờ hoàn tất: Gọi load để tiếp tục bước xử lý.
   for(const temperature of [50,52,54,56,58]){ // Duyệt từng mục trong danh sách 5 mục để xử lý độc lập.
    await manualTemperature(temperature);const offset=bridgeEvents.length;await model(); // Chờ hoàn tất: Gọi manualTemperature để tiếp tục bước xử lý.
    await until(()=>rec.fresh()&&Math.abs(rec.latest.ds18b20_temperature-temperature)>=0.25&&bridgeEvents.slice(offset).some(e=>e.type==='readback'&&e.boot===rec.latest.boot_id),'MODEL changes real DS after MANUAL',45000); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
    assert.equal(bridge.state.fault,false);const writes=bridgeEvents.slice(offset).filter(e=>e.type==='sensor');assert.ok(writes.length);assert.equal(new Set(writes.map(e=>e.boot+':'+e.seq)).size,writes.length); // Xác nhận fault bằng sai.
    cycles.push({manual:temperature,sensor:sample().ds18b20_temperature,model:sample().chip_temperature,boot:sample().boot_id,seq:sample().seq});await snapshot('cycle-'+cycles.length); // Lưu mục mới vào cycles.
   }return cycles; // Trả về cycles cho nơi gọi.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  await check('boost10',async()=>{await manualTemperature(45);await model();return boost(10);});await check('boost60',()=>boost(60)); // Chờ hoàn tất: Đối chiếu kết quả với điều kiện nghiệm thu.
  await check('boost_repeated',async()=>{ // Chờ hoàn tất: Đối chiếu kết quả với điều kiện nghiệm thu.
   const first=await command(()=>dash.getByTestId('boost').click(),d=>d.mode==='BOOST'&&d.pwm_raw===255),start=sample().uptime_ms; // Khai báo first để lưu kết quả command; Khai báo start để lưu thời gian ESP32 đã chạy.
   await until(()=>rec.fresh()&&sample().uptime_ms>=start+2000,'BOOST advances');const second=await command(()=>dash.getByTestId('boost').click(),d=>d.mode==='BOOST'&&d.pwm_raw===255);assert.notEqual(first.payload.id,second.payload.id); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
   await until(()=>rec.fresh()&&sample().mode==='AUTO'&&sample().boost_remaining_ms===0,'repeated BOOST expires',90000);return [first.payload.id,second.payload.id]; // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  await check('refresh_boost',async()=>{await dash.reload();await until(()=>dash.getByTestId('boost').isEnabled(),'Dashboard fresh after refresh');return boost(10,{cool:false});}); // Chờ hoàn tất: Đối chiếu kết quả với điều kiện nghiệm thu.
  await check('heavy_overheat',async()=>{ // Chờ hoàn tất: Đối chiếu kết quả với điều kiện nghiệm thu.
   await model();await load('HEAVY_LOAD');const initial={...sample()};await command(()=>dash.getByTestId('boost60').click(),d=>d.mode==='BOOST'&&d.pwm_raw===255); // Chờ hoàn tất: Gọi model để tiếp tục bước xử lý.
   await until(()=>rec.fresh()&&sample().ds18b20_temperature>=60&&sample().state==='OVERHEAT'&&sample().pwm_raw===255,'HEAVY225 real DS60/OVERHEAT',210000);assert.ok(sample().ds18b20_temperature>initial.ds18b20_temperature); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
   await until(async()=>/\[BUZZER\] pattern=OVERHEAT tone=2400Hz/.test(await serial()),'actual Serial buzzer activation'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
   await until(async()=>(await dash.getByTestId('state').innerText()).trim()==='OVERHEAT','Dashboard actual overheat');await auto();assert.equal(sample().state,'OVERHEAT');assert.equal(sample().pwm_raw,255); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
   await snapshot('heavy-overheat');return {heat_watts:sample().heat_watts,sensor:sample().ds18b20_temperature,buzzer:'Serial tone2400Hz; audible output not independently measured'}; // Chờ hoàn tất: Gọi snapshot để tiếp tục bước xử lý.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  await check('manual_hysteresis',async()=>{ // Chờ hoàn tất: Đối chiếu kết quả với điều kiện nghiệm thu.
   await manualTemperature(62);await until(()=>sample().state==='OVERHEAT'&&sample().pwm_raw===255,'manual overheat');await auto();assert.equal(sample().state,'OVERHEAT'); // Chờ hoàn tất: Gọi manualTemperature để tiếp tục bước xử lý.
   await command(()=>dash.getByTestId('boost').click(),d=>d.mode==='BOOST'&&d.state==='OVERHEAT'&&d.pwm_raw===255);await manualTemperature(58);assert.equal(sample().state,'OVERHEAT');await snapshot('hysteresis-58'); // Chờ hoàn tất: Gọi command để tiếp tục bước xử lý.
   await manualTemperature(57);await until(()=>rec.fresh()&&sample().state!=='OVERHEAT','hysteresis clears at57');await auto();await load('NORMAL_LOAD');await model();await snapshot('hysteresis-recovered'); // Chờ hoàn tất: Gọi manualTemperature để tiếp tục bước xử lý.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  await check('sensor_fault',async()=>{ // Chờ hoàn tất: Đối chiếu kết quả với điều kiện nghiệm thu.
   const broken=JSON.parse(diagram),before=broken.connections.length;broken.connections=broken.connections.filter(c=>!((c[0]==='ds1:DQ'&&c[1]==='esp:D4')||(c[1]==='ds1:DQ'&&c[0]==='esp:D4')));assert.equal(broken.connections.length,before-1); // Khai báo broken để lưu kết quả JSON.parse; Khai báo dữ liệu trước thao tác để lưu độ dài dữ liệu.
   diagramChanged=true;try{await restartPreview(JSON.stringify(broken,null,2)+'\n');await until(()=>rec.fresh()&&!sample().sensor_ok&&sample().state==='SENSOR_FAULT'&&sample().pwm_raw===255,'actual DS nonresponse safe PWM');await snapshot('sensor-disconnected');} // Cập nhật diagramChanged bằng đúng.
   finally{await restartPreview(diagram);diagramChanged=false;} // Chờ hoàn tất: Gọi restartPreview để tiếp tục bước xử lý.
   await until(()=>rec.fresh()&&sample().sensor_ok&&sample().state==='AUTO','real sensor restored');await snapshot('sensor-restored');return {mechanism:'Preview-only DS wire removal; restored original diagram; never Cloud Save'}; // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  await check('bridge_reconnect',async()=>{ // Chờ hoàn tất: Đối chiếu kết quả với điều kiện nghiệm thu.
   await model();await auto();const n=bridgeEvents.filter(e=>e.type==='sensor').length,echoes=bridgeEvents.filter(e=>e.type==='readback').length; // Chờ hoàn tất: Gọi model để tiếp tục bước xử lý.
   try{await client.endAsync(true);await sleep(6000);assert.equal(bridgeEvents.filter(e=>e.type==='sensor').length,n);assert.equal((await dash.getByTestId('state').innerText()).trim(),'AUTO');await snapshot('bridge-stopped');} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
   finally{if(!isClosing()){client.reconnect();await waitForMqtt(client);await client.subscribeAsync(cfg.topicRoot+'/#',{qos:1});}} // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả isClosing.
   await until(()=>rec.fresh()&&bridgeEvents.filter(e=>e.type==='readback').length>echoes&&!bridge.state.fault&&bridge.state.mode==='MODEL','bridge fresh recovery');await source('MANUAL');await model();await manualTemperature(45);await model();return boost(10); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  await check('esp_mqtt_reconnect',async()=>{ // Chờ hoàn tất: Đối chiếu kết quả với điều kiện nghiệm thu.
   const mqtt=require('mqtt'),boot=sample().boot_id,offset=rec.messages.length;let collider; // Nạp mqtt để sử dụng mqtt.
   try{collider=mqtt.connect('mqtt://'+cfg.broker+':'+cfg.brokerPort,{clientId:cfg.deviceId+'-'+boot,reconnectPeriod:0,connectTimeout:12000});collider.on('error',e=>log('owned device disconnect probe: '+e.message));await waitForMqtt(collider,{timeoutMs:15000}); // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    await until(()=>rec.messages.slice(offset).some(m=>!m.retain&&m.topic===cfg.topicRoot+'/status'&&m.payload.online===false),'ESP32 actual LWT');await until(()=>dash.getByTestId('boost').isDisabled(),'Dashboard offline');await snapshot('esp-mqtt-offline'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
   }finally{if(collider)await collider.endAsync(true);} // Chỉ xử lý nhánh này khi collider.
   const released=Date.now();await until(()=>rec.fresh()&&rec.latest.boot_id===boot&&rec.frames.at(-1).received_at>released,'ESP reconnect fresh telemetry',90000);await until(()=>dash.getByTestId('boost').isEnabled(),'Dashboard recovered');assert.equal(sample().mode,'AUTO');await snapshot('esp-mqtt-recovered'); // Khai báo released để lưu kết quả Date.now.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  const pause=page.getByRole('button',{name:/^Pause(?: the simulation)?$/i}); // Khai báo pause để lưu kết quả page.getByRole.
  if(await pause.count()===1)await check('stale_resume',async()=>{ // Chỉ xử lý nhánh này khi kết quả pause.count bằng 1.
   const previous=sample().seq;try{await pause.click();await until(()=>dash.getByTestId('boost').isDisabled(),'stale masks controls',15000);await snapshot('paused-stale');} // Khai báo previous để lưu số thứ tự mẫu.
   finally{const resume=page.getByRole('button',{name:/^Resume(?: the simulation)?$/i});if(await resume.count()===1)await resume.click();} // Khai báo resume để lưu kết quả page.getByRole.
   await until(()=>rec.fresh()&&sample().seq>previous&&sample().sensor_ok,'resume fresh data',90000);await until(()=>dash.getByTestId('boost').isEnabled(),'Dashboard resumed'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
  });else blocked('stale_resume','No unambiguous supported Pause control; did not guess controls'); // Gọi blocked để tiếp tục bước xử lý.
  await check('node_red_mqtt_disconnect',()=>nodeRedProbe({cfg,runtimeFile:path.join(root,'runtime/flows.json')},async({disconnect,connect})=>{ // Chờ hoàn tất: Đối chiếu kết quả với điều kiện nghiệm thu.
   await auto();const before={...sample()};await disconnect();await until(()=>dash.getByTestId('boost').isDisabled(),'Node-RED broker disconnect disables commands'); // Chờ hoàn tất: Gọi auto để tiếp tục bước xử lý.
   await until(async()=>(await dash.locator('.health').innerText()).includes('MQTT OFFLINE'),'Dashboard distinguishes broker offline'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
   await until(()=>rec.fresh()&&sample().boot_id===before.boot_id&&sample().seq>before.seq,'ESP telemetry continues while only Node-RED is offline');await snapshot('node-red-mqtt-offline'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
   await connect();await until(()=>dash.getByTestId('boost').isEnabled(),'Node-RED restored on fresh telemetry',90000);assert.equal(sample().mode,'AUTO');await snapshot('node-red-mqtt-recovered');return {boot:sample().boot_id,method:'Temporary inject/action nodes; original flow restored and verified'}; // Chờ hoàn tất: Gọi connect để tiếp tục bước xử lý.
  })); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  await check('stability10min',async()=>{ // Chờ hoàn tất: Đối chiếu kết quả với điều kiện nghiệm thu.
   await model();await load('NORMAL_LOAD');await auto();const start=Date.now(),boot=sample().boot_id,offset=rec.frames.length,errors=report.pageerror_total;let cycles=0; // Chờ hoàn tất: Gọi model để tiếp tục bước xử lý.
   while(Date.now()-start<600000){ // Tiếp tục vòng lặp khi kết quả Date.now trừ start nhỏ hơn 600000.
    await load(['IDLE','NORMAL_LOAD','HEAVY_LOAD'][cycles%3]);await boost(10,{cool:false});if(cycles%3===1){await source('MANUAL');await model();} // Chờ hoàn tất: Gọi load để tiếp tục bước xử lý.
    const end=Math.min(start+600000,Date.now()+20000);while(Date.now()<end){assert.ok(rec.fresh(),'No stale interval in stability');assert.equal(bridge.state.fault,false);assert.equal(bridge.state.mode,'MODEL');assert.equal(sample().boot_id,boot);assert.ok(hasRecentReadback(bridgeEvents,boot,Date.now(),readbackBudget(rec.frames,boot)),'MODEL requires real DS readback within measured sample cadence + existing transport deadline');await sleep(1000);}cycles++; // Khai báo end để lưu kết quả Math.min.
   } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
   const frames=rec.frames.slice(offset);for(let i=1;i<frames.length;i++)assert.ok(frames[i].received_at-frames[i-1].received_at<5000,'Telemetry gaps below stale threshold');assert.equal(report.pageerror_total,errors,'No unhandled page errors during stability'); // Khai báo frames để lưu kết quả rec.frames.slice.
   await snapshot('stability-10min');return {elapsed_ms:Date.now()-start,frames:frames.length,cycles,console_total:report.console_total,console_overflow:report.console_overflow}; // Chờ hoàn tất: Gọi snapshot để tiếp tục bước xử lý.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 }catch(e){report.fatal=e.message;log('Fatal '+e.message);} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
 finally{ // Hoàn tất các tham số của bước xử lý hiện tại.
  if(diagramChanged&&!isClosing())try{await restartPreview(diagram);diagramChanged=false;}catch(e){report.restore_diagram_error=e.message;} // Chỉ xử lý nhánh này khi diagramChanged và không có hoặc không đúng kết quả isClosing.
  if(dash&&!isClosing())await check('final_demo',async()=>{await load('NORMAL_LOAD');if(bridge.state.fault){await source('MANUAL');await until(()=>rec.fresh()&&sample().sensor_drive==='MANUAL'&&sample().sensor_ok&&!bridge.state.fault,'healthy manual recovery');}await model();await auto();await until(()=>rec.fresh()&&sample().sensor_ok&&sample().sensor_drive==='MODEL'&&sample().state==='AUTO'&&bridge.state.mode==='MODEL'&&!bridge.state.fault,'safe demo state',180000);await snapshot('final-demo');return {...sample()};}); // Chỉ xử lý nhánh này khi dash và không có hoặc không đúng kết quả isClosing.
  else blocked('final_demo','No verified Dashboard control to restore demo state'); // Gọi blocked để tiếp tục bước xử lý.
  if(!report.checks.some(c=>c.id==='node_red_mqtt_disconnect'))blocked('node_red_mqtt_disconnect','No verified session; temporary probe not deployed'); // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả report.checks.some.
  blocked('launcher_ctrl_c_3_cycles','Three actual terminal Ctrl+C/start cycles and port/process observations still required; no forced kill or IPC mislabeled as Ctrl+C.'); // Gọi blocked để tiếp tục bước xử lý.
  report.checks.push({id:'invalid_sensor_value',status:'NOT RUN',reason:'Verified DS UI -55..125 contains valid values only; no invented invalid API.'}); // Lưu mục mới vào checks.
  report.finished=new Date().toISOString();report.frames=rec.frames.length;report.bridge_events=bridgeEvents;report.current_boot=rec.latest?.boot_id;save(); // Cập nhật mốc kết thúc bằng kết quả .toISOString.
  fs.writeFileSync(path.join(root,'evidence/latest-acceptance-live.json'),JSON.stringify({directory:dir,result:path.join(dir,'results.json'),finished:report.finished,ready_for_demo:false},null,2)); // Ghi dữ liệu vào tệp đã chọn.
  client.off('message',message);log('FINISHED; review '+path.join(dir,'results.json')+'; no automatic READY claim.'); // Gọi client.off để tiếp tục bước xử lý.
 }return report; // Trả về báo cáo kiểm tra cho nơi gọi.
} // Kết thúc hàm runAcceptance.
module.exports={runAcceptance}; // Cập nhật exports bằng đối tượng dữ liệu.
