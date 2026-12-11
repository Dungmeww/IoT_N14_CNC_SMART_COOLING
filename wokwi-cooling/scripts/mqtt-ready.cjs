// Wait for the existing MQTT client's bounded reconnect loop. Never creates
// another client or bypasses broker/session checks.
// Chờ client MQTT hiện có kết nối trong thời hạn, không tạo client mới.
function waitForMqtt(client,{timeoutMs=60000}={}){ // Hàm waitForMqtt: xử lý waitForMqtt trong mô-đun hiện tại.
 if(client.connected)return Promise.resolve(); // Chỉ xử lý nhánh này khi cờ đã kết nối.
 return new Promise((resolve,reject)=>{ // Trả về kết quả Promise cho nơi gọi.
  let lastError; // Khai báo lastError cho bước xử lý sau.
  // Bỏ timer và listener tạm sau khi hoàn thành.
  const cleanup=()=>{clearTimeout(timer);client.off('connect',connected);client.off('error',error);client.off('end',ended);}; // Khai báo cleanup để lưu hàm xử lý.
  const connected=()=>{cleanup();resolve();}; // Khai báo cờ đã kết nối để lưu hàm xử lý.
  const error=e=>{lastError=e;}; // Hàm error: tạo đối tượng lỗi với mã xử lý phù hợp.
  // Hủy chờ nếu client đã được đóng.
  const ended=()=>{cleanup();reject(Error('MQTT startup cancelled: client ended'));}; // Khai báo ended để lưu hàm xử lý.
  const timer=setTimeout(()=>{cleanup();reject(Error('MQTT startup timeout after '+timeoutMs+'ms'+(lastError?': '+lastError.message:'')));},timeoutMs); // Khai báo bộ hẹn giờ để lưu kết quả setTimeout.
  client.on('connect',connected);client.on('error',error);client.on('end',ended); // Đăng ký xử lý sự kiện connect.
 }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc hàm waitForMqtt.
module.exports={waitForMqtt}; // Cập nhật exports bằng đối tượng dữ liệu.
