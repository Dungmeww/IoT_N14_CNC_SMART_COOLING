const {test}=require('node:test'),assert=require('node:assert/strict'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert.
const {readbackBudget,hasRecentReadback}=require('../scripts/acceptance-health.cjs'); // Nạp ../scripts/acceptance-health.cjs để sử dụng readbackBudget, hasRecentReadback.
test('readback budget follows real frame cadence; slow Wokwi is not mistaken for a frozen sensor',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const frames=[1,2,3,4].map(seq=>({boot_id:'unit',seq,received_at:seq*2600}));const budget=readbackBudget(frames,'unit');assert.equal(budget,9200); // Khai báo frames để lưu kết quả .map.
 assert.equal(hasRecentReadback([{type:'readback',boot:'unit',at:new Date(10000).toISOString()}],'unit',15240,budget),true); // Xác nhận kết quả hasRecentReadback bằng đúng.
}); // Kết thúc bài kiểm thử.
test('no echo, wrong boot, future timestamps or a long frozen sensor still fail',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const e=[{type:'readback',boot:'unit',at:new Date(10000).toISOString()}];assert.equal(hasRecentReadback([],'unit',11000,6000),false);assert.equal(hasRecentReadback(e,'other',11000,6000),false);assert.equal(hasRecentReadback(e,'unit',9000,6000),false);assert.equal(hasRecentReadback(e,'unit',610000,6000),false); // Khai báo e để lưu danh sách 1 mục.
}); // Kết thúc bài kiểm thử.
