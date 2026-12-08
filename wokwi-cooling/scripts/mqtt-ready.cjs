// Wait for the existing MQTT client's bounded reconnect loop. Never creates
// another client or bypasses broker/session checks.
// Chờ client MQTT hiện có kết nối trong thời hạn, không tạo client mới.
function waitForMqtt(client,{timeoutMs=60000}={}){
 if(client.connected)return Promise.resolve();
 return new Promise((resolve,reject)=>{
  let lastError;
  // Bỏ timer và listener tạm sau khi hoàn thành.
  const cleanup=()=>{clearTimeout(timer);client.off('connect',connected);client.off('error',error);client.off('end',ended);};
  const connected=()=>{cleanup();resolve();};
  const error=e=>{lastError=e;};
  // Hủy chờ nếu client đã được đóng.
  const ended=()=>{cleanup();reject(Error('MQTT startup cancelled: client ended'));};
  const timer=setTimeout(()=>{cleanup();reject(Error('MQTT startup timeout after '+timeoutMs+'ms'+(lastError?': '+lastError.message:'')));},timeoutMs);
  client.on('connect',connected);client.on('error',error);client.on('end',ended);
 });
}
module.exports={waitForMqtt};
