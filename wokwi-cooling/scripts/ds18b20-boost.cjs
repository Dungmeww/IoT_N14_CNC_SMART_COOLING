// Transport only. The single thermal integrator lives in ESP32 firmware.
// Never publishes telemetry, integrates temperature, or reacts to BOOST/ACK.
const {serialPanel}=require('./session-files.cjs'); // Nạp ./session-files.cjs để sử dụng serialPanel.
const {projectUrl}=require('../config.json'); // Nạp ../config.json để sử dụng projectUrl.
const isProject=page=>page.url().split(/[?#]/)[0]===projectUrl; // Hàm isProject: kiểm tra tab đang mở đúng URL dự án Wokwi đã chọn.
const STALE_MS=5000; // Khai báo ngưỡng tuổi dữ liệu để lưu 5000.
// Cổng an toàn: chỉ cho cập nhật ds1 khi phiên MODEL còn hợp lệ.
class SensorBridgeGate { // Khai báo lớp SensorBridgeGate để quản lý trạng thái và các thao tác liên quan.
 constructor(deviceId,now=Date.now){this.deviceId=deviceId;this.now=now;this.connected=false;this.generation=0;this.oldBoots=new Set();this.reset('waiting');} // Phương thức constructor: khởi tạo trạng thái, mã thiết bị và đồng hồ của đối tượng.
 reset(reason){this.generation++;this.latest=null;this.confirmed=0;this.reason=reason;this.received=0;} // Phương thức reset: xóa mẫu xác nhận cũ và chuyển sang thế hệ quyền ghi mới.
 connection(up){this.connected=up;this.reset(up?'waiting for fresh data':'MQTT disconnected');} // Phương thức connection: cập nhật kết nối và yêu cầu lại mẫu cảm biến mới.
 // Kiểm telemetry đúng thiết bị, Boot, seq, nguồn và giới hạn số đo.
 accept(d,{retain=false}={}){ // Phương thức accept: kiểm telemetry, Boot, số thứ tự và nguồn trước khi cho cập nhật ds1.
  if(!this.connected||retain)return null; // Chỉ xử lý nhánh này khi không có hoặc không đúng cờ đã kết nối hoặc cờ lưu bản tin retained.
  const n=(v,lo,hi)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi; // Khai báo n để lưu hàm xử lý.
  if(!d||d.device_id!==this.deviceId)return null; // Chỉ xử lý nhánh này khi không có hoặc không đúng d hoặc mã thiết bị khác mã thiết bị.
  if(d.schema!==1||d.source!=='WOKWI'||d.firmware_revision!=='ds-loop-v1'||typeof d.boot_id!=='string'||!d.boot_id||d.boot_id.length>64|| // Kiểm nhóm điều kiện về phiên bản định dạng, mã nguồn hoặc nguồn dữ liệu, phiên bản firmware, mã Boot, độ dài dữ liệu; chỉ chạy nhánh khi biểu thức đúng.
   !Number.isSafeInteger(d.seq)||d.seq<0||!Number.isSafeInteger(d.uptime_ms)||!n(d.uptime_ms,0,4294967295)|| // Kiểm tra không có hoặc không đúng điều kiện kiểu số của số thứ tự mẫu.
   d.control_source!=='SENSOR'||d.temperature_source!=='DS18B20_WOKWI'||!['MODEL','MANUAL'].includes(d.sensor_drive)|| // Tiếp tục đối chiếu nguồn phản hồi điều khiển khác chuỗi "SENSOR".
   !Number.isInteger(d.pwm_raw)||!n(d.pwm_raw,0,255)||!n(d.pwm,0,100)||Math.abs(d.pwm-d.pwm_raw/255*100)>0.11|| // Kiểm tra không có hoặc không đúng điều kiện kiểu số của PWM thô 0–255.
   !n(d.chip_temperature,-55,125)||d.chip_temperature_source!=='THERMAL_MODEL'||!n(d.heat_watts,0,500)||!n(d.ambient_temperature,-55,125)|| // Kiểm tra không có hoặc không đúng kết quả n.
   d.sensor_ok!==true||d.ds18b20_ok!==true||!n(d.ds18b20_temperature,-55,125)||d.temperature!==d.ds18b20_temperature||!n(d.filtered,-55,125)|| // Tiếp tục đối chiếu cờ cảm biến hợp lệ khác đúng.
   !['AUTO','BOOST','OVERHEAT'].includes(d.state)||!['AUTO','BOOST'].includes(d.mode)) {this.reset('invalid/fault/out-of-range telemetry');return null;} // Kiểm tra không có hoặc không đúng danh sách có trạng thái.
  if(this.oldBoots.has(d.boot_id)){this.reset('old/conflicting boot');return null;} // Chỉ xử lý nhánh này khi tập đã có mục tương ứng.
  const prev=this.session; // Khai báo mẫu hoặc phiên trước để lưu phiên cảm biến.
  if(prev&&d.boot_id===prev.boot_id&&(d.seq<=prev.seq||d.uptime_ms<=prev.uptime_ms))return null; // Chỉ xử lý nhánh này khi mẫu hoặc phiên trước và mã Boot bằng mã Boot và số thứ tự mẫu không vượt quá số thứ tự mẫu hoặc thời gian ESP32 đã chạy không vượt quá thời gian ESP32 đã chạy.
  if(prev&&d.boot_id!==prev.boot_id){this.oldBoots.add(prev.boot_id);this.reset('device boot changed');} // Chỉ xử lý nhánh này khi mẫu hoặc phiên trước và mã Boot khác mã Boot.
  if(prev&&d.sensor_drive!==prev.sensor_drive)this.reset('sensor drive changed'); // Chỉ xử lý nhánh này khi mẫu hoặc phiên trước và cách cập nhật cảm biến khác cách cập nhật cảm biến.
  if(this.received&&this.now()-this.received>=STALE_MS)this.reset('stale telemetry'); // Chỉ xử lý nhánh này khi mốc nhận dữ liệu và kết quả .now trừ mốc nhận dữ liệu ít nhất bằng ngưỡng tuổi dữ liệu.
  // generation identifies a safety epoch, not each telemetry sample. Fresh
  // frames from the same boot/mode must not starve the sole in-flight UI write.
  // reset() still invalidates writes on mode/boot change, fault, stale or close.
  this.latest=this.session=d;this.received=this.now();this.confirmed++; // Cập nhật mẫu mới nhất bằng biểu thức đã tính.
  this.reason=d.sensor_drive==='MANUAL'?'manual sensor control':this.confirmed<2?'confirming fresh session':'model sensor control'; // Cập nhật lý do bằng giá trị tùy điều kiện.
  return this.canWrite()?{...d,generation:this.generation}:null; // Trả về giá trị tùy điều kiện cho nơi gọi.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 // Cần hai mẫu mới, MODEL, MQTT kết nối và đúng thế hệ quyền ghi.
 canWrite(token=this.generation){return this.connected&&this.confirmed>=2&&this.latest?.sensor_drive==='MODEL'&&this.now()-this.received<STALE_MS&&token===this.generation;} // Phương thức canWrite: chỉ cho ghi ds1 khi đủ mẫu mới, đúng MODEL, còn kết nối và cùng thế hệ.
} // Kết thúc khai báo lớp SensorBridgeGate.
async function temperatureSlider(page){ // Hàm temperatureSlider: tìm đúng thanh nhiệt độ DS18B20 của Wokwi.
 const part=page.locator('[id="ds1"]'); // Khai báo part để lưu kết quả page.locator.
 if(await part.count()!==1)throw Error('Expected exactly one DS18B20 ds1'); // Chỉ xử lý nhánh này khi kết quả part.count khác 1.
 const slider=page.locator('input[type="range"]'); // Khai báo slider để lưu kết quả page.locator.
 if(await slider.count()!==1||!await slider.isVisible())await part.click({timeout:1500}); // Chỉ xử lý nhánh này khi kết quả slider.count khác 1 hoặc không có hoặc không đúng kết quả slider.isVisible.
 await slider.waitFor({state:'visible',timeout:1500}); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
 if(await slider.count()!==1)throw Error('Ambiguous temperature control; bridge stopped'); // Chỉ xử lý nhánh này khi kết quả slider.count khác 1.
 const b=await slider.evaluate(e=>({min:Number(e.min),max:Number(e.max),step:Number(e.step)})); // Khai báo b để lưu kết quả slider.evaluate.
 if(b.min!==-55||b.max!==125||!Number.isFinite(b.step)||b.step<=0||b.step>1)throw Error('Unrecognized DS18B20 temperature slider'); // Chỉ xử lý nhánh này khi min khác kết quả phép - trên 55 hoặc max khác 125 hoặc không có hoặc không đúng điều kiện kiểu số của step hoặc step không vượt quá 0 hoặc step lớn hơn 1.
 return slider; // Trả về slider cho nơi gọi.
} // Kết thúc hàm temperatureSlider.
async function localSession(page,d){ // Hàm localSession: đối chiếu phiên Wokwi với Boot và số thứ tự hiện tại.
 if(page.isClosed()||!isProject(page)||!await page.getByRole('button',{name:'Stop the simulation',exact:true}).isVisible())return false; // Chỉ xử lý nhánh này khi kết quả page.isClosed hoặc không có hoặc không đúng kết quả isProject hoặc không có hoặc không đúng kết quả .isVisible.
 const text=await serialPanel(page).textContent({timeout:1000}); // Khai báo nội dung văn bản để lưu kết quả .textContent.
 const rows=[...(text||'').matchAll(/seq=(\d+)\s+uptime_ms=(\d+)\s+boot=([\w-]+)/g)]; // Khai báo các mục dữ liệu để lưu danh sách 1 mục.
 const row=rows.at(-1); // Khai báo row để lưu kết quả rows.at.
 return !!row&&row[3]===d.boot_id&&Number(row[1])>=d.seq&&Number(row[1])-d.seq<=3&&Math.abs(Number(row[2])-d.uptime_ms)<=3500; // Trả về không có hoặc không đúng không có hoặc không đúng row và 3 bằng mã Boot và kết quả Number ít nhất bằng số thứ tự mẫu và kết quả Number trừ số thứ tự mẫu không vượt quá 3 và kết quả Math.abs không vượt quá 3500 cho nơi gọi.
} // Kết thúc hàm localSession.
async function setTemperature(page,target,guard){ // Hàm setTemperature: cập nhật nhiệt ds1 sau khi xác minh phiên và giới hạn.
 if(!isProject(page))throw Error('Unexpected Wokwi project URL'); // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả isProject.
 const slider=await temperatureSlider(page); // Khai báo slider để lưu kết quả tìm đúng thanh nhiệt độ DS18B20 của Wokwi.
 const {min,step}=await slider.evaluate(e=>({min:Number(e.min),step:Number(e.step)})); // Khai báo min, step để lưu kết quả slider.evaluate.
 const quantized=min+Math.round((target-min)/step)*step; // Khai báo quantized để lưu min cộng kết quả Math.round nhân step.
 const before=Number(await slider.inputValue()); // Khai báo dữ liệu trước thao tác để lưu kết quả Number.
 if(!Number.isFinite(target)||target<-55||target>125)throw Error('Model exceeds DS18B20 range; no clamping'); // Chỉ xử lý nhánh này khi không có hoặc không đúng điều kiện kiểu số của target hoặc target nhỏ hơn kết quả phép - trên 55 hoặc target lớn hơn 125.
 if(!await guard())return null; // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả guard.
 // Operate the verified public range control atomically. Per-key RPCs could be
 // interrupted by each new telemetry frame, leaving the physical sensor behind.
 // This does not access Wokwi internals or publish/replace sensor telemetry.
 if(!isProject(page))throw Error('Wokwi project changed before slider update'); // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả isProject.
 await slider.evaluate((e,value)=>{ // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; // Khai báo setter để lưu set.
  setter.call(e,String(value)); // Gọi setter.call để tiếp tục bước xử lý.
  e.dispatchEvent(new Event('input',{bubbles:true})); // Gọi e.dispatchEvent để tiếp tục bước xử lý.
  e.dispatchEvent(new Event('change',{bubbles:true})); // Gọi e.dispatchEvent để tiếp tục bước xử lý.
 },quantized); // Sử dụng quantized cho biểu thức đang xử lý.
 if(!await guard())return null; // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả guard.
 const after=Number(await slider.inputValue()); // Khai báo dữ liệu sau thao tác để lưu kết quả Number.
 if(Math.abs(after-quantized)>step/2+1e-6)throw Error('Slider did not confirm the model target'); // Chỉ xử lý nhánh này khi kết quả Math.abs lớn hơn step chia 2 cộng 0.000001.
 return {before,after,target}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm setTemperature.
// Cầu nối chỉ đưa nhiệt mô hình từ ESP32 vào ds1; không tự tính nhiệt hay gửi telemetry.
async function attachDs18b20Bridge(page,client,{topicRoot,deviceId,onEvent=console.log,now=Date.now,checkSession=localSession,write=setTemperature}={}){ // Hàm attachDs18b20Bridge: xử lý attachDs18b20Bridge trong mô-đun hiện tại.
 const gate=new SensorBridgeGate(deviceId,now);let busy=false,disposed=false,fault=false,faultReason='',sourceRequest=null,pendingReadback=null;const seenSources=new Set(); // Khai báo bộ kiểm điều kiện an toàn để lưu kết quả SensorBridgeGate.
 gate.connection(client.connected===true); // Gọi gate.connection để tiếp tục bước xử lý.
 const note=(type,extra={})=>onEvent({at:new Date(now()).toISOString(),type,...extra}); // Khai báo note để lưu hàm xử lý.
 // Tạm dừng và hủy readback/quyền ghi của thế hệ trước.
 const stop=reason=>{pendingReadback=null;gate.reset(reason);note('paused',{reason});}; // Khai báo stop để lưu hàm xử lý.
 const fail=reason=>{fault=true;faultReason=reason;stop(reason);}; // Khai báo fail để lưu hàm xử lý.
 // Sau reconnect phải xác nhận lại bằng hai khung telemetry mới.
 const onConnect=()=>{pendingReadback=null;sourceRequest=null;gate.connection(true);note('waiting',{reason:'MQTT reconnected; need two fresh frames'});}; // Khai báo onConnect để lưu hàm xử lý.
 const onClose=()=>{pendingReadback=null;sourceRequest=null;gate.connection(false);note('paused',{reason:gate.reason});}; // Khai báo onClose để lưu hàm xử lý.
 const handler=async(topic,bytes,packet={})=>{ // Khai báo handler để lưu hàm xử lý.
  if(disposed||packet.retain||bytes.length>8192)return; // Chỉ xử lý nhánh này khi disposed hoặc cờ lưu bản tin retained hoặc độ dài dữ liệu lớn hơn 8192.
  let d;try{d=JSON.parse(bytes.toString());}catch{if(topic===topicRoot+'/telemetry')stop('invalid JSON');return;} // Khai báo d cho bước xử lý sau.
  if(!d||typeof d!=='object'){if(topic===topicRoot+'/telemetry')stop('invalid telemetry object');return;} // Chỉ xử lý nhánh này khi không có hoặc không đúng d hoặc kiểu dữ liệu của d khác chuỗi "object".
  if(d.device_id!==deviceId)return; // Chỉ xử lý nhánh này khi mã thiết bị khác mã thiết bị.
  if(topic===topicRoot+'/status'&&d.online===false){sourceRequest=null;stop('device offline');return;} // Chỉ xử lý nhánh này khi topic MQTT bằng topicRoot cộng chuỗi "/status" và trạng thái online bằng sai.
  // Nhận yêu cầu đổi nguồn để nhả quyền ngay khi chuyển MANUAL.
  if(topic===topicRoot+'/cmd/simulation'&&['MANUAL','SENSOR','MODEL','THERMAL_SIM'].includes(d.control_source)){ // Chỉ xử lý nhánh này khi topic MQTT bằng topicRoot cộng chuỗi "/cmd/simulation" và danh sách có nguồn phản hồi điều khiển.
   if(typeof d.id!=='string'||!d.id.length||d.id.length>64)return; // Chỉ xử lý nhánh này khi kiểu dữ liệu của mã nhận diện khác chuỗi "string" hoặc không có hoặc không đúng độ dài dữ liệu hoặc độ dài dữ liệu lớn hơn 64.
   if(d.boot_id&&gate.session&&d.boot_id!==gate.session.boot_id)return; // Chỉ xử lý nhánh này khi mã Boot và phiên cảm biến và mã Boot khác mã Boot.
   const key=(d.boot_id||gate.session?.boot_id||'')+':'+d.id; // Khai báo key để lưu mã Boot hoặc mã Boot hoặc chuỗi "" cộng chuỗi ":" cộng mã nhận diện.
   if(d.id&&seenSources.has(key))return; // Chỉ xử lý nhánh này khi mã nhận diện và tập đã có mục tương ứng.
   if(d.id){seenSources.add(key);if(seenSources.size>64)seenSources.delete(seenSources.values().next().value);} // Chỉ xử lý nhánh này khi mã nhận diện.
   sourceRequest={id:d.id,boot:d.boot_id||gate.session?.boot_id,drive:['MANUAL','SENSOR'].includes(d.control_source)?'MANUAL':'MODEL'}; // Cập nhật sourceRequest bằng đối tượng dữ liệu.
   stop(sourceRequest.drive+' requested');return; // Dừng đúng các tiến trình thuộc phiên hiện tại.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(topic!==topicRoot+'/telemetry')return; // Chỉ xử lý nhánh này khi topic MQTT khác topicRoot cộng chuỗi "/telemetry".
  const previous=gate.session; // Khai báo previous để lưu phiên cảm biến.
  const frame=gate.accept(d,packet); // Khai báo frame để lưu kết quả gate.accept.
  // Chờ firmware xác nhận đúng lệnh đổi nguồn, cùng Boot.
  if(sourceRequest){ // Chỉ xử lý nhánh này khi sourceRequest.
   // Source execution and sensor validity are distinct. A firmware-confirmed
   // filter-reset fault can acknowledge the command, but can never enable writes
   // or clear a latched UI fault. A newer source request supersedes an older one.
   const faultConfirmation=d.schema===1&&d.source==='WOKWI'&&d.firmware_revision==='ds-loop-v1'&&d.control_source==='SENSOR'&&d.temperature_source==='DS18B20_WOKWI'&& // Khai báo faultConfirmation để lưu phiên bản định dạng bằng 1 và mã nguồn hoặc nguồn dữ liệu bằng chuỗi "WOKWI" và phiên bản firmware bằng chuỗi "ds-loop-v1" và nguồn phản hồi điều khiển bằng chuỗi "SENSOR" và nhãn nguồn nhiệt…
    d.sensor_ok===false&&d.state==='SENSOR_FAULT'&&d.pwm_raw===255&&d.temperature===null&&d.filtered===null&& // Tiếp tục đối chiếu cờ cảm biến hợp lệ bằng sai.
    Number.isSafeInteger(d.seq)&&Number.isSafeInteger(d.uptime_ms)&&(!previous||(d.boot_id===previous.boot_id&&d.seq>previous.seq&&d.uptime_ms>previous.uptime_ms)); // Gọi Number.isSafeInteger để tiếp tục bước xử lý.
   const confirmed=d.sensor_drive===sourceRequest.drive&&(!sourceRequest.boot||d.boot_id===sourceRequest.boot)&& // Khai báo số mẫu mới đã xác nhận để lưu cách cập nhật cảm biến bằng drive và không có hoặc không đúng phiên khởi động hoặc mã Boot bằng phiên khởi động và giá trị tùy điều kiện và mẫu mới nhất bằng d hoặc faultConfirmation.
    (sourceRequest.id?d.last_command_id===sourceRequest.id:gate.latest===d)&&(gate.latest===d||faultConfirmation); // Chọn giá trị theo điều kiện mã nhận diện.
   if(confirmed||(gate.latest===d&&sourceRequest.boot&&d.boot_id!==sourceRequest.boot)){note('source_confirmed',{boot:d.boot_id,seq:d.seq,drive:d.sensor_drive});sourceRequest=null;} // Chỉ xử lý nhánh này khi số mẫu mới đã xác nhận hoặc mẫu mới nhất bằng d và phiên khởi động và mã Boot khác phiên khởi động.
   else {gate.reason='waiting '+sourceRequest.drive+' execution confirmation';return;} // Cập nhật lý do bằng chuỗi "waiting " cộng drive cộng chuỗi " execution confirmation".
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(gate.latest===d&&d.sensor_drive==='MANUAL'){fault=false;faultReason='';pendingReadback=null;} // Chỉ xử lý nhánh này khi mẫu mới nhất bằng d và cách cập nhật cảm biến bằng chuỗi "MANUAL".
  // A sensor/filter fault, source change or new boot invalidates the old
  // transport operation. Its deadline must not fault a newly confirmed epoch.
  if(pendingReadback&&pendingReadback.generation!==gate.generation){note('readback_cancelled',{boot:pendingReadback.boot,seq:pendingReadback.seq,reason:'safety epoch changed'});pendingReadback=null;} // Chỉ xử lý nhánh này khi pendingReadback và thế hệ quyền ghi cảm biến khác thế hệ quyền ghi cảm biến.
  // Sau ghi ds1 phải có số đo DS18B20 mới xác nhận trong 4 giây.
  if(pendingReadback){ // Chỉ xử lý nhánh này khi pendingReadback.
   if(d.boot_id!==pendingReadback.boot){pendingReadback=null;} // Chỉ xử lý nhánh này khi mã Boot khác phiên khởi động.
   // Chấp nhận readback cùng Boot, seq tăng và sai số tối đa 0,3°C.
   else if(frame && d.seq>pendingReadback.seq && Math.abs(d.ds18b20_temperature-pendingReadback.temperature)<=0.3){note('readback',{boot:d.boot_id,seq:d.seq,temperature:d.ds18b20_temperature});pendingReadback=null;} // Chỉ xử lý nhánh này khi frame và số thứ tự mẫu lớn hơn số thứ tự mẫu và kết quả Math.abs không vượt quá 0.3.
   else if(now()>=pendingReadback.deadline){fail('DS18B20 did not read back the slider value; MANUAL then MODEL required');return;} // Chỉ xử lý nhánh này khi kết quả now ít nhất bằng hạn chờ.
   else {gate.reason='waiting DS18B20 readback';return;} // Cập nhật lý do bằng chuỗi "waiting DS18B20 readback".
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  // Không ghi khi dữ liệu chưa đạt, đang có thao tác hoặc bridge đã fault.
  if(!frame||busy||fault)return; // Chỉ xử lý nhánh này khi không có hoặc không đúng frame hoặc busy hoặc fault.
  busy=true; // Cập nhật busy bằng đúng.
  try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
   if(!await checkSession(page,frame)){stop('local Wokwi stopped or session mismatch');return;} // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả checkSession.
   const valid=()=>!disposed&&!fault&&!sourceRequest&&client.connected&&gate.canWrite(frame.generation); // Khai báo cờ hợp lệ để lưu hàm xử lý.
   // Kiểm đồng thời phiên native và quyền ghi của core trước/sau thao tác.
   const guard=async()=>valid()&&await checkSession(page,frame)&&valid(); // Khai báo hàm kiểm điều kiện trước thao tác để lưu hàm xử lý.
   if(!await guard())return; // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả guard.
   // Đưa nhiệt mô hình sang ds1, sau đó chờ ESP32 đọc lại thật.
   const changed=await write(page,frame.chip_temperature,guard); // Khai báo changed để lưu kết quả write.
   if(changed){pendingReadback={boot:frame.boot_id,seq:frame.seq,generation:frame.generation,temperature:changed.after,deadline:now()+4000};gate.reason='waiting DS18B20 readback';note('sensor',{boot:frame.boot_id,seq:frame.seq,...changed});} // Chỉ xử lý nhánh này khi changed.
  }catch(e){ // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
   // A pause can race the native write after the freshness checks have passed.
   // Revoke that operation and require fresh frames before another attempt.
   if(e.message==='The matched simulator is not running'){ // Chỉ xử lý nhánh này khi message bằng chuỗi "The matched simulator is not runnin".
    stop('Wokwi paused or stopped; waiting for fresh running session'); // Dừng đúng các tiến trình thuộc phiên hiện tại.
   }else{ // Tiếp tục: Chỉ xử lý nhánh này khi message bằng chuỗi "The matched simulator is not runnin".
    fail('UI failure: '+e.message+'; switch MANUAL then MODEL to resume');note('error',{message:e.message}); // Gọi fail để tiếp tục bước xử lý.
   } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  finally{busy=false;} // Cập nhật busy bằng sai.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 const message=(...args)=>handler(...args).catch(e=>fail(e.message)); // Khai báo message để lưu hàm xử lý.
 client.on('message',message);client.on('connect',onConnect);client.on('close',onClose);client.on('offline',onClose); // Đăng ký xử lý sự kiện message.
 const watchdog=setInterval(()=>{if(gate.latest&&now()-gate.received>=STALE_MS)stop('stale telemetry');},250); // Khai báo watchdog để lưu kết quả setInterval.
 try{const grants=await client.subscribeAsync(['telemetry','status','cmd/simulation'].map(t=>topicRoot+'/'+t),{qos:1});if(grants.some(g=>g.qos===128))throw Error('MQTT subscription rejected');} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
 catch(e){dispose();throw e;} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
 // Dừng watchdog, bỏ listeners và thu hồi quyền ghi khi shutdown.
 function dispose(){disposed=true;stop('disposed');clearInterval(watchdog);client.off('message',message);client.off('connect',onConnect);client.off('close',onClose);client.off('offline',onClose);} // Hàm dispose: xử lý dispose trong mô-đun hiện tại.
 return {dispose,get state(){return {mode:gate.latest?.sensor_drive||'UNKNOWN',reason:fault?faultReason:gate.reason,fault,busy,boot:gate.latest?.boot_id};}}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm attachDs18b20Bridge.
module.exports={SensorBridgeGate,attachDs18b20Bridge,temperatureSlider,setTemperature,localSession}; // Cập nhật exports bằng đối tượng dữ liệu.
