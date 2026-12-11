'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert; Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:vm để sử dụng vm.
const {buildWokwiFlow}=require('../scripts/build-flow.cjs'); // Nạp ../scripts/build-flow.cjs để sử dụng buildWokwiFlow.
const code=fs.readFileSync(path.join(__dirname,'../node-red/telegram-alerts.js'),'utf8'); // Khai báo mã kết quả hoặc mã nguồn để lưu kết quả fs.readFileSync.
function harness({statusCode=200,requestThrows=false}={}){ // Hàm harness: tạo môi trường chạy độc lập để kiểm logic.
 let now=100000,cache={},sent=[],statuses=[]; // Khai báo thời điểm hiện tại để lưu 100000; Khai báo cache để lưu đối tượng dữ liệu; Khai báo sent để lưu danh sách 0 mục; Khai báo statuses để lưu danh sách 0 mục.
 const https={request:(options,callback)=>{ // Khai báo https để lưu đối tượng dữ liệu.
   if(requestThrows)throw Error('network failure'); // Chỉ xử lý nhánh này khi requestThrows.
   const req={on(){return req;},end(body){sent.push({options,body:JSON.parse(body)});callback({statusCode,resume(){}});},destroy(){}}; // Khai báo req để lưu đối tượng dữ liệu.
   return req; // Trả về req cho nơi gọi.
 }}; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 const fn=vm.compileFunction(code,['msg','context','env','node','telegramHttps','Buffer','Date']); // Khai báo fn để lưu kết quả vm.compileFunction.
 const context={get:k=>cache[k],set:(k,v)=>cache[k]=v}; // Khai báo context để lưu đối tượng dữ liệu.
 const date=class extends Date{static now(){return now;}}; // Khai báo date để lưu biểu thức đã tính.
 const run=view=>fn({payload:view},context,{get:()=> 'unit-test-token'}, // Khai báo run để lưu hàm xử lý.
   {status:v=>statuses.push(v)},https,Buffer,date); // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
 const view=(extra={})=>({online:true,connection:'ONLINE',boot_id:'boot1',last_valid:'2026-01-01T00:00:01Z',age_ms:100,stale_ms:5000,ds18b20_ok:true,ds18b20_temperature:45,commands:[],...extra}); // Khai báo dữ liệu Monitor để lưu hàm xử lý.
 return {run,view,sent,statuses,advance:ms=>now+=ms}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm harness.
test('Local branch is separate; HiveMQ flow and MQTT command wire stay intact',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const old=buildWokwiFlow(),local=buildWokwiFlow({telegramAlerts:true}); // Khai báo old để lưu kết quả tạo flow Monitor từ mã nguồn hiện hành; Khai báo local để lưu kết quả tạo flow Monitor từ mã nguồn hiện hành.
 assert.equal(old.some(n=>n.id==='wokwi_telegram_alerts'),false); // Xác nhận kết quả old.some bằng sai.
 assert.equal(local.length,old.length+2); // Xác nhận độ dài dữ liệu bằng độ dài dữ liệu cộng 2.
 const a=local.find(n=>n.id==='wokwi_n14_engine'),b=old.find(n=>n.id==='wokwi_n14_engine'); // Khai báo a để lưu kết quả local.find; Khai báo b để lưu kết quả old.find.
 assert.deepEqual(a.wires[1],b.wires[1]);assert.deepEqual(a.wires[2],b.wires[2]); // Đối chiếu toàn bộ cấu trúc 1 với 1.
 assert.deepEqual(a.wires[0],b.wires[0].concat('wokwi_telegram_alerts','wokwi_telegram_control')); // Đối chiếu toàn bộ cấu trúc 0 với kết quả b.wires.0.concat.
 assert.equal(local.find(n=>n.id==='wokwi_telegram_alerts').wires[0].length,0); // Xác nhận độ dài dữ liệu bằng 0.
 assert.equal(JSON.stringify(local).includes('TELEGRAM_BOT_TOKEN='),false); // Xác nhận danh sách có chuỗi "TELEGRAM_BOT_TOKEN=" bằng sai.
}); // Kết thúc bài kiểm thử.
test('high DS18B20 alerts at 60 once; recovery at 57; stale or invalid readings ignored',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=harness();h.run(h.view({ds18b20_temperature:59.99}));assert.equal(h.sent.length,0); // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 h.run(h.view({ds18b20_temperature:60})); // Gọi h.run để tiếp tục bước xử lý.
 assert.equal(h.sent.length,1);assert.match(h.sent[0].body.text,/60\.0/); // Xác nhận độ dài dữ liệu bằng 1.
 h.run(h.view({ds18b20_temperature:65}));h.run(h.view({ds18b20_temperature:57.01})); // Gọi h.run để tiếp tục bước xử lý.
 assert.equal(h.sent.length,1); // Xác nhận độ dài dữ liệu bằng 1.
 h.run(h.view({online:false,connection:'STALE',age_ms:5001,ds18b20_temperature:56})); // Gọi h.run để tiếp tục bước xử lý.
 assert.equal(h.sent.length,2);assert.match(h.sent[1].body.text,/mất kết nối/); // Xác nhận độ dài dữ liệu bằng 2.
 h.run(h.view({ds18b20_ok:false,ds18b20_temperature:56}));assert.equal(h.sent.length,2); // Gọi h.run để tiếp tục bước xử lý.
 h.run(h.view({ds18b20_temperature:57}));assert.equal(h.sent.length,3);assert.match(h.sent[2].body.text,/bình thường/); // Gọi h.run để tiếp tục bước xử lý.
 h.run(h.view({ds18b20_temperature:57}));assert.equal(h.sent.length,3); // Gọi h.run để tiếp tục bước xử lý.
}); // Kết thúc bài kiểm thử.
test('invalid/stale high values ignored; new hot episode respects cooldown',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=harness();h.run(h.view({ds18b20_temperature:60,ds18b20_ok:false})); // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 h.run(h.view({ds18b20_temperature:60,age_ms:5000}));assert.equal(h.sent.length,0); // Gọi h.run để tiếp tục bước xử lý.
 h.run(h.view({ds18b20_temperature:60}));h.run(h.view({ds18b20_temperature:57}));assert.equal(h.sent.length,2); // Gọi h.run để tiếp tục bước xử lý.
 h.run(h.view({ds18b20_temperature:60}));assert.equal(h.sent.length,2); // Gọi h.run để tiếp tục bước xử lý.
 h.run(h.view({ds18b20_temperature:57}));h.advance(60000); // Gọi h.run để tiếp tục bước xử lý.
 h.run(h.view({ds18b20_temperature:60}));assert.equal(h.sent.length,4); // Gọi h.run để tiếp tục bước xử lý.
}); // Kết thúc bài kiểm thử.
test('LWT and stale timeout share one outage; recovery needs two fresh samples',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=harness();h.run(h.view()); // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 h.run(h.view({online:false,connection:'DEVICE_OFFLINE'})); // Gọi h.run để tiếp tục bước xử lý.
 h.run(h.view({online:false,connection:'STALE',age_ms:6000})); // Gọi h.run để tiếp tục bước xử lý.
 assert.equal(h.sent.length,1); // Xác nhận độ dài dữ liệu bằng 1.
 h.run(h.view({last_valid:'2026-01-01T00:00:02Z'}));assert.equal(h.sent.length,1); // Gọi h.run để tiếp tục bước xử lý.
 h.run(h.view({last_valid:'2026-01-01T00:00:02Z'}));assert.equal(h.sent.length,1); // Gọi h.run để tiếp tục bước xử lý.
 h.run(h.view({last_valid:'2026-01-01T00:00:03Z'}));assert.equal(h.sent.length,2); // Gọi h.run để tiếp tục bước xử lý.
 assert.match(h.sent[1].body.text,/kết nối lại ổn định/); // Kiểm tra nội dung văn bản đúng mẫu quy định.
}); // Kết thúc bài kiểm thử.
test('BOOST needs accepted ACK for same UUID and Boot; pending and duplicates ignored',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=harness();const c={id:'12345678-abcd',action:'BOOST',status:'WAITING',boot:'boot1',expected:{duration:10}}; // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 h.run(h.view({commands:[c]}));assert.equal(h.sent.length,0); // Gọi h.run để tiếp tục bước xử lý.
 c.status='ACCEPTED';c.ackAt=100000;c.ack={id:c.id,boot_id:'boot2',accepted:true,duplicate:false}; // Cập nhật kết quả trạng thái bằng chuỗi "ACCEPTED".
 h.run(h.view({commands:[c]}));assert.equal(h.sent.length,0); // Gọi h.run để tiếp tục bước xử lý.
 c.ack.boot_id='boot1';h.run(h.view({commands:[c]})); // Cập nhật mã Boot bằng chuỗi "boot1".
 assert.equal(h.sent.length,1);assert.match(h.sent[0].body.text,/BOOST10/); // Xác nhận độ dài dữ liệu bằng 1.
 h.run(h.view({commands:[c]}));assert.equal(h.sent.length,1); // Gọi h.run để tiếp tục bước xử lý.
 const other={...c,id:'12345678-efgh',expected:{duration:60},ack:{id:'12345678-efgh',boot_id:'boot1',accepted:true,duplicate:true}}; // Khai báo other để lưu đối tượng dữ liệu.
 h.run(h.view({commands:[other]}));assert.equal(h.sent.length,1); // Gọi h.run để tiếp tục bước xử lý.
 other.ack.duplicate=false;h.run(h.view({commands:[other]}));assert.equal(h.sent.length,2);assert.match(h.sent[1].body.text,/BOOST60/); // Cập nhật cờ lệnh trùng bằng sai.
}); // Kết thúc bài kiểm thử.
test('Telegram API errors stay inside notification branch',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const a=harness({statusCode:401});assert.equal(a.run(a.view({ds18b20_temperature:70})),null); // Khai báo a để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 assert.equal(a.statuses.at(-1).text,'Telegram API error'); // Xác nhận nội dung văn bản bằng chuỗi "Telegram API error".
 const b=harness({requestThrows:true});assert.equal(b.run(b.view({ds18b20_temperature:70})),null); // Khai báo b để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 assert.equal(b.statuses.at(-1).text,'Telegram request error'); // Xác nhận nội dung văn bản bằng chuỗi "Telegram request error".
}); // Kết thúc bài kiểm thử.
