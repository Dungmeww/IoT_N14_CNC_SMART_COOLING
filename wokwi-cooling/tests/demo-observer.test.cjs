'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const {test} = require('node:test'); // Nạp node:test để sử dụng test.
const assert = require('node:assert/strict'); // Nạp node:assert/strict để sử dụng assert.
const http = require('node:http'); // Nạp node:http để sử dụng http.
const path = require('node:path'); // Nạp node:path để sử dụng path.
const {createDemoMiddleware} = require('../node-red/demo-observer.cjs'); // Nạp ../node-red/demo-observer.cjs để sử dụng createDemoMiddleware.
const {derive} = require('../node-red/demo/model.js'); // Nạp ../node-red/demo/model.js để sử dụng derive.

function view() { // Hàm view: xử lý dữ liệu Monitor trong mô-đun hiện tại.
  return {source:'WOKWI',device_id:'n14-cnc-01',boot_id:'boot-a',online:true,broker:true, // Trả về đối tượng dữ liệu cho nơi gọi.
    last_valid:new Date(10000).toISOString(),ds18b20_ok:true,ds18b20_temperature:41,pwm_raw:90, // Đặt trường last_valid của đối tượng dữ liệu hoặc cấu hình.
    chart:[{boot:'boot-a',at:8000,seq:10,ds18b20:45.5,pwm:52.2,state:'AUTO'}, // Đặt trường chart của đối tượng dữ liệu hoặc cấu hình.
      {boot:'boot-a',at:9000,seq:11,ds18b20:41,pwm:100,state:'BOOST'}, // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
      {boot:'boot-a',at:10000,seq:12,ds18b20:41,pwm:35.3,state:'AUTO'}], // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
    commands:[{id:'cmd-a',boot:'boot-a',seq:10,sentAt:8500,action:'BOOST',status:'ACCEPTED', // Đặt trường danh sách lệnh của đối tượng dữ liệu hoặc cấu hình.
      execution:'CONFIRMED',expected:{boot_id:'boot-a',duration:10}, // Đặt trường execution của đối tượng dữ liệu hoặc cấu hình.
      ack:{device_id:'n14-cnc-01',id:'cmd-a',boot_id:'boot-a',accepted:true,duplicate:false}}]}; // Đặt trường ack của đối tượng dữ liệu hoặc cấu hình.
} // Kết thúc hàm view.
test('same-Boot ACK, real DS samples and actual AUTO are separate evidence', () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const v=view(), d=derive(v,10500,10500,true); // Khai báo v để lưu kết quả view; Khai báo d để lưu kết quả derive.
  assert.equal(d.live,true);assert.equal(d.temperature,41);assert.equal(d.pwm,90); // Xác nhận cờ bật kiểm thử thật bằng đúng.
  assert.equal(d.steps.filter(x=>x.state==='done').length,5); // Xác nhận độ dài dữ liệu bằng 5.
  assert.deepEqual(d.cooling,{before:45.5,minimum:41}); // Đối chiếu toàn bộ cấu trúc cooling với đối tượng dữ liệu.
  v.commands[0].ack.boot_id='old';assert.equal(derive(v,10500,10500,true).steps[1].state,'waiting'); // Cập nhật mã Boot bằng chuỗi "old".
  v.commands[0].status='TIMEOUT';assert.equal(derive(v,10500,10500,true).steps[1].state,'warning'); // Cập nhật kết quả trạng thái bằng chuỗi "TIMEOUT".
  v.chart=v.chart.filter(p=>p.state!=='BOOST'); // Cập nhật chart bằng kết quả v.chart.filter.
  const missing=derive(v,10500,10500,true);assert.equal(missing.cooling,null); // Khai báo missing để lưu kết quả derive.
  assert.equal(missing.steps[2].state,'waiting');assert.equal(missing.steps[4].state,'waiting'); // Xác nhận trạng thái bằng chuỗi "waiting".
}); // Kết thúc bài kiểm thử.
test('fresh HTTP cannot turn stale/invalid DS into live data; old Boot history is excluded', () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const v=view();assert.equal(derive(v,16000,16000,true).live,false); // Khai báo v để lưu kết quả view.
  assert.equal(derive(v,10500,10500,false).pwm,null); // Xác nhận công suất quạt bằng null.
  v.ds18b20_ok=false;assert.equal(derive(v,10500,10500,true).temperature,null); // Cập nhật cờ DS18B20 hợp lệ bằng sai.
  v.boot_id='boot-b';const next=derive(v,10500,10500,true); // Cập nhật mã Boot bằng chuỗi "boot-b".
  assert.equal(next.chart.length,0);assert.equal(next.command,null); // Xác nhận độ dài dữ liệu bằng 0.
}); // Kết thúc bài kiểm thử.
test('HTTP observer is GET/HEAD only, reads the actual Dashboard cache and leaves it intact', async () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const store=require(path.join(path.dirname(require.resolve('@flowfuse/node-red-dashboard/package.json')),'nodes/store/data.js')); // Nạp mô-đun để sử dụng store.
  // A separate in-process cache; never a running Node-RED, MQTT or private store.
  store.setConfig({util:{cloneMessage:structuredClone},plugins:{getByType:()=>[]}}); // Gọi store.setConfig để tiếp tục bước xử lý.
  const payload=view();store.save({acceptsClientConfig:[]},{id:'wokwi_n14_dashboard',type:'ui-template'},{payload}); // Khai báo nội dung bản tin để lưu kết quả view.
  const before=JSON.stringify(store.get('wokwi_n14_dashboard')); // Khai báo dữ liệu trước thao tác để lưu kết quả JSON.stringify.
  const middleware=createDemoMiddleware(); // Khai báo middleware để lưu kết quả createDemoMiddleware.
  const server=http.createServer((req,res)=>middleware(req,res,()=>{res.writeHead(418);res.end('existing route');})); // Khai báo máy chủ để lưu kết quả http.createServer.
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve)); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
  const base='http://127.0.0.1:'+server.address().port; // Khai báo base để lưu chuỗi "http://127.0.0.1:" cộng cổng mạng.
  try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    const r=await fetch(base+'/cnc-demo/state.json'), body=await r.json(); // Khai báo r để lưu kết quả fetch; Khai báo body để lưu kết quả r.json.
    assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(body.view,payload); // Xác nhận kết quả trạng thái bằng 200.
    for(const method of ['POST','PUT','DELETE']) assert.equal((await fetch(base+'/cnc-demo/state.json',{method})).status,405); // Duyệt từng mục trong danh sách 3 mục để xử lý độc lập.
    assert.equal((await fetch(base+'/cnc-demo/private.dpapi')).status,404); // Xác nhận kết quả trạng thái bằng 404.
    assert.equal((await fetch(base+'/flows')).status,418); // Xác nhận kết quả trạng thái bằng 418.
    for(const asset of ['','/','/app.js','/model.js','/machine.js','/style.css']) assert.equal((await fetch(base+'/cnc-demo'+asset)).status,200); // Duyệt từng mục trong danh sách 6 mục để xử lý độc lập.
    assert.equal(JSON.stringify(store.get('wokwi_n14_dashboard')),before); // Xác nhận kết quả JSON.stringify bằng dữ liệu trước thao tác.
    store.clear('wokwi_n14_dashboard');assert.equal((await (await fetch(base+'/cnc-demo/state.json')).json()).view,null); // Gọi store.clear để tiếp tục bước xử lý.
  } finally { server.closeAllConnections();await new Promise(resolve=>server.close(resolve)); } // Gọi server.closeAllConnections để tiếp tục bước xử lý.
}); // Kết thúc bài kiểm thử.
