const mqtt = require('mqtt'); // Nạp mqtt để sử dụng mqtt.
const fs = require('fs'); // Nạp fs để sử dụng fs.
const root = 'n14/cnc/476196575269685249'; // Khai báo thư mục gốc để lưu chuỗi "n14/cnc/476196575269685249".
const evidence = {started:new Date().toISOString(),source:'real public HiveMQ, read only',connected:false,messages:[],errors:[]}; // Khai báo bằng chứng kiểm thử để lưu đối tượng dữ liệu.
const client=mqtt.connect('mqtt://broker.hivemq.com:1883',{clientId:'n14-probe-'+require('crypto').randomBytes(6).toString('hex'),clean:true,reconnectPeriod:0,connectTimeout:10000}); // Khai báo MQTT client để lưu kết quả mqtt.connect.
client.on('connect',()=>{evidence.connected=true;console.log('HiveMQ connected; observe 20s, no publishes');client.subscribe([root+'/telemetry',root+'/status',root+'/ack'],{qos:1});}); // Đăng ký xử lý sự kiện connect.
client.on('message',(topic,payload,packet)=>{const r={time:new Date().toISOString(),topic,retain:packet.retain,payload:payload.toString()};evidence.messages.push(r);console.log(JSON.stringify(r));}); // Đăng ký xử lý sự kiện message.
client.on('error',e=>{evidence.errors.push(e.message);console.error(e.message);}); // Đăng ký xử lý sự kiện error.
setTimeout(()=>{client.end(true);evidence.ended=new Date().toISOString();fs.mkdirSync('evidence',{recursive:true});fs.writeFileSync('evidence/hivemq-probe.json',JSON.stringify(evidence,null,2));console.log('Saved evidence/hivemq-probe.json');},20000); // Hẹn chạy callback theo thời gian quy định.
