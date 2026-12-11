// Bộ dựng flow chèn kiểm tra Wokwi tại vị trí giải mã telemetry trong engine.
// Đọc telemetry Wokwi theo định dạng chung của engine.
const d = giaiMa(msg.payload); // Giải mã telemetry Wokwi bằng hàm dùng chung của engine.
// Đổi nguồn sẽ xóa bộ lọc; khung lỗi cảm biến đúng định dạng vẫn giữ trạng thái online.
// Khung lỗi cảm biến vẫn hợp lệ nếu nhiệt độ null và quạt bảo vệ 255.
const activeFault = d.sensor_ok===false && d.temperature===null && d.filtered===null && d.state==='SENSOR_FAULT' && d.pwm_raw===255; // Chấp nhận khung lỗi cảm biến nếu nhiệt null, trạng thái SENSOR_FAULT và quạt bảo vệ 255.
const activeValid = d.sensor_ok===true && laSoTrongKhoang(d.temperature,-55,125) && laSoTrongKhoang(d.filtered,-55,125) && d.state!=='SENSOR_FAULT'; // Xác định khung cảm biến tốt với nhiệt gốc/nhiệt lọc hợp lệ và trạng thái không lỗi.
// Nhiệt điều khiển phải là số đo DS18B20; MODEL/MANUAL là cách cập nhật ds1.
const sourceValid = d.control_source==='SENSOR' && d.temperature_source==='DS18B20_WOKWI' && // Yêu cầu nguồn điều khiển là cảm biến DS18B20 trong Wokwi.
    ['MODEL','MANUAL'].includes(d.sensor_drive) && d.firmware_revision==='ds-loop-v1' && // Chỉ nhận cách cập nhật MODEL/MANUAL và đúng phiên bản vòng phản hồi.
    (activeFault || (activeValid && d.ds18b20_ok===true && d.temperature===d.ds18b20_temperature)); // Yêu cầu khung lỗi hợp lệ hoặc nhiệt điều khiển trùng số đo DS18B20 tốt.
// Kiểm nguồn, mức tải, số đo, PWM và nhãn nhiệt mô hình.
if(d.source!=='WOKWI'||!['SENSOR','THERMAL_SIM'].includes(d.control_source)||!sourceValid|| // Kiểm nhãn WOKWI, nguồn điều khiển và tính nhất quán của nguồn nhiệt.
   !['IDLE','NORMAL_LOAD','HEAVY_LOAD','CUSTOM'].includes(d.cnc_load)||typeof d.ds18b20_ok!=='boolean'|| // Kiểm mức tải CNC hỗ trợ và cờ hợp lệ DS18B20 có kiểu boolean.
   (d.ds18b20_ok?!laSoTrongKhoang(d.ds18b20_temperature,-55,125):d.ds18b20_temperature!==null)|| // Yêu cầu số đo DS18B20 trong dải cho phép; khi lỗi phải là null.
   d.chip_temperature_source!=='THERMAL_MODEL'||!laSoTrongKhoang(d.chip_temperature,-55,2000)||!laSoTrongKhoang(d.heat_watts,0,500)|| // Kiểm nhãn nhiệt mô hình, dải nhiệt mô hình và công suất 0 đến 500 W.
   !laSoTrongKhoang(d.ambient_temperature,-55,125)||typeof d.overheat!=='boolean'||typeof d.chip_overheat!=='boolean'|| // Kiểm dải nhiệt môi trường và kiểu dữ liệu hai cờ quá nhiệt.
   d.chip_overheat!==(d.chip_temperature>=60)||Math.abs(d.pwm-d.pwm_raw/255*100)>0.11||!laSoTrongKhoang(d.boost_remaining_ms,0,120000)) // Kiểm cờ quá nhiệt khớp 60°C, hai dạng PWM khớp nhau và BOOST không quá 120 giây.
  throw Error('Cần telemetry WOKWI hợp lệ với nguồn điều khiển và nhiệt chip được gắn nhãn'); // Từ chối telemetry nếu bất kỳ điều kiện Wokwi ở trên không đạt.
// Phát hiện hai phiên Wokwi cùng phát vào một topic.
if(s.activeBoot && s.activeBoot!==d.boot_id && now-s.lastActiveAt<STALE_MS) { // Phát hiện Boot khác đang phát xen kẽ trong khi phiên trước vẫn còn mới.
    s.conflictUntil=now+STALE_MS; // Đặt khoảng chờ xung đột kéo dài thêm 5 giây.
    throw Error('CONFLICT: nhiều phiên Wokwi phát cùng topic. Dừng các phiên thừa.'); // Báo lỗi có nhiều phiên Wokwi phát cùng topic.
} // Kết thúc khối xử lý hoặc lời gọi hàm.
// Ghi nhận Boot đang hoạt động và thời điểm nhận số đo.
s.activeBoot=d.boot_id;s.lastActiveAt=now; // Ghi Boot đang hoạt động và thời điểm nhận dữ liệu mới nhất.
if(now<(s.conflictUntil||0)) throw Error('CONFLICT: chờ chỉ còn một nguồn telemetry ổn định'); // Tạm từ chối dữ liệu trong khoảng chờ xung đột để nguồn ổn định.
