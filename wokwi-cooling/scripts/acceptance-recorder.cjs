const fs=require('node:fs'),path=require('node:path'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path.
// Accept real MQTT packets only. Unit fixtures must use a temporary directory.
class AcceptanceRecorder{ // Khai báo lớp AcceptanceRecorder để quản lý trạng thái và các thao tác liên quan.
 constructor({dir,csv,deviceId,expectedBoot,now=Date.now}){ // Phương thức constructor: khởi tạo trạng thái, mã thiết bị và đồng hồ của đối tượng.
  Object.assign(this,{dir,csv,deviceId,expectedBoot,now});this.frames=[];this.messages=[];this.oldBoots=new Set();this.seen=new Set();fs.mkdirSync(dir,{recursive:true}); // Gọi Object.assign để tiếp tục bước xử lý.
  if(fs.existsSync(csv))for(const line of fs.readFileSync(csv,'utf8').trim().split(/\r?\n/).slice(1)){const [boot,seq]=line.split(',');this.seen.add(boot+':'+seq);} // Chỉ xử lý nhánh này khi đường dẫn đã tồn tại.
  else fs.writeFileSync(csv,'boot_id,seq,uptime_ms,sensor_temperature,model_temperature,pwm_raw,state,boost_remaining_ms,heat_watts\n'); // Ghi dữ liệu vào tệp đã chọn.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 packet(topic,bytes,packet={}){ // Phương thức packet: xử lý trạng thái và dữ liệu của đối tượng.
  let d;try{d=JSON.parse(bytes.toString());}catch{return;} // Khai báo d cho bước xử lý sau.
  const entry={at:this.now(),topic,retain:!!packet.retain,payload:d};fs.appendFileSync(path.join(this.dir,'mqtt.jsonl'),JSON.stringify(entry)+'\n'); // Khai báo entry để lưu đối tượng dữ liệu.
  this.messages.push(entry);if(this.messages.length>12000)this.messages.shift(); // Lưu mục mới vào messages.
  if(!d||typeof d!=='object'||Array.isArray(d))return; // Chỉ xử lý nhánh này khi không có hoặc không đúng d hoặc kiểu dữ liệu của d khác chuỗi "object" hoặc d là mảng.
  if(packet.retain||!topic.endsWith('/telemetry')||d.device_id!==this.deviceId||d.schema!==1||d.source!=='WOKWI'||d.firmware_revision!=='ds-loop-v1'|| // Kiểm nhóm điều kiện về cờ lưu bản tin retained, endsWith, mã thiết bị, phiên bản định dạng, mã nguồn hoặc nguồn dữ liệu; chỉ chạy nhánh khi biểu thức đúng.
   typeof d.boot_id!=='string'||!/^[\w-]{1,64}$/.test(d.boot_id)||!Number.isSafeInteger(d.seq)||!Number.isSafeInteger(d.uptime_ms)||d.seq<0||d.uptime_ms<0|| // Tiếp tục đối chiếu kiểu dữ liệu của mã Boot khác chuỗi "string".
   !Number.isFinite(d.chip_temperature)||!Number.isInteger(d.pwm_raw)||d.pwm_raw<0||d.pwm_raw>255||!Number.isFinite(d.heat_watts)||d.heat_watts<0||d.heat_watts>500||!Number.isFinite(d.boost_remaining_ms)||d.boost_remaining_ms<0||d.boost_remaining_ms>120000|| // Kiểm tra không có hoặc không đúng điều kiện kiểu số của nhiệt mô hình.
   !['AUTO','BOOST','OVERHEAT','SENSOR_FAULT'].includes(d.state)||!['MODEL','MANUAL'].includes(d.sensor_drive)||d.control_source!=='SENSOR'||d.temperature_source!=='DS18B20_WOKWI')return; // Kiểm tra không có hoặc không đúng danh sách có trạng thái.
  if(d.sensor_ok===true){if(d.ds18b20_ok!==true||!Number.isFinite(d.ds18b20_temperature)||d.ds18b20_temperature<-55||d.ds18b20_temperature>125||d.temperature!==d.ds18b20_temperature)return;} // Chỉ xử lý nhánh này khi cờ cảm biến hợp lệ bằng đúng.
  else { // Tiếp tục: Chỉ xử lý nhánh này khi cờ cảm biến hợp lệ bằng đúng.
   if(d.sensor_ok!==false||d.temperature!==null||d.state!=='SENSOR_FAULT'||d.pwm_raw!==255)return; // Chỉ xử lý nhánh này khi cờ cảm biến hợp lệ khác sai hoặc nhiệt độ khác null hoặc trạng thái khác chuỗi "SENSOR_FAULT" hoặc PWM thô 0–255 khác 255.
   // Switching sources flushes the controller filter while the DS can still
   // have a valid physical sample. Preserve it rather than hiding that frame.
   if(d.ds18b20_ok===true){if(!Number.isFinite(d.ds18b20_temperature)||d.ds18b20_temperature<-55||d.ds18b20_temperature>125)return;} // Chỉ xử lý nhánh này khi cờ DS18B20 hợp lệ bằng đúng.
   else if(d.ds18b20_ok!==false||d.ds18b20_temperature!==null)return; // Chỉ xử lý nhánh này khi cờ DS18B20 hợp lệ khác sai hoặc số đo DS18B20 khác null.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(this.oldBoots.has(d.boot_id))return; // Chỉ xử lý nhánh này khi tập đã có mục tương ứng.
  if(this.expectedBoot&&d.boot_id!==this.expectedBoot)return; // Chỉ xử lý nhánh này khi expectedBoot và mã Boot khác expectedBoot.
  if(this.latest?.boot_id===d.boot_id&&(d.seq<=this.latest.seq||d.uptime_ms<=this.latest.uptime_ms))return; // Chỉ xử lý nhánh này khi mã Boot bằng mã Boot và số thứ tự mẫu không vượt quá số thứ tự mẫu hoặc thời gian ESP32 đã chạy không vượt quá thời gian ESP32 đã chạy.
  if(this.latest&&this.latest.boot_id!==d.boot_id)this.oldBoots.add(this.latest.boot_id); // Chỉ xử lý nhánh này khi mẫu mới nhất và mã Boot khác mã Boot.
  this.latest=d;this.received=entry.at;this.frames.push({...d,received_at:entry.at});if(this.frames.length>12000)this.frames.shift(); // Cập nhật mẫu mới nhất bằng d.
  const key=d.boot_id+':'+d.seq;if(!this.seen.has(key)){ // Khai báo key để lưu mã Boot cộng chuỗi ":" cộng số thứ tự mẫu.
   this.seen.add(key);fs.appendFileSync(this.csv,[d.boot_id,d.seq,d.uptime_ms,d.ds18b20_temperature??'',d.chip_temperature,d.pwm_raw,d.state,d.boost_remaining_ms,d.heat_watts].join(',')+'\n'); // Lưu mục mới vào seen.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 fresh(){return !!this.latest&&this.now()-this.received<5000;} // Phương thức fresh: chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
} // Kết thúc khai báo lớp AcceptanceRecorder.
module.exports={AcceptanceRecorder}; // Cập nhật exports bằng đối tượng dữ liệu.
