// Wait for the existing MQTT client's bounded reconnect loop. Never creates
// another client or bypasses broker/session checks.
function waitForMqtt(client,{timeoutMs=60000}={}){
 if(client.connected)return Promise.resolve();
 return new Promise((resolve,reject)=>{
  let lastError;
  const cleanup=()=>{clearTimeout(timer);client.off('connect',connected);client.off('error',error);client.off('end',ended);};
  const connected=()=>{cleanup();resolve();};
  const error=e=>{lastError=e;};
  const ended=()=>{cleanup();reject(Error('MQTT startup cancelled: client ended'));};
  const timer=setTimeout(()=>{cleanup();reject(Error('MQTT startup timeout after '+timeoutMs+'ms'+(lastError?': '+lastError.message:'')));},timeoutMs);
  client.on('connect',connected);client.on('error',error);client.on('end',ended);
 });
}
module.exports={waitForMqtt};
