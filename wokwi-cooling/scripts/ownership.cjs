const fs=require('node:fs'),path=require('node:path'),net=require('node:net'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:net để sử dụng net.
const root=path.resolve(__dirname,'..'); // Khai báo thư mục gốc để lưu kết quả path.resolve.
// Tạo khóa độc quyền theo PID, ngăn mở trùng phiên.
function acquire(name){ // Hàm acquire: giữ khóa sở hữu để ngăn mở phiên trùng.
 const dir=path.join(root,'runtime');fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,name+'.lock'); // Khai báo thư mục để lưu kết quả path.join.
 for(let attempt=0;attempt<2;attempt++){ // Lặp các bước xử lý trong giới hạn bộ đếm hoặc điều kiện đã đặt.
  try{const fd=fs.openSync(file,'wx');fs.writeFileSync(fd,JSON.stringify({pid:process.pid,started:new Date().toISOString()}));fs.closeSync(fd); // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
   let released=false;const release=()=>{if(!released){released=true;try{if(JSON.parse(fs.readFileSync(file)).pid===process.pid)fs.unlinkSync(file);}catch{}}}; // Khai báo released để lưu sai.
   // Chỉ giải phóng khóa nếu khóa vẫn thuộc chính tiến trình này.
   process.once('exit',release);return release; // Đăng ký xử lý sự kiện exit.
  }catch(e){ // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
   if(e.code!=='EEXIST')throw e; // Chỉ xử lý nhánh này khi mã kết quả hoặc mã nguồn khác chuỗi "EEXIST".
   let data;try{data=JSON.parse(fs.readFileSync(file));}catch{throw Error('Cannot verify existing '+name+' lock; inspect '+file);} // Khai báo dữ liệu cho bước xử lý sau.
   try{process.kill(data.pid,0);}catch(error){if(error.code==='ESRCH'){fs.unlinkSync(file);continue;}throw Error('Cannot verify owner of '+name+' lock; refusing duplicate process');} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
   throw Error(name+' already owned by PID '+data.pid+'; stop its terminal first'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 throw Error('Cannot acquire '+name+' lock'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
} // Kết thúc hàm acquire.
// Kiểm cổng còn trống; gặp cổng bận thì từ chối, không tắt tiến trình khác.
function assertPortFree(port){return new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',e=>reject(Error('Port '+port+' unavailable ('+e.code+'); no process was stopped')));s.listen(port,'127.0.0.1',()=>s.close(resolve));});} // Hàm assertPortFree: kiểm cổng chưa có tiến trình lắng nghe.
// Ngăn mô phỏng cũ cùng phát vào topic Wokwi của đồ án.
async function checkOtherSimulator(){ // Hàm checkOtherSimulator: xử lý checkOtherSimulator trong mô-đun hiện tại.
 try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  const r=await fetch('http://127.0.0.1:3001/api/state',{signal:AbortSignal.timeout(1500)}); // Khai báo r để lưu kết quả fetch.
  if(!r.ok)throw Error('Cannot verify the simulator on port 3001'); // Chỉ xử lý nhánh này khi không có hoặc không đúng ok.
  const state=await r.json(),cfg=require('../config.json'); // Khai báo trạng thái để lưu kết quả r.json; Nạp ../config.json cho cấu hình.
  if(state?.mode==='SIMULATION'&&state.topicRoot===cfg.topicRoot)throw Error('Another simulator publishes the Wokwi topic; stop it first'); // Chỉ xử lý nhánh này khi mode bằng chuỗi "SIMULATION" và topicRoot bằng topicRoot.
 }catch(e){if(e.cause?.code==='ECONNREFUSED')return;throw Error('Cannot verify legacy simulator: '+e.message);} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
} // Kết thúc hàm checkOtherSimulator.
module.exports={acquire,assertPortFree,checkOtherSimulator}; // Cập nhật exports bằng đối tượng dữ liệu.
