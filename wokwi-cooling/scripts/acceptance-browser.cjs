const assert=require('node:assert/strict'); // Nạp node:assert/strict để sử dụng assert.
async function createDashboard(wokwi,url){ // Hàm createDashboard: xử lý createDashboard trong mô-đun hiện tại.
 const browser=wokwi.context().browser();assert.ok(browser,'Managed Wokwi browser required'); // Khai báo browser để lưu kết quả .browser.
 // browser.newPage() owns its context and forbids context.newPage(). Keep the
 // same browser/ESP32, but create an explicit context for the Dashboard tab.
 const context=await browser.newContext({viewport:{width:1400,height:1000}}); // Khai báo context để lưu kết quả browser.newContext.
 try{const page=await context.newPage();await page.goto(url);await wokwi.bringToFront();return {page,context};} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
 catch(e){await context.close();throw e;} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
} // Kết thúc hàm createDashboard.
function consoleRecorder(report,emit=()=>{},now=Date.now){ // Hàm consoleRecorder: xử lý consoleRecorder trong mô-đun hiện tại.
 const seen=new Map();report.console=[];report.console_total=0;report.pageerror_total=0;report.console_overflow=0; // Khai báo seen để lưu kết quả Map.
 return (type,message)=>{ // Trả về hàm xử lý cho nơi gọi.
  report.console_total++;if(type==='pageerror')report.pageerror_total++; // Tăng console_total sau lượt xử lý.
  const key=type+':'+message.slice(0,4096);let item=seen.get(key); // Khai báo key để lưu type cộng chuỗi ":" cộng kết quả message.slice.
  if(item){item.count++;item.last_at=now();if(item.count%100===0)emit({...item});} // Chỉ xử lý nhánh này khi item.
  else if(seen.size<200){item={type,message:message.slice(0,4096),count:1,first_at:now(),last_at:now()};seen.set(key,item);report.console.push(item);emit({...item});} // Chỉ xử lý nhánh này khi size nhỏ hơn 200.
  else report.console_overflow++; // Tăng console_overflow sau lượt xử lý.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc hàm consoleRecorder.
module.exports={createDashboard,consoleRecorder}; // Cập nhật exports bằng đối tượng dữ liệu.
