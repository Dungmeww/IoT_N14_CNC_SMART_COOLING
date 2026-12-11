const test=require('node:test'),assert=require('node:assert/strict'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert.
const {TelnetReceiver,parseData,verifyBuild}=require('../scripts/read-vscode-serial.cjs'); // Nạp ../scripts/read-vscode-serial.cjs để sử dụng TelnetReceiver, parseData, verifyBuild.
test('receive-only decoder preserves escaped IAC across chunks and removes Telnet negotiation',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const d=new TelnetReceiver(); // Khai báo d để lưu kết quả TelnetReceiver.
 const parts=[[65,255],[255,66,255,253],[44,67,255,250,44,1,255],[240,68]].map(x=>d.decode(Buffer.from(x))); // Khai báo parts để lưu kết quả .map.
 assert.deepEqual([...Buffer.concat(parts)],[65,255,66,67,68]); // Đối chiếu toàn bộ cấu trúc danh sách 1 mục với danh sách 5 mục.
}); // Kết thúc bài kiểm thử.
test('Serial parser keeps DS temperature distinct from model and accepts initial sensor fault',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const suffix=' pwm_raw=128 pwm=50.2% state=AUTO boost_ms=0 seq=2 uptime_ms=2599 boot=abc123 heat_w=50.0'; // Khai báo suffix để lưu chuỗi " pwm_raw=128 pwm=50.2% state=AUTO b".
 const valid=parseData('[DATA] sensor=45.00C sensor_ok=true chip_model=44.89C'+suffix); // Khai báo cờ hợp lệ để lưu kết quả đọc dòng Serial thành số đo, PWM, trạng thái và mã Boot.
 assert.equal(valid.sensor,45);assert.equal(valid.chip_model,44.89);assert.equal(valid.seq,2); // Xác nhận sensor bằng 45.
 const initial=parseData('[DATA] sensor=nanC sensor_ok=false chip_model=45.00C'+suffix); // Khai báo initial để lưu kết quả đọc dòng Serial thành số đo, PWM, trạng thái và mã Boot.
 assert.equal(initial.sensor,null);assert.equal(initial.sensor_ok,false); // Xác nhận sensor bằng null.
 assert.equal(parseData('[DATA] incomplete'),null); // Xác nhận kết quả đọc dòng Serial thành số đo, PWM, trạng thái và mã Boot bằng null.
}); // Kết thúc bài kiểm thử.
test('primary Local config identifies verified ELF/BIN and all pinned source files',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const selected=require('../profiles/local-main.json'); // Đọc build Local mà launcher chính sẽ sử dụng.
 const b=verifyBuild({profile:selected.profile,buildId:selected.buildId}); // Xác minh binary và source của đúng build Local hiện tại.
 assert.equal(b.profile,'local');assert.equal(b.buildId,selected.buildId); // Yêu cầu kết quả xác minh khớp lựa chọn của bản chính.
 assert.deepEqual(Object.keys(b.files).sort(),['diagram.json','elf','firmware','libraries.txt','sketch.ino'].sort()); // Kiểm đủ binary, ELF và ba tệp nguồn đã ghim trong bản kê Local.
 assert.match(b.files.firmware.path,/sketch\.ino\.merged\.bin$/); // Kiểm tra đường dẫn đúng mẫu quy định.
}); // Kết thúc bài kiểm thử.
