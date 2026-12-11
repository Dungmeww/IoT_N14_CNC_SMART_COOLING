const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert; Nạp node:events để sử dụng EventEmitter.
const {waitForMqtt}=require('../scripts/mqtt-ready.cjs'); // Nạp ../scripts/mqtt-ready.cjs để sử dụng waitForMqtt.
test('startup tolerates transient connack failures and resolves on the same client reconnect',async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const c=new EventEmitter(),pending=waitForMqtt(c,{timeoutMs:1000}); // Khai báo c để lưu kết quả EventEmitter; Khai báo các yêu cầu đang chờ để lưu kết quả waitForMqtt.
 c.emit('error',Error('connack timeout'));c.emit('close');c.emit('error',Error('temporary network failure'));c.emit('connect'); // Gọi c.emit để tiếp tục bước xử lý.
 await pending;for(const name of ['error','connect','end'])assert.equal(c.listenerCount(name),0); // Chờ hoàn tất: Sử dụng các yêu cầu đang chờ cho biểu thức đang xử lý.
}); // Kết thúc bài kiểm thử.
test('startup deadline reports the real last error and removes temporary listeners',async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const c=new EventEmitter(),pending=waitForMqtt(c,{timeoutMs:10});c.emit('error',Error('connack timeout')); // Khai báo c để lưu kết quả EventEmitter; Khai báo các yêu cầu đang chờ để lưu kết quả waitForMqtt.
 await assert.rejects(pending,/timeout after 10ms: connack timeout/); // Chờ hoàn tất: Xác nhận thao tác bất đồng bộ bị từ chối đúng cách.
 for(const name of ['error','connect','end'])assert.equal(c.listenerCount(name),0); // Duyệt từng mục trong danh sách 3 mục để xử lý độc lập.
}); // Kết thúc bài kiểm thử.
test('owned client shutdown cancels startup without waiting for the deadline',async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const c=new EventEmitter(),pending=waitForMqtt(c,{timeoutMs:1000});c.emit('end');await assert.rejects(pending,/cancelled/); // Khai báo c để lưu kết quả EventEmitter; Khai báo các yêu cầu đang chờ để lưu kết quả waitForMqtt.
 assert.equal(c.eventNames().length,0); // Xác nhận độ dài dữ liệu bằng 0.
}); // Kết thúc bài kiểm thử.
test('already connected client requires no retry or additional listener',async()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const c=new EventEmitter();c.connected=true;await waitForMqtt(c);assert.equal(c.eventNames().length,0); // Khai báo c để lưu kết quả EventEmitter.
}); // Kết thúc bài kiểm thử.
