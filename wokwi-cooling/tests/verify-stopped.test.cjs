const {test}=require('node:test'),assert=require('node:assert/strict'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert.
const {isDead,findSignal}=require('../scripts/verify-stopped.cjs'); // Nạp ../scripts/verify-stopped.cjs để sử dụng isDead, findSignal.
test('PID absence must be ESRCH; access denial or missing metadata never counts as a stopped process',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 assert.equal(isDead(123,()=>{}),false);assert.equal(isDead(123,()=>{throw Object.assign(Error(),{code:'ESRCH'});}),true); // Xác nhận kết quả isDead bằng sai.
 assert.throws(()=>isDead(123,()=>{throw Object.assign(Error(),{code:'EPERM'});}),/Cannot verify/);assert.throws(()=>isDead(undefined),/owner PID/); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
}); // Kết thúc bài kiểm thử.
test('Ctrl+C proof must match the actual launcher PID, SIGINT and current startup',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const opened={at:'2026-11-27T10:00:00Z',owners:{launcher:42}}; // Khai báo opened để lưu đối tượng dữ liệu.
 const e={event:'signal',signal:'SIGINT',pid:42,at:'2026-11-27T10:01:00Z'};assert.equal(findSignal([e],opened),e); // Khai báo e để lưu đối tượng dữ liệu.
 assert.equal(findSignal([{...e,pid:43},{...e,signal:'SIGTERM'},{...e,at:'2026-11-27T09:00:00Z'}],opened),undefined); // Xác nhận kết quả findSignal bằng undefined.
}); // Kết thúc bài kiểm thử.
