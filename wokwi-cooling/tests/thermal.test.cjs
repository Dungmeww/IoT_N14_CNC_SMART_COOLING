const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert; Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path.
// Execute the exact equation extracted from the C++ source. This checks numerical
// behavior locally; it is explicitly NOT an ESP32 toolchain build.
const header=fs.readFileSync(path.join(__dirname,'../firmware/thermal-model.h'),'utf8'); // Khai báo header MQTT tạm để lưu kết quả fs.readFileSync.
const equation=header.match(/const float k=[\s\S]*?chipTemperature=([^;]+);/)[0] // Khai báo equation để lưu kết quả .replace.
 .replace(/const float /g,'const ').replace(/\(float\)/g,'').replace(/(\d(?:[\d.]*))f\b/g,'$1').replace(/expf\(/g,'Math.exp('); // Sử dụng replace cho biểu thức đang xử lý.
const step=new Function('chipTemperature','pwmRaw','seconds','ambientTemperature','heatWatts','capacityJPerC','passiveWPerC','fanWPerC',equation+'return chipTemperature;'); // Khai báo step để lưu kết quả Function.
const thermal=require('../config.json').thermal; // Khai báo thermal để lưu thermal.
const model=(t,p,dt,q=50)=>dt<=0?t:step(t,p,dt,thermal.ambientC,q,thermal.capacityJPerC,thermal.passiveWPerC,thermal.fanWPerC); // Khai báo model để lưu hàm xử lý.
test('thermal equation responds to actual PWM, elapsed time, load and ambient equilibrium',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const low=model(45,77,1),boost=model(45,255,1);assert.ok(boost<low);assert.ok(boost<45);assert.ok(model(45,255,2)<boost); // Khai báo low để lưu kết quả model; Khai báo boost để lưu kết quả model.
 assert.equal(model(45,255,0),45);assert.ok(model(45,255,1,225)>45);assert.ok(model(45,255,1,5)<boost); // Xác nhận kết quả model bằng 45.
 assert.ok(Math.abs(model(model(45,255,0.4),255,0.6)-boost)<1e-10); // Yêu cầu kết quả Math.abs nhỏ hơn 1e-10.
 assert.ok(Math.abs((45-boost)-1)>0.1,'no fixed -1C/sec decrement');assert.ok(model(45,255,1e-6)>44.999); // Yêu cầu kết quả Math.abs lớn hơn 0.1.
}); // Kết thúc bài kiểm thử.
test('firmware integrates only one model, samples DS18B20 exclusively, preserves controller and dedup',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const {buildFirmware}=require('../scripts/build-firmware.cjs');const source=buildFirmware(); // Nạp ../scripts/build-firmware.cjs để sử dụng buildFirmware.
 assert.equal((source.match(/chip\.capNhatNhiet\(/g)||[]).length,1);assert.ok(source.includes('if(sensorDriveModel) chip.capNhatNhiet(cnc.duty,')); // Xác nhận độ dài dữ liệu bằng 1.
 assert.ok(source.includes('cnc.nhanMau(t,now)'));assert.ok(!source.includes('cnc.nhanMau(controlSource')); // Yêu cầu danh sách có chuỗi "cnc.nhanMau(t,now)".
 assert.ok(source.includes('chip.chipTemperature=dsTemperature'));assert.ok(source.includes('if(!duplicate)')); // Yêu cầu danh sách có chuỗi "chip.chipTemperature=dsTemperature".
 assert.ok(source.includes('last_command_id'));assert.ok(source.includes('sensor_drive')); // Yêu cầu danh sách có chuỗi "last_command_id".
}); // Kết thúc bài kiểm thử.
