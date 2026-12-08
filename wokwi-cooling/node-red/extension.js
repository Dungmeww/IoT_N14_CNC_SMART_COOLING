// Injected into a copy of the old engine; never modifies the old flow.
// Đọc telemetry Wokwi theo định dạng chung của engine.
const d = decode(msg.payload);
// A source change flushes the filter; a valid fault frame keeps the connection online.
// Khung lỗi cảm biến vẫn hợp lệ nếu nhiệt độ null và quạt bảo vệ 255.
const activeFault = d.sensor_ok===false && d.temperature===null && d.filtered===null && d.state==='SENSOR_FAULT' && d.pwm_raw===255;
const activeValid = d.sensor_ok===true && number(d.temperature,-55,125) && number(d.filtered,-55,125) && d.state!=='SENSOR_FAULT';
// Nhiệt điều khiển phải là số đo DS18B20; MODEL/MANUAL là cách cập nhật ds1.
const sourceValid = d.control_source==='SENSOR' && d.temperature_source==='DS18B20_WOKWI' &&
    ['MODEL','MANUAL'].includes(d.sensor_drive) && d.firmware_revision==='ds-loop-v1' &&
    (activeFault || (activeValid && d.ds18b20_ok===true && d.temperature===d.ds18b20_temperature));
// Kiểm nguồn, mức tải, số đo, PWM và nhãn nhiệt mô hình.
if(d.source!=='WOKWI'||!['SENSOR','THERMAL_SIM'].includes(d.control_source)||!sourceValid||
   !['IDLE','NORMAL_LOAD','HEAVY_LOAD','CUSTOM'].includes(d.cnc_load)||typeof d.ds18b20_ok!=='boolean'||
   (d.ds18b20_ok?!number(d.ds18b20_temperature,-55,125):d.ds18b20_temperature!==null)||
   d.chip_temperature_source!=='THERMAL_MODEL'||!number(d.chip_temperature,-55,2000)||!number(d.heat_watts,0,500)||
   !number(d.ambient_temperature,-55,125)||typeof d.overheat!=='boolean'||typeof d.chip_overheat!=='boolean'||
   d.chip_overheat!==(d.chip_temperature>=60)||Math.abs(d.pwm-d.pwm_raw/255*100)>0.11||!number(d.boost_remaining_ms,0,120000))
  throw Error('Cần telemetry WOKWI hợp lệ với nguồn điều khiển và nhiệt chip được gắn nhãn');
// Phát hiện hai phiên Wokwi cùng phát vào một topic.
if(s.activeBoot && s.activeBoot!==d.boot_id && now-s.lastActiveAt<STALE_MS) {
    s.conflictUntil=now+STALE_MS;
    throw Error('CONFLICT: nhiều phiên Wokwi phát cùng topic. Dừng các phiên thừa.');
}
// Ghi nhận Boot đang hoạt động và thời điểm nhận số đo.
s.activeBoot=d.boot_id;s.lastActiveAt=now;
if(now<(s.conflictUntil||0)) throw Error('CONFLICT: chờ chỉ còn một nguồn telemetry ổn định');
