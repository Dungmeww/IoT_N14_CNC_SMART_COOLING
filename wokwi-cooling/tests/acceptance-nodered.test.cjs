const {test}=require('node:test'),assert=require('node:assert/strict'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert.
const {probePlan,removeProbe}=require('../scripts/acceptance-nodered.cjs'); // Nạp ../scripts/acceptance-nodered.cjs để sử dụng probePlan, removeProbe.
const cfg={broker:'unit-broker',brokerPort:1883,topicRoot:'unit/cnc'}; // Khai báo cấu hình để lưu đối tượng dữ liệu.
const original=[{id:'broker',type:'mqtt-broker',broker:'unit-broker',port:'1883'},{id:'telemetry',type:'mqtt in',topic:'unit/cnc/telemetry',broker:'broker'}]; // Khai báo original để lưu danh sách 2 mục.
test('connection probe adds isolated action nodes without changing originals or publishing telemetry',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const before=JSON.stringify(original),plan=probePlan(original,cfg);assert.equal(JSON.stringify(original),before);assert.equal(plan.added.length,4); // Khai báo dữ liệu trước thao tác để lưu kết quả JSON.stringify; Khai báo kế hoạch biên dịch để lưu kết quả probePlan.
 for(const n of plan.added.filter(n=>n.type==='inject')){assert.deepEqual(n.props.map(p=>p.v),[n.name]);assert.equal(n.once,false);assert.equal(n.repeat,'');} // Duyệt từng mục trong kết quả plan.added.filter để xử lý độc lập.
 const out=plan.added.find(n=>n.type==='mqtt out');assert.equal(out.broker,'broker');assert.equal(out.topic,'');assert.deepEqual(removeProbe(plan.flows,plan,original),original); // Khai báo kết quả đầu ra để lưu kết quả plan.added.find.
}); // Kết thúc bài kiểm thử.
test('probe refuses wrong project and restoration refuses concurrent edits',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 assert.throws(()=>probePlan(original,{...cfg,topicRoot:'other'}),/Expected project/);const plan=probePlan(original,cfg); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
 assert.throws(()=>removeProbe([...plan.flows,{id:'external',type:'comment'}],plan,original),/Concurrent flow/); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
 const modified=JSON.parse(JSON.stringify(plan.flows));modified.find(n=>n.type==='inject').name='changed';assert.throws(()=>removeProbe(modified,plan,original),/Probe changed/); // Khai báo modified để lưu kết quả JSON.parse.
}); // Kết thúc bài kiểm thử.
