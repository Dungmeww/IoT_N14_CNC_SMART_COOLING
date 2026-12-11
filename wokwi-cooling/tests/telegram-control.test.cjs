const {test}=require('node:test'); // Nạp node:test để sử dụng test.
const assert=require('node:assert/strict'); // Nạp node:assert/strict để sử dụng assert.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'); // Nạp node:vm để sử dụng vm; Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path.
const code=fs.readFileSync(path.join(__dirname,'../node-red/telegram-control.js'),'utf8'); // Khai báo mã kết quả hoặc mã nguồn để lưu kết quả fs.readFileSync.
function harness({serverOffset=0}={}){ // Hàm harness: tạo môi trường chạy độc lập để kiểm logic.
 let now=100000,updates=[],cache={},disk={},sent=[],commands=[]; // Khai báo thời điểm hiện tại để lưu 100000; Khai báo updates để lưu danh sách 0 mục; Khai báo cache để lưu đối tượng dữ liệu; Khai báo disk để lưu đối tượng dữ liệu; Khai báo sent để lưu danh sách 0 mục; Khai báo danh sách lệnh để…
 const view={online:true,connection:'ONLINE',age_ms:0,boot_id:'boot-a',ds18b20_ok:true,ds18b20_temperature:50,pwm:70,state:'AUTO',mode:'AUTO',boost_remaining_ms:0,commands:[]}; // Khai báo dữ liệu Monitor để lưu đối tượng dữ liệu.
 const https={request(options,callback){ // Khai báo https để lưu đối tượng dữ liệu.
  const request={on(){return request;},destroy(){},end(body){ // Khai báo yêu cầu xử lý để lưu đối tượng dữ liệu.
   const method=options.path.split('/').at(-1); // Khai báo method để lưu kết quả .at.
   if(method==='sendMessage')sent.push(JSON.parse(body).text); // Chỉ xử lý nhánh này khi method bằng chuỗi "sendMessage".
   const response={headers:{date:new Date(now+serverOffset).toUTCString()},on(event,handler){if(event==='data')handler(JSON.stringify({ok:true,result:method==='getUpdates'?updates: {}}));if(event==='end')handler();return response;},statusCode:200}; // Khai báo phản hồi để lưu đối tượng dữ liệu.
   callback(response); // Gọi callback để tiếp tục bước xử lý.
  }};return request; // Trả về yêu cầu xử lý cho nơi gọi.
 }}; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 const io={readFileSync(file){if(!disk[file]){const error=Error();error.code='ENOENT';throw error;}return disk[file];},writeFileSync(f,v){disk[f]=v;},renameSync(from,to){disk[to]=disk[from];delete disk[from];}}; // Khai báo io để lưu đối tượng dữ liệu.
 const fn=vm.compileFunction(code,['msg','context','env','node','telegramHttps','telegramFs','Buffer','Date','CURSOR_FILE']); // Khai báo fn để lưu kết quả vm.compileFunction.
 const context={get:k=>cache[k],set:(k,v)=>cache[k]=v}; // Khai báo context để lưu đối tượng dữ liệu.
 const run=()=>fn({payload:view},context,{get:()=> 'test-token'},{status(){},send:c=>commands.push(c)},https,io,Buffer,class extends Date{static now(){return now;}},'cursor.json'); // Khai báo run để lưu hàm xử lý.
 const message=(id,text,extra={})=>({update_id:id,message:{date:Math.floor((now+serverOffset)/1000),text,chat:{id:9261430046,type:'private'},from:{id:9261430046,is_bot:false},...extra}}); // Khai báo message để lưu hàm xử lý.
 return {run,view,sent,commands,message,setUpdates:a=>updates=a,advance:ms=>now+=ms,disk}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm harness.
test('fresh Telegram commands work with slow or fast Windows clocks while queued old commands remain blocked',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 for(const serverOffset of [7000,3600000,-3600000]){ // Duyệt từng mục trong danh sách 3 mục để xử lý độc lập.
  const h=harness({serverOffset}); // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
  h.setUpdates([h.message(1,'/boost 10')]);h.run(); // Gọi h.setUpdates để tiếp tục bước xử lý.
  assert.equal(h.commands.length,1,'fresh command accepted despite local clock skew'); // Xác nhận độ dài dữ liệu bằng 1.
  h.advance(40000); // Gọi h.advance để tiếp tục bước xử lý.
  h.setUpdates([h.message(2,'/auto',{date:Math.floor((100000+serverOffset)/1000)})]);h.run(); // Gọi h.setUpdates để tiếp tục bước xử lý.
  assert.equal(h.commands.length,1);assert.match(h.sent.at(-1),/Lệnh đã cũ/); // Xác nhận độ dài dữ liệu bằng 1.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
}); // Kết thúc bài kiểm thử.
test('authorized fresh command executes once, reports ACK then execution and final measured temperature',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=harness();h.setUpdates([h.message(1,'/boost 10')]);h.run(); // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 assert.equal(h.commands.length,1);assert.equal(h.commands[0].payload,'BOOST');assert.equal(JSON.parse(h.disk['cursor.json']).offset,2); // Xác nhận độ dài dữ liệu bằng 1.
 h.advance(1100);h.run();assert.equal(h.commands.length,1); // Gọi h.advance để tiếp tục bước xử lý.
 h.view.commands=[{id:'uuid',telegramRequestId:'1',source:'telegram',boot:'boot-a',action:'BOOST',status:'ACCEPTED',execution:'WAITING_TELEMETRY'}]; // Cập nhật danh sách lệnh bằng danh sách 1 mục.
 h.run();assert.match(h.sent.at(-1),/chờ telemetry/); // Gọi h.run để tiếp tục bước xử lý.
 h.view.commands[0].execution='CONFIRMED';h.view.mode='BOOST';h.view.boost_remaining_ms=9000;h.view.pwm=100;h.run();assert.match(h.sent.at(-1),/telemetry ESP32 đã xác nhận/); // Cập nhật execution bằng chuỗi "CONFIRMED".
 h.view.mode='AUTO';h.view.boost_remaining_ms=0;h.view.ds18b20_temperature=47;h.run();assert.match(h.sent.at(-1),/50 → 47/); // Cập nhật mode bằng chuỗi "AUTO".
}); // Kết thúc bài kiểm thử.
test('wrong chat, stale, edited updates and offline commands cannot emit MQTT actions',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=harness();h.setUpdates([h.message(1,'/auto',{chat:{id:123,type:'private'}}),h.message(2,'/auto',{date:1}),{update_id:3,edited_message:h.message(0,'/auto').message}]);h.run();assert.equal(h.commands.length,0); // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 h.advance(1100);h.view.online=false;h.setUpdates([h.message(4,'/auto')]);h.run();assert.equal(h.commands.length,0);assert.match(h.sent.at(-1),/offline/); // Gọi h.advance để tiếp tục bước xử lý.
}); // Kết thúc bài kiểm thử.
test('status replies without a command, invalid durations are rejected and rejection never reports success',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const h=harness();h.setUpdates([h.message(1,'/status'),h.message(2,'/boost 999'),h.message(3,'/auto')]);h.run();assert.equal(h.commands.length,1);assert.match(h.sent[0],/DS18B20/); // Khai báo h để lưu kết quả tạo môi trường chạy độc lập để kiểm logic.
 h.view.commands=[{telegramRequestId:'3',source:'telegram',boot:'boot-a',status:'REJECTED',execution:'WAITING_TELEMETRY'}];h.run();assert.match(h.sent.at(-1),/từ chối/); // Cập nhật danh sách lệnh bằng danh sách 1 mục.
}); // Kết thúc bài kiểm thử.
