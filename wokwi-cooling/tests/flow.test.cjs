const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert; Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:vm để sử dụng vm; Nạp node:crypto để sử dụng crypto.
const {buildWokwiFlow}=require('../scripts/build-flow.cjs'),{buildFirmware}=require('../scripts/build-firmware.cjs'); // Nạp ../scripts/build-flow.cjs để sử dụng buildWokwiFlow; Nạp ../scripts/build-firmware.cjs để sử dụng buildFirmware.
const cfg=require('../config.json'),root=path.resolve(__dirname,'..'); // Nạp ../config.json để sử dụng cfg.
function harness(){ // Hàm harness: tạo môi trường chạy độc lập để kiểm logic.
 let time=100000,seq=0;const cache={},flow={};const f=buildWokwiFlow(),code=f.find(n=>n.type==='function').func; // Khai báo thời gian để lưu 100000; Khai báo số thứ tự mẫu để lưu 0.
 const fn=vm.compileFunction(code,['msg','context','flow','crypto','Buffer','Date']); // Khai báo fn để lưu kết quả vm.compileFunction.
 const run=msg=>fn(msg,{get:k=>cache[k],set:(k,v)=>cache[k]=v},{get:k=>flow[k],set:(k,v)=>flow[k]=v},crypto,Buffer,class extends Date{constructor(...a){super(...(a.length?a:[time]));}static now(){return time;}}); // Khai báo run để lưu hàm xử lý.
 const sample=(extra={},retain=false)=>{ // Khai báo số đo cảm biến để lưu hàm xử lý.
  const d={schema:1,device_id:cfg.deviceId,boot_id:'boot1',seq:++seq,uptime_ms:seq*1000,temperature:25,filtered:25,pwm:30.2,pwm_raw:77,mode:'AUTO',state:'AUTO',sensor_ok:true,overheat:false,boost_remaining_ms:0,source:'WOKWI',temperature_source:'DS18B20_WOKWI',ds18b20_temperature:25,ds18b20_ok:true,chip_temperature:48,chip_temperature_source:'THERMAL_MODEL',heat_watts:50,ambient_temperature:25,chip_overheat:false,control_source:'SENSOR',sensor_drive:'MODEL',firmware_revision:'ds-loop-v1',cnc_load:'NORMAL_LOAD',...extra}; // Khai báo d để lưu đối tượng dữ liệu.
  if(d.control_source==='SENSOR'){ // Chỉ xử lý nhánh này khi nguồn phản hồi điều khiển bằng chuỗi "SENSOR".
   if(!Object.hasOwn(extra,'ds18b20_temperature'))d.ds18b20_temperature=d.temperature; // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả Object.hasOwn.
   if(!Object.hasOwn(extra,'ds18b20_ok'))d.ds18b20_ok=d.sensor_ok; // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả Object.hasOwn.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  return run({topic:cfg.topicRoot+'/telemetry',retain,payload:JSON.stringify(d)}); // Trả về kết quả run cho nơi gọi.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 run({kind:'broker',status:{fill:'green'}}); // Gọi run để tiếp tục bước xử lý.
 return {run,sample,advance:ms=>time+=ms,cache,flow,f}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm harness.
test('firmware preserves exact CncController, DS18B20 wiring/libraries and legacy fields',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const before=fs.readFileSync(path.join(root,'reference/sketch.ino'),'utf8'),after=buildFirmware(); // Khai báo dữ liệu trước thao tác để lưu kết quả fs.readFileSync; Khai báo dữ liệu sau thao tác để lưu kết quả ghép firmware theo cấu hình và profile được chọn.
 const controller=s=>s.match(/struct CncController \{[\s\S]*?\n\};/)[0];assert.equal(controller(after),controller(before)); // Khai báo controller để lưu hàm xử lý.
 assert.equal(fs.readFileSync(path.join(root,'firmware/libraries.txt'),'utf8'),fs.readFileSync(path.join(root,'reference/libraries.txt'),'utf8')); // Xác nhận kết quả fs.readFileSync bằng kết quả fs.readFileSync.
 const diagram=JSON.parse(fs.readFileSync(path.join(root,'firmware/diagram.json'))),original=JSON.parse(fs.readFileSync(path.join(root,'reference/diagram.json'))); // Khai báo diagram để lưu kết quả JSON.parse; Khai báo original để lưu kết quả JSON.parse.
 assert.deepEqual(diagram.serialMonitor,{display:'always',collapse:false,convertEol:false,newline:'lf'});delete diagram.serialMonitor;original.parts.find(p=>p.id==='ds1').attrs.temperature=String(cfg.thermal.initialC);assert.deepEqual(diagram,original); // Đối chiếu toàn bộ cấu trúc serialMonitor với đối tượng dữ liệu.
 assert.ok(after.includes('cnc.nhanMau(t,now)'));assert.ok(!after.includes('cnc.nhanMau(controlSource==0?t:chip.chipTemperature,now)')); // Yêu cầu danh sách có chuỗi "cnc.nhanMau(t,now)".
 assert.ok(after.includes('d["ds18b20_temperature"]')&&after.includes('d["ds18b20_ok"]')); // Yêu cầu danh sách có chuỗi "d[\"ds18b20_temperature\"]" và danh sách có chuỗi "d[\"ds18b20_ok\"]".
 assert.ok(after.includes('d["temperature_source"]="DS18B20_WOKWI"')); // Yêu cầu danh sách có chuỗi "d[\"temperature_source\"]=\"DS18B20_WO".
 assert.ok(after.includes('if(dsGood) d["ds18b20_temperature"]=dsTemperature; else d["ds18b20_temperature"]=nullptr;')); // Yêu cầu danh sách có chuỗi "if(dsGood) d[\"ds18b20_temperature\"]".
 assert.ok(after.includes('mqtt.subscribe(tSimulation,1)')&&after.includes('snprintf(tSimulation,sizeof(tSimulation),"%s/cmd/simulation",ROOT)')); // Yêu cầu danh sách có chuỗi "mqtt.subscribe(tSimulation,1)" và danh sách có chuỗi "snprintf(tSimulation,sizeof(tSimula".
 for(const value of ['IDLE','NORMAL_LOAD','HEAVY_LOAD'])assert.ok(after.includes(value)); // Duyệt từng mục trong danh sách 3 mục để xử lý độc lập.
 for(const key of ['temperature','filtered','pwm_raw','pwm','state','mode','sensor_ok','overheat','boost_remaining_ms'])assert.ok(after.includes(`d["${key}"]`)); // Duyệt từng mục trong danh sách 9 mục để xử lý độc lập.
 assert.ok(after.includes('d["chip_temperature_source"]="THERMAL_MODEL"'));assert.ok(after.includes('chip.capNhatNhiet(cnc.duty,(now-lastThermalStep)/1000.0f)')); // Yêu cầu danh sách có chuỗi "d[\"chip_temperature_source\"]=\"THERM".
}); // Kết thúc bài kiểm thử.
test('Serial diagnostics use runtime data and launcher loads all three files before starting',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const source=fs.readFileSync(path.join(root,'firmware/sketch.ino'),'utf8'); // Khai báo mã nguồn hoặc nguồn dữ liệu để lưu kết quả fs.readFileSync.
 for(const label of ['=== CNC SMART COOLING ===','[BOOT]','[WIFI] Connected','[WIFI] Disconnected','[MQTT] Connected','[MQTT] Disconnected','[DATA]','[STATE]','[PWM]','[COMMAND]','[COMMAND] SOURCE','[COMMAND] LOAD','[ACK] Accepted','[BOOST] Finished','[TELEMETRY]'])assert.ok(source.includes(label),label); // Duyệt từng mục trong danh sách 15 mục để xử lý độc lập.
 assert.ok(source.includes('good?cnc.raw:NAN'));assert.ok(source.includes('chip.chipTemperature,cnc.duty'));assert.ok(source.includes('cnc.thoiGianBoostConLai(now)')); // Yêu cầu danh sách có chuỗi "good?cnc.raw:NAN".
 const loader=fs.readFileSync(path.join(root,'scripts/session-files.cjs'),'utf8');assert.ok(loader.includes("['sketch.ino','diagram.json','libraries.txt']"));assert.ok(loader.includes('record.sha256')); // Khai báo loader để lưu kết quả fs.readFileSync.
 const open=fs.readFileSync(path.join(root,'scripts/open.cjs'),'utf8');assert.ok(open.indexOf('await loadWorkspaceFiles(page)')<open.indexOf("name:'Start the simulation'"));assert.ok(open.includes('await verifySerial(page)')); // Khai báo open để lưu kết quả fs.readFileSync.
}); // Kết thúc bài kiểm thử.
test('legacy BOOST/AUTO stay unchanged; HEAT, source selection and CNC load use fresh-ID commands',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=harness();const s=h.sample()[0].payload;assert.equal(s.temperature,25);assert.equal(s.chip_temperature,48);assert.equal(s.source,'WOKWI'); // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 const b=h.run({kind:'manual',payload:'BOOST'}),a=h.run({kind:'manual',payload:'AUTO'}),heat=h.run({kind:'manual',payload:'HEAT'}),source=h.run({kind:'manual',payload:'SOURCE:THERMAL_SIM'}),load=h.run({kind:'manual',payload:'LOAD:HEAVY_LOAD'}); // Khai báo b để lưu kết quả h.run; Khai báo a để lưu kết quả h.run; Khai báo heat để lưu kết quả h.run; Khai báo mã nguồn hoặc nguồn dữ liệu để lưu kết quả h.run; Khai báo load để lưu kết quả h.run.
 const bp=JSON.parse(b[1][0].payload),ap=JSON.parse(a[1][0].payload),hp=JSON.parse(heat[1][0].payload),sp=JSON.parse(source[1][0].payload),lp=JSON.parse(load[1][0].payload); // Khai báo bp để lưu kết quả JSON.parse; Khai báo ap để lưu kết quả JSON.parse; Khai báo hp để lưu kết quả JSON.parse; Khai báo sp để lưu kết quả JSON.parse; Khai báo lp để lưu kết quả JSON.parse.
 assert.deepEqual(bp,{id:bp.id,boot_id:'boot1',device_id:cfg.deviceId,command:'BOOST',duration:10});assert.deepEqual(ap,{id:ap.id,boot_id:'boot1',device_id:cfg.deviceId,mode:'AUTO'}); // Đối chiếu toàn bộ cấu trúc bp với đối tượng dữ liệu.
 assert.deepEqual(hp,{id:hp.id,boot_id:'boot1',device_id:cfg.deviceId,heat_watts:75});assert.equal(heat[1][0].topic,cfg.topicRoot+'/cmd/heat');assert.equal(heat[1][0].retain,false); // Đối chiếu toàn bộ cấu trúc hp với đối tượng dữ liệu.
 assert.deepEqual(sp,{id:sp.id,boot_id:'boot1',device_id:cfg.deviceId,control_source:'THERMAL_SIM'});assert.deepEqual(lp,{id:lp.id,boot_id:'boot1',device_id:cfg.deviceId,cnc_load:'HEAVY_LOAD'}); // Đối chiếu toàn bộ cấu trúc sp với đối tượng dữ liệu.
 assert.equal(source[1][0].topic,cfg.topicRoot+'/cmd/simulation');assert.equal(load[1][0].topic,cfg.topicRoot+'/cmd/simulation'); // Xác nhận topic MQTT bằng topicRoot cộng chuỗi "/cmd/simulation".
 assert.equal(new Set([bp.id,ap.id,hp.id,sp.id,lp.id]).size,5);assert.ok([b[1][0],a[1][0],heat[1][0],source[1][0],load[1][0]].every(m=>m.retain===false&&m.qos==='1')); // Xác nhận size bằng 5.
 h.sample({heat_watts:490});assert.equal(JSON.parse(h.run({kind:'manual',payload:'HEAT'})[1][0].payload).heat_watts,500); // Gọi h.sample để tiếp tục bước xử lý.
}); // Kết thúc bài kiểm thử.
test('MODEL and MANUAL both use real DS18B20 input; old bypass is rejected',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=harness();let p=h.sample()[0].payload;assert.equal(p.sensor_drive,'MODEL');assert.equal(p.temperature,25); // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 p=h.sample({sensor_drive:'MANUAL'})[0].payload;assert.equal(p.sensor_drive,'MANUAL');assert.equal(p.control_source,'SENSOR'); // Cập nhật p bằng nội dung bản tin.
 for(const mode of ['MODEL','MANUAL']){ // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
  const out=h.run({kind:'manual',payload:'SOURCE:'+mode});assert.equal(JSON.parse(out[1][0].payload).control_source,mode); // Khai báo kết quả đầu ra để lưu kết quả h.run.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 assert.equal(h.sample({control_source:'THERMAL_SIM',temperature_source:'THERMAL_MODEL'})[0].payload.online,false); // Xác nhận trạng thái online bằng sai.
}); // Kết thúc bài kiểm thử.
test('source transition remains online as sensor fault, without model bypass',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=harness();h.sample(); // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 const fault={temperature:null,filtered:null,sensor_ok:false,state:'SENSOR_FAULT',pwm_raw:255,pwm:100,ds18b20_temperature:null,ds18b20_ok:false}; // Khai báo fault để lưu đối tượng dữ liệu.
 let p=h.sample({...fault,sensor_drive:'MANUAL'})[0].payload;assert.equal(p.online,true);assert.equal(p.control_sensor,'FAULT');assert.equal(p.control_temperature,null); // Khai báo p để lưu nội dung bản tin.
 p=h.sample({...fault,chip_temperature:140,chip_overheat:true,heat_watts:500,cnc_load:'CUSTOM'})[0].payload;assert.equal(p.online,true);assert.equal(p.chip_temperature,140); // Cập nhật p bằng nội dung bản tin.
 assert.equal(h.sample()[0].payload.control_temperature,25); // Xác nhận control_temperature bằng 25.
 assert.equal(h.sample({...fault,pwm_raw:77,pwm:30.2})[0].payload.online,false); // Xác nhận trạng thái online bằng sai.
}); // Kết thúc bài kiểm thử.
test('non-default MQTT configuration stays synchronized in Wokwi flow',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const f=buildWokwiFlow({topicRoot:'n14/cnc/review',deviceId:'review-device'}); // Khai báo f để lưu kết quả tạo flow Monitor từ mã nguồn hiện hành.
 assert.ok(f.filter(n=>n.type==='mqtt in').every(n=>n.topic.startsWith('n14/cnc/review/'))); // Yêu cầu kết quả .every.
 const code=f.find(n=>n.type==='function').func; // Khai báo mã kết quả hoặc mã nguồn để lưu func.
 assert.ok(code.includes('const ROOT = "n14/cnc/review";'));assert.ok(code.includes('const DEVICE = "review-device";')); // Yêu cầu danh sách có chuỗi "const ROOT = \"n14/cnc/review\";".
 const open=fs.readFileSync(path.join(root,'scripts/open.cjs'),'utf8'); // Khai báo open để lưu kết quả fs.readFileSync.
 assert.ok(!open.includes('attachDs18b20Boost'),'retired fixed-step BOOST driver must not be used'); // Yêu cầu không có hoặc không đúng danh sách có chuỗi "attachDs18b20Boost".
}); // Kết thúc bài kiểm thử.
test('never display Node.js or unlabelled telemetry as Wokwi chip data',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 for(const extra of [{source:'SIMULATION'},{source:undefined},{temperature_source:'REAL'},{chip_temperature_source:'DS18B20'},{chip_temperature:null},{heat_watts:501},{chip_overheat:'false'},{chip_temperature:62},{overheat:'false'},{control_source:'CHIP_MODEL'},{cnc_load:'NUCLEAR'},{ds18b20_ok:'true'}]){ // Duyệt từng mục trong danh sách 12 mục để xử lý độc lập.
  const h=harness();h.sample();h.advance(1000);const r=h.sample(extra);assert.equal(r[0].payload.online,false,JSON.stringify(extra));assert.equal(r[0].payload.chip_temperature,null);assert.equal(r[1],null); // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
}); // Kết thúc bài kiểm thử.
test('one source per topic: overlapping boot IDs disable control; stable source recovers',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=harness();h.sample();h.advance(1000);assert.equal(h.sample({boot_id:'boot2'})[0].payload.online,false); // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 assert.equal(h.run({kind:'manual',payload:'BOOST'})[1],null); // Xác nhận 1 bằng null.
 assert.match(h.cache.cncState.history.find(x=>x.kind==='invalid_telemetry').detail,/CONFLICT/); // Kiểm tra detail đúng mẫu quy định.
 h.advance(6000);assert.equal(h.sample({boot_id:'boot2'})[0].payload.online,true); // Gọi h.advance để tiếp tục bước xử lý.
}); // Kết thúc bài kiểm thử.
test('DS fault has separate sensor status; model remains labeled, no fake DS value',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=harness();const r=h.sample({temperature:null,filtered:null,sensor_ok:false,ds18b20_temperature:null,ds18b20_ok:false,state:'SENSOR_FAULT',pwm:100,pwm_raw:255}); // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 assert.equal(r[0].payload.sensor,'FAULT');assert.equal(r[0].payload.temperature,null);assert.equal(r[0].payload.chip_temperature,48);assert.equal(r[0].payload.state,'SENSOR_FAULT'); // Xác nhận sensor bằng chuỗi "FAULT".
 const sim=h.sample({temperature:48,filtered:48,sensor_ok:true,control_source:'THERMAL_SIM',temperature_source:'THERMAL_MODEL',ds18b20_temperature:null,ds18b20_ok:false,state:'AUTO'}); // Khai báo sim để lưu kết quả h.sample.
 assert.equal(sim[0].payload.online,false);assert.equal(sim[0].payload.sensor,'UNKNOWN');assert.equal(sim[0].payload.control_sensor,'UNKNOWN');assert.equal(sim[0].payload.ds18b20_temperature,null); // Xác nhận trạng thái online bằng sai.
}); // Kết thúc bài kiểm thử.
test('stale data hides both temperatures; telemetry never produces duplicate automatic BOOST',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=harness();h.sample({temperature:60,filtered:60,state:'OVERHEAT',pwm:100,pwm_raw:255}); // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 const r=h.sample({temperature:60,filtered:60,state:'OVERHEAT',pwm:100,pwm_raw:255});assert.equal(r[1],null); // Khai báo r để lưu kết quả h.sample.
 assert.equal(h.sample({temperature:57,filtered:57})[1],null);assert.equal(h.sample({temperature:60,filtered:60})[1],null); // Xác nhận 1 bằng null.
 h.advance(5001);const stale=h.run({kind:'tick'})[0].payload;assert.equal(stale.online,false);assert.equal(stale.temperature,null);assert.equal(stale.chip_temperature,null); // Gọi h.advance để tiếp tục bước xử lý.
}); // Kết thúc bài kiểm thử.
test('charts preserve active temperature + chip + DS + PWM; source command ACK is correlated',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=harness();h.sample();h.advance(1000);let p=h.sample({chip_temperature:47,pwm_raw:255,pwm:100,mode:'BOOST',state:'BOOST'})[0].payload; // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 assert.equal(p.chart.length,2);assert.equal(p.chart[0].ds18b20,25);assert.equal(p.chart[1].temperature,25);assert.equal(p.chart[1].chip_temperature,47);assert.equal(p.chart[1].pwm,100); // Xác nhận độ dài dữ liệu bằng 2.
 const c=h.run({kind:'manual',payload:'HEAT'})[0].payload.commands[0]; // Khai báo c để lưu 0.
 const ack=h.run({topic:cfg.topicRoot+'/ack',payload:{device_id:cfg.deviceId,boot_id:'boot1',id:c.id,accepted:true,duplicate:false}});assert.equal(ack[0].payload.commands[0].status,'ACCEPTED'); // Khai báo ack để lưu kết quả h.run.
 h.advance(6000);p=h.sample({boot_id:'boot2'})[0].payload;assert.equal(p.chart.length,1); // Gọi h.advance để tiếp tục bước xử lý.
}); // Kết thúc bài kiểm thử.
test('flow IDs isolated, graph valid, configured HiveMQ endpoint; no telemetry publish node',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const f=buildWokwiFlow();for(const n of f){assert.ok(n.id.startsWith('wokwi_'));for(const p of n.wires||[])for(const id of p)assert.ok(f.some(x=>x.id===id));} // Khai báo f để lưu kết quả tạo flow Monitor từ mã nguồn hiện hành.
 const b=f.find(n=>n.type==='mqtt-broker');assert.equal(b.broker,'broker.hivemq.com');assert.equal(b.port,'1883'); // Khai báo b để lưu kết quả f.find.
 assert.equal(f.filter(n=>n.type==='mqtt out').length,1);assert.equal(f.find(n=>n.type==='mqtt out').topic,''); // Xác nhận độ dài dữ liệu bằng 1.
 const ui=f.find(n=>n.type==='ui-template').format;assert.ok(ui.includes('chip-temperature'));assert.ok(ui.includes('data-testid="temperature"'));assert.ok(ui.includes('data-testid="heat-up"'));assert.ok(ui.includes('data-testid="control-source-select"'));assert.ok(ui.includes('data-testid="load-name"'));assert.ok(ui.includes('data-testid="heat-watts"'));assert.ok(ui.includes('WOKWI · SIMULATION MODE')); // Khai báo ui để lưu format.
}); // Kết thúc bài kiểm thử.

