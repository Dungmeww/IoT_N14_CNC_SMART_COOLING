const {test}=require('node:test'),assert=require('node:assert/strict'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert.
const {createDashboard,consoleRecorder}=require('../scripts/acceptance-browser.cjs'); // Nạp ../scripts/acceptance-browser.cjs để sử dụng createDashboard, consoleRecorder.
test('Dashboard uses an explicit context on the same browser, never the owned Wokwi context',async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const calls=[],dash={goto:async url=>calls.push(url)},context={newPage:async()=>dash,close:async()=>calls.push('close')}; // Khai báo calls để lưu danh sách 0 mục; Khai báo dash để lưu đối tượng dữ liệu; Khai báo context để lưu đối tượng dữ liệu.
 const browser={newContext:async()=>{calls.push('newContext');return context;}}; // Khai báo browser để lưu đối tượng dữ liệu.
 const wokwi={context:()=>({browser:()=>browser,newPage:()=>{throw Error('Please use browser.newContext()');}}),bringToFront:async()=>calls.push('Wokwi foreground')}; // Khai báo wokwi để lưu đối tượng dữ liệu.
 const result=await createDashboard(wokwi,'http://127.0.0.1:1882/dashboard/cnc');assert.equal(result.page,dash);assert.equal(result.context,context);assert.deepEqual(calls,['newContext','http://127.0.0.1:1882/dashboard/cnc','Wokwi foreground']); // Khai báo kết quả xử lý để lưu kết quả createDashboard.
}); // Kết thúc bài kiểm thử.
test('failed Dashboard navigation closes only its new context',async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 let closed=0;const wokwi={context:()=>({browser:()=>({newContext:async()=>({newPage:async()=>({goto:async()=>{throw Error('unavailable');}}),close:async()=>closed++})})})}; // Khai báo cờ đã đóng để lưu 0.
 await assert.rejects(createDashboard(wokwi,'http://127.0.0.1:1882/dashboard/cnc'),/unavailable/);assert.equal(closed,1); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
}); // Kết thúc bài kiểm thử.
test('console flood is bounded and later page errors are still counted',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const report={},emitted=[];let time=0;const record=consoleRecorder(report,e=>emitted.push(e),()=>++time); // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu; Khai báo emitted để lưu danh sách 0 mục.
 for(let i=0;i<10000;i++)record('console','APP_CPU repeated');assert.equal(report.console.length,1);assert.equal(report.console[0].count,10000);assert.equal(emitted.length,101); // Lặp các bước xử lý trong giới hạn bộ đếm hoặc điều kiện đã đặt.
 for(let i=0;i<300;i++)record('console','unique'+i);record('pageerror','new failure after cap');assert.equal(report.console.length,200);assert.equal(report.pageerror_total,1);assert.ok(report.console_overflow>0); // Lặp các bước xử lý trong giới hạn bộ đếm hoặc điều kiện đã đặt.
}); // Kết thúc bài kiểm thử.
