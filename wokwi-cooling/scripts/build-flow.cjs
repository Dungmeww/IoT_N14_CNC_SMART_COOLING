const fs=require('node:fs'),path=require('node:path');
const {build}=require('../../scripts/build.js');
const root=path.resolve(__dirname,'..');
const defaults=require('../config.json');
// Tạo flow CNC Monitor theo broker/profile được chọn.
function buildWokwiFlow(options={}){
 const cfg={...defaults,...options};
 const runtimeDir=cfg.runtimeDir||path.join(root,'runtime');
 // Lấy sơ đồ node nền, sau đó ghép phần dành cho Wokwi.
 const flow=build({broker:cfg.broker,port:String(cfg.brokerPort),logFile:cfg.logFile||path.join(root,'logs/history.jsonl')});
 const baseRoot=flow.find(n=>n.type==='mqtt in').topic.replace(/\/telemetry$/,'');
 // Đổi đồng bộ ID node để tách flow Wokwi với flow khác.
 const map=new Map(flow.map(n=>[n.id,'wokwi_'+n.id]));
 for(const n of flow){
  n.id=map.get(n.id);
  for(const k of ['z','broker','ui','theme','page','group'])if(map.has(n[k]))n[k]=map.get(n[k]);
  if(n.scope)n.scope=n.scope.map(x=>map.get(x)||x);
  if(n.wires)n.wires=n.wires.map(a=>a.map(x=>map.get(x)||x));
  if(n.type==='tab'){n.label='CNC Smart Cooling · Wokwi';n.info='Wokwi publishes legacy DS18B20 + separate chip thermal model; Node.js never publishes telemetry.';}
  if(n.type==='mqtt-broker')n.name=cfg.brokerName||'Wokwi · HiveMQ';
  if(n.topic)n.topic=n.topic.replace(baseRoot,cfg.topicRoot);
  // Nhúng mã engine và kiểm tra telemetry Wokwi vào Function node.
  if(n.type==='function'){
    // Đọc mã engine từ file nguồn để flow dùng đúng bản hiện hành.
    n.func=fs.readFileSync(path.join(root,'node-red/engine.js'),'utf8');
    n.libs.push({var:'bridgeFs',module:'fs'});
    n.func=`if(msg.kind==='tick' && typeof bridgeFs!=='undefined'){try{flow.set('sensorBridge',JSON.parse(bridgeFs.readFileSync(${JSON.stringify(path.join(runtimeDir,'bridge-state.json'))},'utf8')));}catch{flow.set('sensorBridge',null);}}\n`+n.func;
    n.func=n.func.replace(/const ROOT = '[^']+';/,`const ROOT = ${JSON.stringify(cfg.topicRoot)};`).replace(/const DEVICE = '[^']+';/,`const DEVICE = ${JSON.stringify(cfg.deviceId)};`);
    // Đọc phần kiểm riêng dữ liệu DS18B20 Wokwi.
    const extension=fs.readFileSync(path.join(root,'node-red/extension.js'),'utf8');
    n.func=n.func.replace('const d = decode(msg.payload);',extension);
    // Old dashboard's >=60 rule remains unchanged. Avoid a second automatic command issuer.
    // Wokwi tự bảo vệ trên ESP32; Dashboard không tự phát thêm BOOST.
    n.func=n.func.replace("send('BOOST', 'rule>=60');","record('protect', 'Bộ điều khiển Wokwi tự bảo vệ; không phát thêm BOOST tự động từ dashboard mới');");
    n.func=n.func.replace('const view = {',`s.chart=s.chart||[];
if(online && s.chart.length && s.chart[s.chart.length-1].boot!==s.boot)s.chart=[];
if(online && (!s.chart.length || s.chart[s.chart.length-1].seq!==s.seq)){
 s.chart.push({at:now,temperature:s.sample.temperature,chip_temperature:s.sample.chip_temperature,ds18b20:s.sample.ds18b20_temperature,pwm:s.sample.pwm,state:s.sample.state,seq:s.seq,boot:s.boot});s.chart=s.chart.slice(-360);
}
const bridge=flow.get('sensorBridge');
const bridgeStatus=bridge && bridge.boot===s.boot && Number.isFinite(bridge.at) && now-bridge.at>=0 && now-bridge.at<2500 ? bridge.reason : 'bridge unavailable / stale';
const view = {bridge_status:bridgeStatus,source:'WOKWI',chart:s.chart,control_source:online?s.sample.control_source:'-',temperature_source:online?s.sample.temperature_source:'-',ds18b20_temperature:online&&s.sample.ds18b20_ok?s.sample.ds18b20_temperature:null,ds18b20_ok:online?s.sample.ds18b20_ok:false,cnc_load:online?s.sample.cnc_load:'-',control_temperature:online&&s.sample.sensor_ok?s.sample.temperature:null,chip_temperature:online?s.sample.chip_temperature:null,heat_watts:online?s.sample.heat_watts:null,ambient_temperature:online?s.sample.ambient_temperature:null,chip_overheat:online?s.sample.chip_overheat:false,boost_remaining_ms:online?s.sample.boost_remaining_ms:0,`);
  }
  // Nhúng giao diện Vue, giữ các nút gửi qua engine chung.
  if(n.type==='ui-template')n.format=fs.readFileSync(path.join(root,'node-red/dashboard.vue'),'utf8');
  if(n.type==='comment')n.name=cfg.flowNote||'WOKWI → HiveMQ → CNC Monitor · nhiệt DS18B20 tách biệt với mô hình chip';
 }
 // Local only: nhánh Telegram chỉ đọc view, không nối ngược vào engine/MQTT.
 if(cfg.telegramAlerts===true){
  const engine=flow.find(n=>n.id==='wokwi_n14_engine');
  engine.wires[0].push('wokwi_telegram_alerts');
  engine.wires[0].push('wokwi_telegram_control');
  flow.find(n=>n.id==='wokwi_n14_tick').wires[0].push('wokwi_telegram_control');
  flow.push({id:'wokwi_telegram_alerts',type:'function',z:engine.z,name:'Telegram · cảnh báo độc lập',
   func:fs.readFileSync(path.join(root,'node-red/telegram-alerts.js'),'utf8'),outputs:1,timeout:0,noerr:0,
   initialize:'',finalize:'',libs:[{var:'telegramHttps',module:'https'}],x:930,y:510,wires:[[]]});
  flow.push({id:'wokwi_telegram_control',type:'function',z:engine.z,name:'Telegram · điều khiển làm mát',
   func:'const CURSOR_FILE='+JSON.stringify(path.join(runtimeDir,'telegram-command-cursor.json'))+';\n'+fs.readFileSync(path.join(root,'node-red/telegram-control.js'),'utf8'),
   outputs:1,timeout:0,noerr:0,initialize:"context.set('telegramControl',null);",finalize:"const s=context.get('telegramControl');if(s)s.closed=true;",
   libs:[{var:'telegramHttps',module:'https'},{var:'telegramFs',module:'fs'}],x:960,y:580,wires:[[engine.id]]});
 }
 return flow;
}
if(require.main===module){fs.mkdirSync(path.join(root,'exports'),{recursive:true});fs.writeFileSync(path.join(root,'exports/wokwi-flow.json'),JSON.stringify(buildWokwiFlow(),null,2));console.log('Built wokwi-cooling/exports/wokwi-flow.json');}
// Cho launcher gọi hàm tạo flow mà không tự ghi hay khởi động runtime.
module.exports={buildWokwiFlow};
