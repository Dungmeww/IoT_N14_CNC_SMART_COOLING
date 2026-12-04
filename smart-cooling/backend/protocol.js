import { validTemperature } from './controller.js';
export function validateTelemetry(d, device, source) {
  const finite=(n,min,max)=>typeof n==='number' && Number.isFinite(n) && n>=min && n<=max;
  if (!d || d.schema!==1 || d.device_id!==device || typeof d.boot_id!=='string' || !d.boot_id.length || d.boot_id.length>64 || !Number.isSafeInteger(d.seq) || d.seq<0 || !finite(d.uptime_ms,0,Number.MAX_SAFE_INTEGER)) throw Error('Sai schema / thiết bị / số thứ tự');
  if(source==='SIMULATION' ? d.source!=='SIMULATION' : d.source!==undefined && d.source!=='REAL') throw Error('Nguồn dữ liệu không khớp chế độ');
  if(typeof d.sensor_ok!=='boolean' || !Number.isInteger(d.pwm_raw) || !finite(d.pwm_raw,0,255) || !finite(d.pwm,0,100) || Math.abs(d.pwm-d.pwm_raw/255*100)>0.11) throw Error('PWM hoặc trạng thái cảm biến không hợp lệ');
  if(!['AUTO','BOOST','OVERHEAT','SENSOR_FAULT'].includes(d.state) || !['AUTO','BOOST'].includes(d.mode) || !finite(d.boost_remaining_ms,0,120000) || typeof d.overheat!=='boolean') throw Error('Trạng thái điều khiển không hợp lệ');
  if(d.sensor_ok ? !validTemperature(d.temperature)||!validTemperature(d.filtered)||d.state==='SENSOR_FAULT' : d.temperature!==null||d.filtered!==null||d.state!=='SENSOR_FAULT') throw Error('Dữ liệu DS18B20 không hợp lệ (bao gồm -127°C)');
  if ((d.state==='BOOST' && d.mode!=='BOOST') || (d.state==='AUTO' && d.mode!=='AUTO')) throw Error('mode/state không khớp');
  return d;
}
