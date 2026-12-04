const fs=require('node:fs'),path=require('node:path');
// Accept real MQTT packets only. Unit fixtures must use a temporary directory.
class AcceptanceRecorder{
 constructor({dir,csv,deviceId,expectedBoot,now=Date.now}){
  Object.assign(this,{dir,csv,deviceId,expectedBoot,now});this.frames=[];this.messages=[];this.oldBoots=new Set();this.seen=new Set();fs.mkdirSync(dir,{recursive:true});
  if(fs.existsSync(csv))for(const line of fs.readFileSync(csv,'utf8').trim().split(/\r?\n/).slice(1)){const [boot,seq]=line.split(',');this.seen.add(boot+':'+seq);}
  else fs.writeFileSync(csv,'boot_id,seq,uptime_ms,sensor_temperature,model_temperature,pwm_raw,state,boost_remaining_ms,heat_watts\n');
 }
 packet(topic,bytes,packet={}){
  let d;try{d=JSON.parse(bytes.toString());}catch{return;}
  const entry={at:this.now(),topic,retain:!!packet.retain,payload:d};fs.appendFileSync(path.join(this.dir,'mqtt.jsonl'),JSON.stringify(entry)+'\n');
  this.messages.push(entry);if(this.messages.length>12000)this.messages.shift();
  if(!d||typeof d!=='object'||Array.isArray(d))return;
  if(packet.retain||!topic.endsWith('/telemetry')||d.device_id!==this.deviceId||d.schema!==1||d.source!=='WOKWI'||d.firmware_revision!=='ds-loop-v1'||
   typeof d.boot_id!=='string'||!/^[\w-]{1,64}$/.test(d.boot_id)||!Number.isSafeInteger(d.seq)||!Number.isSafeInteger(d.uptime_ms)||d.seq<0||d.uptime_ms<0||
   !Number.isFinite(d.chip_temperature)||!Number.isInteger(d.pwm_raw)||d.pwm_raw<0||d.pwm_raw>255||!Number.isFinite(d.heat_watts)||d.heat_watts<0||d.heat_watts>500||!Number.isFinite(d.boost_remaining_ms)||d.boost_remaining_ms<0||d.boost_remaining_ms>120000||
   !['AUTO','BOOST','OVERHEAT','SENSOR_FAULT'].includes(d.state)||!['MODEL','MANUAL'].includes(d.sensor_drive)||d.control_source!=='SENSOR'||d.temperature_source!=='DS18B20_WOKWI')return;
  if(d.sensor_ok===true){if(d.ds18b20_ok!==true||!Number.isFinite(d.ds18b20_temperature)||d.ds18b20_temperature<-55||d.ds18b20_temperature>125||d.temperature!==d.ds18b20_temperature)return;}
  else {
   if(d.sensor_ok!==false||d.temperature!==null||d.state!=='SENSOR_FAULT'||d.pwm_raw!==255)return;
   // Switching sources flushes the controller filter while the DS can still
   // have a valid physical sample. Preserve it rather than hiding that frame.
   if(d.ds18b20_ok===true){if(!Number.isFinite(d.ds18b20_temperature)||d.ds18b20_temperature<-55||d.ds18b20_temperature>125)return;}
   else if(d.ds18b20_ok!==false||d.ds18b20_temperature!==null)return;
  }
  if(this.oldBoots.has(d.boot_id))return;
  if(this.expectedBoot&&d.boot_id!==this.expectedBoot)return;
  if(this.latest?.boot_id===d.boot_id&&(d.seq<=this.latest.seq||d.uptime_ms<=this.latest.uptime_ms))return;
  if(this.latest&&this.latest.boot_id!==d.boot_id)this.oldBoots.add(this.latest.boot_id);
  this.latest=d;this.received=entry.at;this.frames.push({...d,received_at:entry.at});if(this.frames.length>12000)this.frames.shift();
  const key=d.boot_id+':'+d.seq;if(!this.seen.has(key)){
   this.seen.add(key);fs.appendFileSync(this.csv,[d.boot_id,d.seq,d.uptime_ms,d.ds18b20_temperature??'',d.chip_temperature,d.pwm_raw,d.state,d.boost_remaining_ms,d.heat_watts].join(',')+'\n');
  }
 }
 fresh(){return !!this.latest&&this.now()-this.received<5000;}
}
module.exports={AcceptanceRecorder};
