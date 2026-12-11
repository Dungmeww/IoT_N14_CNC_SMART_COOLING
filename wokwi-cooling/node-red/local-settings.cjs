'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const path=require('node:path'),{spawnSync}=require('node:child_process'); // Nạp node:path để sử dụng path; Nạp node:child_process để sử dụng spawnSync.
// Dùng runtime và cổng của profile Local.
const profile=require('../scripts/mqtt-profile.cjs').loadMqttProfile('local'); // Khai báo hồ sơ cấu hình để lưu kết quả .loadMqttProfile.
const ps=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'); // Khai báo ps để lưu kết quả path.join.
// Đọc khóa mã hóa credential Node-RED qua provider private.
const r=spawnSync(ps,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File', // Khai báo r để lưu kết quả spawnSync.
  path.resolve(__dirname,'../scripts/node-red-local-key.ps1')],{windowsHide:true,stdio:['pipe','pipe','pipe'],timeout:15000,maxBuffer:4096, // Gọi path.resolve để tiếp tục bước xử lý.
  input:JSON.stringify({schemaVersion:1,operation:'read',expectedRoot:profile.paths.privateRoot})}); // Đặt trường input của đối tượng dữ liệu hoặc cấu hình.
try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  // Dừng nếu provider lỗi hoặc kết quả khóa sai định dạng.
  if(r.error||r.status!==0||r.stderr.length||r.stdout.length!==44)throw Error(); // Chỉ xử lý nhánh này khi thông tin lỗi hoặc kết quả trạng thái khác 0 hoặc độ dài dữ liệu hoặc độ dài dữ liệu khác 44.
  const secret=r.stdout.toString('ascii'); // Khai báo dữ liệu bí mật để lưu kết quả r.stdout.toString.
  // Ghép settings chung với khóa mã hóa và giao diện demo Local.
  module.exports={...require('./settings.cjs'),credentialSecret:secret,userDir:profile.paths.runtimeDir,uiPort:profile.nodeRed.port, // Cập nhật exports bằng đối tượng dữ liệu.
    httpAdminMiddleware:require('./demo-observer.cjs').middleware}; // Đặt trường httpAdminMiddleware của đối tượng dữ liệu hoặc cấu hình.
}catch{throw Error('Local Node-RED private settings failed (details redacted)');} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
// Xóa buffer trả về sau khi nạp settings.
finally{r.stdout?.fill(0);r.stderr?.fill(0);} // Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
