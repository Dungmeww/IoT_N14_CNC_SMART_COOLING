// Transport only. The single thermal integrator lives in ESP32 firmware.
// Never publishes telemetry, integrates temperature, or reacts to BOOST/ACK.
const {serialPanel}=require('./session-files.cjs');
const {projectUrl}=require('../config.json');
const isProject=page=>page.url().split(/[?#]/)[0]===projectUrl;
const STALE_MS=5000;
// Cổng an toàn: chỉ cho cập nhật ds1 khi phiên MODEL còn hợp lệ.
class SensorBridgeGate {
 constructor(deviceId,now=Date.now){this.deviceId=deviceId;this.now=now;this.connected=false;this.generation=0;this.oldBoots=new Set();this.reset('waiting');}
 reset(reason){this.generation++;this.latest=null;this.confirmed=0;this.reason=reason;this.received=0;}
 connection(up){this.connected=up;this.reset(up?'waiting for fresh data':'MQTT disconnected');}
 // Kiểm telemetry đúng thiết bị, Boot, seq, nguồn và giới hạn số đo.
 accept(d,{retain=false}={}){
  if(!this.connected||retain)return null;
  const n=(v,lo,hi)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;
  if(!d||d.device_id!==this.deviceId)return null;
  if(d.schema!==1||d.source!=='WOKWI'||d.firmware_revision!=='ds-loop-v1'||typeof d.boot_id!=='string'||!d.boot_id||d.boot_id.length>64||
   !Number.isSafeInteger(d.seq)||d.seq<0||!Number.isSafeInteger(d.uptime_ms)||!n(d.uptime_ms,0,4294967295)||
   d.control_source!=='SENSOR'||d.temperature_source!=='DS18B20_WOKWI'||!['MODEL','MANUAL'].includes(d.sensor_drive)||
   !Number.isInteger(d.pwm_raw)||!n(d.pwm_raw,0,255)||!n(d.pwm,0,100)||Math.abs(d.pwm-d.pwm_raw/255*100)>0.11||
   !n(d.chip_temperature,-55,125)||d.chip_temperature_source!=='THERMAL_MODEL'||!n(d.heat_watts,0,500)||!n(d.ambient_temperature,-55,125)||
   d.sensor_ok!==true||d.ds18b20_ok!==true||!n(d.ds18b20_temperature,-55,125)||d.temperature!==d.ds18b20_temperature||!n(d.filtered,-55,125)||
   !['AUTO','BOOST','OVERHEAT'].includes(d.state)||!['AUTO','BOOST'].includes(d.mode)) {this.reset('invalid/fault/out-of-range telemetry');return null;}
  if(this.oldBoots.has(d.boot_id)){this.reset('old/conflicting boot');return null;}
  const prev=this.session;
  if(prev&&d.boot_id===prev.boot_id&&(d.seq<=prev.seq||d.uptime_ms<=prev.uptime_ms))return null;
  if(prev&&d.boot_id!==prev.boot_id){this.oldBoots.add(prev.boot_id);this.reset('device boot changed');}
  if(prev&&d.sensor_drive!==prev.sensor_drive)this.reset('sensor drive changed');
  if(this.received&&this.now()-this.received>=STALE_MS)this.reset('stale telemetry');
  // generation identifies a safety epoch, not each telemetry sample. Fresh
  // frames from the same boot/mode must not starve the sole in-flight UI write.
  // reset() still invalidates writes on mode/boot change, fault, stale or close.
  this.latest=this.session=d;this.received=this.now();this.confirmed++;
  this.reason=d.sensor_drive==='MANUAL'?'manual sensor control':this.confirmed<2?'confirming fresh session':'model sensor control';
  return this.canWrite()?{...d,generation:this.generation}:null;
 }
 // Cần hai mẫu mới, MODEL, MQTT kết nối và đúng thế hệ quyền ghi.
 canWrite(token=this.generation){return this.connected&&this.confirmed>=2&&this.latest?.sensor_drive==='MODEL'&&this.now()-this.received<STALE_MS&&token===this.generation;}
}
async function temperatureSlider(page){
 const part=page.locator('[id="ds1"]');
 if(await part.count()!==1)throw Error('Expected exactly one DS18B20 ds1');
 const slider=page.locator('input[type="range"]');
 if(await slider.count()!==1||!await slider.isVisible())await part.click({timeout:1500});
 await slider.waitFor({state:'visible',timeout:1500});
 if(await slider.count()!==1)throw Error('Ambiguous temperature control; bridge stopped');
 const b=await slider.evaluate(e=>({min:Number(e.min),max:Number(e.max),step:Number(e.step)}));
 if(b.min!==-55||b.max!==125||!Number.isFinite(b.step)||b.step<=0||b.step>1)throw Error('Unrecognized DS18B20 temperature slider');
 return slider;
}
async function localSession(page,d){
 if(page.isClosed()||!isProject(page)||!await page.getByRole('button',{name:'Stop the simulation',exact:true}).isVisible())return false;
 const text=await serialPanel(page).textContent({timeout:1000});
 const rows=[...(text||'').matchAll(/seq=(\d+)\s+uptime_ms=(\d+)\s+boot=([\w-]+)/g)];
 const row=rows.at(-1);
 return !!row&&row[3]===d.boot_id&&Number(row[1])>=d.seq&&Number(row[1])-d.seq<=3&&Math.abs(Number(row[2])-d.uptime_ms)<=3500;
}
async function setTemperature(page,target,guard){
 if(!isProject(page))throw Error('Unexpected Wokwi project URL');
 const slider=await temperatureSlider(page);
 const {min,step}=await slider.evaluate(e=>({min:Number(e.min),step:Number(e.step)}));
 const quantized=min+Math.round((target-min)/step)*step;
 const before=Number(await slider.inputValue());
 if(!Number.isFinite(target)||target<-55||target>125)throw Error('Model exceeds DS18B20 range; no clamping');
 if(!await guard())return null;
 // Operate the verified public range control atomically. Per-key RPCs could be
 // interrupted by each new telemetry frame, leaving the physical sensor behind.
 // This does not access Wokwi internals or publish/replace sensor telemetry.
 if(!isProject(page))throw Error('Wokwi project changed before slider update');
 await slider.evaluate((e,value)=>{
  const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
  setter.call(e,String(value));
  e.dispatchEvent(new Event('input',{bubbles:true}));
  e.dispatchEvent(new Event('change',{bubbles:true}));
 },quantized);
 if(!await guard())return null;
 const after=Number(await slider.inputValue());
 if(Math.abs(after-quantized)>step/2+1e-6)throw Error('Slider did not confirm the model target');
 return {before,after,target};
}
// Cầu nối chỉ đưa nhiệt mô hình từ ESP32 vào ds1; không tự tính nhiệt hay gửi telemetry.
async function attachDs18b20Bridge(page,client,{topicRoot,deviceId,onEvent=console.log,now=Date.now,checkSession=localSession,write=setTemperature}={}){
 const gate=new SensorBridgeGate(deviceId,now);let busy=false,disposed=false,fault=false,faultReason='',sourceRequest=null,pendingReadback=null;const seenSources=new Set();
 gate.connection(client.connected===true);
 const note=(type,extra={})=>onEvent({at:new Date(now()).toISOString(),type,...extra});
 // Tạm dừng và hủy readback/quyền ghi của thế hệ trước.
 const stop=reason=>{pendingReadback=null;gate.reset(reason);note('paused',{reason});};
 const fail=reason=>{fault=true;faultReason=reason;stop(reason);};
 // Sau reconnect phải xác nhận lại bằng hai khung telemetry mới.
 const onConnect=()=>{pendingReadback=null;sourceRequest=null;gate.connection(true);note('waiting',{reason:'MQTT reconnected; need two fresh frames'});};
 const onClose=()=>{pendingReadback=null;sourceRequest=null;gate.connection(false);note('paused',{reason:gate.reason});};
 const handler=async(topic,bytes,packet={})=>{
  if(disposed||packet.retain||bytes.length>8192)return;
  let d;try{d=JSON.parse(bytes.toString());}catch{if(topic===topicRoot+'/telemetry')stop('invalid JSON');return;}
  if(!d||typeof d!=='object'){if(topic===topicRoot+'/telemetry')stop('invalid telemetry object');return;}
  if(d.device_id!==deviceId)return;
  if(topic===topicRoot+'/status'&&d.online===false){sourceRequest=null;stop('device offline');return;}
  // Nhận yêu cầu đổi nguồn để nhả quyền ngay khi chuyển MANUAL.
  if(topic===topicRoot+'/cmd/simulation'&&['MANUAL','SENSOR','MODEL','THERMAL_SIM'].includes(d.control_source)){
   if(typeof d.id!=='string'||!d.id.length||d.id.length>64)return;
   if(d.boot_id&&gate.session&&d.boot_id!==gate.session.boot_id)return;
   const key=(d.boot_id||gate.session?.boot_id||'')+':'+d.id;
   if(d.id&&seenSources.has(key))return;
   if(d.id){seenSources.add(key);if(seenSources.size>64)seenSources.delete(seenSources.values().next().value);}
   sourceRequest={id:d.id,boot:d.boot_id||gate.session?.boot_id,drive:['MANUAL','SENSOR'].includes(d.control_source)?'MANUAL':'MODEL'};
   stop(sourceRequest.drive+' requested');return;
  }
  if(topic!==topicRoot+'/telemetry')return;
  const previous=gate.session;
  const frame=gate.accept(d,packet);
  // Chờ firmware xác nhận đúng lệnh đổi nguồn, cùng Boot.
  if(sourceRequest){
   // Source execution and sensor validity are distinct. A firmware-confirmed
   // filter-reset fault can acknowledge the command, but can never enable writes
   // or clear a latched UI fault. A newer source request supersedes an older one.
   const faultConfirmation=d.schema===1&&d.source==='WOKWI'&&d.firmware_revision==='ds-loop-v1'&&d.control_source==='SENSOR'&&d.temperature_source==='DS18B20_WOKWI'&&
    d.sensor_ok===false&&d.state==='SENSOR_FAULT'&&d.pwm_raw===255&&d.temperature===null&&d.filtered===null&&
    Number.isSafeInteger(d.seq)&&Number.isSafeInteger(d.uptime_ms)&&(!previous||(d.boot_id===previous.boot_id&&d.seq>previous.seq&&d.uptime_ms>previous.uptime_ms));
   const confirmed=d.sensor_drive===sourceRequest.drive&&(!sourceRequest.boot||d.boot_id===sourceRequest.boot)&&
    (sourceRequest.id?d.last_command_id===sourceRequest.id:gate.latest===d)&&(gate.latest===d||faultConfirmation);
   if(confirmed||(gate.latest===d&&sourceRequest.boot&&d.boot_id!==sourceRequest.boot)){note('source_confirmed',{boot:d.boot_id,seq:d.seq,drive:d.sensor_drive});sourceRequest=null;}
   else {gate.reason='waiting '+sourceRequest.drive+' execution confirmation';return;}
  }
  if(gate.latest===d&&d.sensor_drive==='MANUAL'){fault=false;faultReason='';pendingReadback=null;}
  // A sensor/filter fault, source change or new boot invalidates the old
  // transport operation. Its deadline must not fault a newly confirmed epoch.
  if(pendingReadback&&pendingReadback.generation!==gate.generation){note('readback_cancelled',{boot:pendingReadback.boot,seq:pendingReadback.seq,reason:'safety epoch changed'});pendingReadback=null;}
  // Sau ghi ds1 phải có số đo DS18B20 mới xác nhận trong 4 giây.
  if(pendingReadback){
   if(d.boot_id!==pendingReadback.boot){pendingReadback=null;}
   // Chấp nhận readback cùng Boot, seq tăng và sai số tối đa 0,3°C.
   else if(frame && d.seq>pendingReadback.seq && Math.abs(d.ds18b20_temperature-pendingReadback.temperature)<=0.3){note('readback',{boot:d.boot_id,seq:d.seq,temperature:d.ds18b20_temperature});pendingReadback=null;}
   else if(now()>=pendingReadback.deadline){fail('DS18B20 did not read back the slider value; MANUAL then MODEL required');return;}
   else {gate.reason='waiting DS18B20 readback';return;}
  }
  // Không ghi khi dữ liệu chưa đạt, đang có thao tác hoặc bridge đã fault.
  if(!frame||busy||fault)return;
  busy=true;
  try{
   if(!await checkSession(page,frame)){stop('local Wokwi stopped or session mismatch');return;}
   const valid=()=>!disposed&&!fault&&!sourceRequest&&client.connected&&gate.canWrite(frame.generation);
   // Kiểm đồng thời phiên native và quyền ghi của core trước/sau thao tác.
   const guard=async()=>valid()&&await checkSession(page,frame)&&valid();
   if(!await guard())return;
   // Đưa nhiệt mô hình sang ds1, sau đó chờ ESP32 đọc lại thật.
   const changed=await write(page,frame.chip_temperature,guard);
   if(changed){pendingReadback={boot:frame.boot_id,seq:frame.seq,generation:frame.generation,temperature:changed.after,deadline:now()+4000};gate.reason='waiting DS18B20 readback';note('sensor',{boot:frame.boot_id,seq:frame.seq,...changed});}
  }catch(e){
   // A pause can race the native write after the freshness checks have passed.
   // Revoke that operation and require fresh frames before another attempt.
   if(e.message==='The matched simulator is not running'){
    stop('Wokwi paused or stopped; waiting for fresh running session');
   }else{
    fail('UI failure: '+e.message+'; switch MANUAL then MODEL to resume');note('error',{message:e.message});
   }
  }
  finally{busy=false;}
 };
 const message=(...args)=>handler(...args).catch(e=>fail(e.message));
 client.on('message',message);client.on('connect',onConnect);client.on('close',onClose);client.on('offline',onClose);
 const watchdog=setInterval(()=>{if(gate.latest&&now()-gate.received>=STALE_MS)stop('stale telemetry');},250);
 try{const grants=await client.subscribeAsync(['telemetry','status','cmd/simulation'].map(t=>topicRoot+'/'+t),{qos:1});if(grants.some(g=>g.qos===128))throw Error('MQTT subscription rejected');}
 catch(e){dispose();throw e;}
 // Dừng watchdog, bỏ listeners và thu hồi quyền ghi khi shutdown.
 function dispose(){disposed=true;stop('disposed');clearInterval(watchdog);client.off('message',message);client.off('connect',onConnect);client.off('close',onClose);client.off('offline',onClose);}
 return {dispose,get state(){return {mode:gate.latest?.sensor_drive||'UNKNOWN',reason:fault?faultReason:gate.reason,fault,busy,boot:gate.latest?.boot_id};}};
}
module.exports={SensorBridgeGate,attachDs18b20Bridge,temperatureSlider,setTemperature,localSession};
