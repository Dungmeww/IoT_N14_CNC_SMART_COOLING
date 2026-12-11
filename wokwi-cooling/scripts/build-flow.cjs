const fs=require('node:fs'),path=require('node:path'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path.
const {build}=require('../../scripts/build.js'); // Nạp ../../scripts/build.js để sử dụng build.
const root=path.resolve(__dirname,'..'); // Khai báo thư mục gốc để lưu kết quả path.resolve.
const defaults=require('../config.json'); // Nạp ../config.json để sử dụng defaults.
// Tạo flow CNC Monitor theo broker/profile được chọn.
function buildWokwiFlow(options={}){ // Hàm buildWokwiFlow: tạo flow Monitor từ mã nguồn hiện hành.
 const cfg={...defaults,...options}; // Khai báo cấu hình để lưu đối tượng dữ liệu.
 const runtimeDir=cfg.runtimeDir||path.join(root,'runtime'); // Khai báo thư mục dữ liệu khi chạy để lưu thư mục dữ liệu khi chạy hoặc kết quả path.join.
 // Lấy sơ đồ node nền, sau đó ghép phần dành cho Wokwi.
 const flow=build({broker:cfg.broker,port:String(cfg.brokerPort),logFile:cfg.logFile||path.join(root,'logs/history.jsonl')}); // Khai báo sơ đồ Node-RED để lưu kết quả build.
 const baseRoot=flow.find(n=>n.type==='mqtt in').topic.replace(/\/telemetry$/,''); // Khai báo baseRoot để lưu kết quả .topic.replace.
 // Đổi đồng bộ ID node để tách flow Wokwi với flow khác.
 const map=new Map(flow.map(n=>[n.id,'wokwi_'+n.id])); // Khai báo map để lưu kết quả Map.
 for(const n of flow){ // Duyệt từng mục trong sơ đồ Node-RED để xử lý độc lập.
  n.id=map.get(n.id); // Cập nhật mã nhận diện bằng kết quả map.get.
  for(const k of ['z','broker','ui','theme','page','group'])if(map.has(n[k]))n[k]=map.get(n[k]); // Duyệt từng mục trong danh sách 6 mục để xử lý độc lập.
  if(n.scope)n.scope=n.scope.map(x=>map.get(x)||x); // Chỉ xử lý nhánh này khi scope.
  if(n.wires)n.wires=n.wires.map(a=>a.map(x=>map.get(x)||x)); // Chỉ xử lý nhánh này khi wires.
  if(n.type==='tab'){n.label='CNC Smart Cooling · Wokwi';n.info='Wokwi publishes legacy DS18B20 + separate chip thermal model; Node.js never publishes telemetry.';} // Chỉ xử lý nhánh này khi type bằng chuỗi "tab".
  if(n.type==='mqtt-broker')n.name=cfg.brokerName||'Wokwi · HiveMQ'; // Chỉ xử lý nhánh này khi type bằng chuỗi "mqtt-broker".
  if(n.topic)n.topic=n.topic.replace(baseRoot,cfg.topicRoot); // Chỉ xử lý nhánh này khi topic MQTT.
  // Nhúng mã engine và kiểm tra telemetry Wokwi vào Function node.
  if(n.type==='function'){ // Chỉ xử lý nhánh này khi type bằng chuỗi "function".
    // Đọc mã engine từ file nguồn để flow dùng đúng bản hiện hành.
    n.func=fs.readFileSync(path.join(root,'node-red/engine.js'),'utf8'); // Cập nhật func bằng kết quả fs.readFileSync.
    n.libs.push({var:'bridgeFs',module:'fs'}); // Lưu mục mới vào libs.
    n.func=`if(msg.kind==='tick' && typeof bridgeFs!=='undefined'){try{flow.set('sensorBridge',JSON.parse(bridgeFs.readFileSync(${JSON.stringify(path.join(runtimeDir,'bridge-state.json'))},'utf8')));}catch{flow.set('sensorBridge',null);}} // Đọc tình trạng cầu nối ds1 vào mỗi nhịp; xóa trạng thái nếu tệp không đọc được.\n`+n.func; // Cập nhật func bằng chuỗi có ghép dữ liệu cộng func.
    n.func=n.func.replace(/const ROOT = '[^']+';/,`const ROOT = ${JSON.stringify(cfg.topicRoot)};`).replace(/const DEVICE = '[^']+';/,`const DEVICE = ${JSON.stringify(cfg.deviceId)};`); // Cập nhật func bằng kết quả .replace.
    // Đọc phần kiểm riêng dữ liệu DS18B20 Wokwi.
    const extension=fs.readFileSync(path.join(root,'node-red/extension.js'),'utf8'); // Khai báo extension để lưu kết quả fs.readFileSync.
    n.func=n.func.replace('const d = giaiMa(msg.payload);',extension); // Cập nhật func bằng kết quả n.func.replace.
    // Thay vị trí phát BOOST tự động bằng log để ESP32 chủ động bảo vệ quá nhiệt.
    // Wokwi tự bảo vệ trên ESP32; Dashboard không tự phát thêm BOOST.
    n.func=n.func.replace("guiLenh('BOOST', 'rule>=60');","ghiSuKien('protect', 'Bộ điều khiển Wokwi tự bảo vệ; không phát thêm BOOST tự động từ dashboard mới');"); // Cập nhật func bằng kết quả n.func.replace.
    n.func=n.func.replace('const view = {',`s.chart=s.chart||[]; // Khởi tạo lịch sử số đo dành cho biểu đồ Monitor.
if(online && s.chart.length && s.chart[s.chart.length-1].boot!==s.boot)s.chart=[]; // Xóa biểu đồ của Boot cũ khi phiên ESP32 thay đổi.
if(online && (!s.chart.length || s.chart[s.chart.length-1].seq!==s.seq)){ // Chỉ thêm điểm khi có số thứ tự mẫu mới và máy online.
 s.chart.push({at:now,temperature:s.sample.temperature,chip_temperature:s.sample.chip_temperature,ds18b20:s.sample.ds18b20_temperature,pwm:s.sample.pwm,state:s.sample.state,seq:s.seq,boot:s.boot});s.chart=s.chart.slice(-360); // Lưu số đo và chỉ giữ 360 điểm gần nhất.
} // Kết thúc cập nhật biểu đồ.
const bridge=flow.get('sensorBridge'); // Đọc trạng thái cầu nối mô hình nhiệt sang cảm biến ds1.
const bridgeStatus=bridge && bridge.boot===s.boot && Number.isFinite(bridge.at) && now-bridge.at>=0 && now-bridge.at<2500 ? bridge.reason : 'bridge unavailable / stale'; // Chỉ dùng trạng thái cầu nối cùng Boot và mới hơn 2,5 giây.
const view = {bridge_status:bridgeStatus,source:'WOKWI',chart:s.chart,control_source:online?s.sample.control_source:'-',temperature_source:online?s.sample.temperature_source:'-',ds18b20_temperature:online&&s.sample.ds18b20_ok?s.sample.ds18b20_temperature:null,ds18b20_ok:online?s.sample.ds18b20_ok:false,cnc_load:online?s.sample.cnc_load:'-',control_temperature:online&&s.sample.sensor_ok?s.sample.temperature:null,chip_temperature:online?s.sample.chip_temperature:null,heat_watts:online?s.sample.heat_watts:null,ambient_temperature:online?s.sample.ambient_temperature:null,chip_overheat:online?s.sample.chip_overheat:false,boost_remaining_ms:online?s.sample.boost_remaining_ms:0,`); // Tiếp tục: Chỉ xử lý nhánh này khi type bằng chuỗi "function".
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  // Nhúng giao diện Vue, giữ các nút gửi qua engine chung.
  if(n.type==='ui-template')n.format=fs.readFileSync(path.join(root,'node-red/dashboard.vue'),'utf8'); // Chỉ xử lý nhánh này khi type bằng chuỗi "ui-template".
  if(n.type==='comment')n.name=cfg.flowNote||'WOKWI → HiveMQ → CNC Monitor · nhiệt DS18B20 tách biệt với mô hình chip'; // Chỉ xử lý nhánh này khi type bằng chuỗi "comment".
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 // Bản Local bổ sung cảnh báo Telegram và nhánh gửi lệnh qua engine để đối chiếu ACK/telemetry.
 if(cfg.telegramAlerts===true){ // Chỉ xử lý nhánh này khi telegramAlerts bằng đúng.
  const engine=flow.find(n=>n.id==='wokwi_n14_engine'); // Khai báo engine để lưu kết quả flow.find.
  engine.wires[0].push('wokwi_telegram_alerts'); // Lưu mục mới vào 0.
  engine.wires[0].push('wokwi_telegram_control'); // Lưu mục mới vào 0.
  flow.find(n=>n.id==='wokwi_n14_tick').wires[0].push('wokwi_telegram_control'); // Lưu mục mới vào 0.
  flow.push({id:'wokwi_telegram_alerts',type:'function',z:engine.z,name:'Telegram · cảnh báo độc lập', // Lưu mục mới vào sơ đồ Node-RED.
   func:fs.readFileSync(path.join(root,'node-red/telegram-alerts.js'),'utf8'),outputs:1,timeout:0,noerr:0, // Đặt trường func của đối tượng dữ liệu hoặc cấu hình.
   initialize:'',finalize:'',libs:[{var:'telegramHttps',module:'https'}],x:930,y:510,wires:[[]]}); // Đặt trường initialize của đối tượng dữ liệu hoặc cấu hình.
  flow.push({id:'wokwi_telegram_control',type:'function',z:engine.z,name:'Telegram · điều khiển làm mát', // Lưu mục mới vào sơ đồ Node-RED.
   func:'const CURSOR_FILE='+JSON.stringify(path.join(runtimeDir,'telegram-command-cursor.json'))+'; // Tệp lưu con trỏ chống chạy lại lệnh Telegram sau khi khởi động.\n'+fs.readFileSync(path.join(root,'node-red/telegram-control.js'),'utf8'), // Đặt trường func của đối tượng dữ liệu hoặc cấu hình.
   outputs:1,timeout:0,noerr:0,initialize:"context.set('telegramControl',null); // Khởi tạo lại trạng thái theo dõi khi node bắt đầu chạy.",finalize:"const s=context.get('telegramControl');if(s)s.closed=true; // Bỏ callback đang chờ sau khi node dừng.", // Đặt trường outputs của đối tượng dữ liệu hoặc cấu hình.
   libs:[{var:'telegramHttps',module:'https'},{var:'telegramFs',module:'fs'}],x:960,y:580,wires:[[engine.id]]}); // Đặt trường libs của đối tượng dữ liệu hoặc cấu hình.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 return flow; // Trả về sơ đồ Node-RED cho nơi gọi.
} // Kết thúc hàm buildWokwiFlow.
if(require.main===module){fs.mkdirSync(path.join(root,'exports'),{recursive:true});fs.writeFileSync(path.join(root,'exports/wokwi-flow.json'),JSON.stringify(buildWokwiFlow(),null,2));console.log('Built wokwi-cooling/exports/wokwi-flow.json');} // Chỉ xử lý nhánh này khi main bằng mô-đun.
// Cho launcher gọi hàm tạo flow mà không tự ghi hay khởi động runtime.
module.exports={buildWokwiFlow}; // Cập nhật exports bằng đối tượng dữ liệu.