test('BOOST60 waits for matching execution telemetry independently of ACK',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=harness();h.sample(); // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 const sent=h.run({kind:'manual',payload:'BOOST60'}),cmd=JSON.parse(sent[1][0].payload);assert.equal(cmd.duration,60);assert.equal(cmd.boot_id,'boot1'); // Khai báo sent để lưu kết quả h.run; Khai báo cmd để lưu kết quả JSON.parse.
 let p=h.run({topic:cfg.topicRoot+'/ack',payload:{device_id:cfg.deviceId,boot_id:'boot1',id:cmd.id,accepted:true,duplicate:false}})[0].payload; // Khai báo p để lưu nội dung bản tin.
 assert.equal(p.commands[0].status,'ACCEPTED');assert.equal(p.commands[0].execution,'WAITING_TELEMETRY');assert.equal(p.mode,'AUTO'); // Xác nhận kết quả trạng thái bằng chuỗi "ACCEPTED".
 p=h.sample({last_command_id:'different',mode:'BOOST',state:'BOOST',pwm:100,pwm_raw:255,boost_remaining_ms:59000})[0].payload;assert.equal(p.commands[0].execution,'WAITING_TELEMETRY'); // Cập nhật p bằng nội dung bản tin.
 p=h.sample({last_command_id:cmd.id,mode:'BOOST',state:'BOOST',pwm:100,pwm_raw:255,boost_remaining_ms:58000})[0].payload;assert.equal(p.commands[0].execution,'CONFIRMED'); // Cập nhật p bằng nội dung bản tin.
}); // Kết thúc bài kiểm thử.
test('missing execution telemetry times out even after ACK; late telemetry does not erase timeout',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=harness();h.sample();const sent=h.run({kind:'manual',payload:'BOOST'}),cmd=JSON.parse(sent[1][0].payload); // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 h.run({topic:cfg.topicRoot+'/ack',payload:{device_id:cfg.deviceId,boot_id:'boot1',id:cmd.id,accepted:true,duplicate:false}});h.advance(8001); // Gọi h.run để tiếp tục bước xử lý.
 const p=h.sample({last_command_id:cmd.id,mode:'BOOST',state:'BOOST',pwm:100,pwm_raw:255,boost_remaining_ms:9000})[0].payload;assert.equal(p.commands[0].execution,'UNCONFIRMED'); // Khai báo p để lưu nội dung bản tin.
}); // Kết thúc bài kiểm thử.
