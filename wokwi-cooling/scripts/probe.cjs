const mqtt=require('mqtt'),fs=require('node:fs'),path=require('node:path'); // Nạp mqtt để sử dụng mqtt; Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path.
const report={broker:'mqtt://broker.hivemq.com:1883',started:new Date().toISOString(),source:'read-only public broker probe',connected:false,messages:[]}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
const c=mqtt.connect(report.broker,{clientId:'cnc-wokwi-probe-'+require('node:crypto').randomBytes(6).toString('hex'),connectTimeout:10000,reconnectPeriod:0}); // Khai báo c để lưu kết quả mqtt.connect.
c.on('connect',()=>{report.connected=true;c.subscribe('n14/cnc/476196575269685249/#',{qos:1});}); // Đăng ký xử lý sự kiện connect.
c.on('message',(topic,b,packet)=>{report.messages.push({topic,retain:packet.retain,payload:b.toString()});}); // Đăng ký xử lý sự kiện message.
c.on('error',e=>report.error=e.message); // Đăng ký xử lý sự kiện error.
setTimeout(()=>c.end(true,()=>{const dir=path.resolve(__dirname,'../evidence');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'broker-probe.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}),12000); // Hẹn chạy callback theo thời gian quy định.
