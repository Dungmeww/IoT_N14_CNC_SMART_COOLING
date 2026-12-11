// Visible, temporary Wokwi browser session for editing the existing FINAL project.
// Never export browser state, and do not create or save a copy of the project.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:net để sử dụng net.
const {chromium}=require('playwright'); // Nạp playwright để sử dụng chromium.
const cfg=require('../config.json'),root=path.resolve(__dirname,'..'); // Nạp ../config.json để sử dụng cfg.
const sessionDir=path.join(root,'.cloud-session');fs.mkdirSync(sessionDir,{recursive:true}); // Khai báo sessionDir để lưu kết quả path.join.
async function freePort(){const s=net.createServer();await new Promise((r,j)=>{s.once('error',j);s.listen(0,'127.0.0.1',r)});const port=s.address().port;await new Promise(r=>s.close(r));return port;} // Hàm freePort: xử lý freePort trong mô-đun hiện tại.
let browser; // Khai báo browser cho bước xử lý sau.
(async()=>{ // Gọi .catch để tiếp tục bước xử lý.
 const port=await freePort(); // Khai báo cổng mạng để lưu kết quả freePort.
 browser=await chromium.launch({ // Cập nhật browser bằng kết quả chromium.launch.
  executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:false, // Đặt trường executablePath của đối tượng dữ liệu hoặc cấu hình.
  args:['--remote-debugging-address=127.0.0.1',`--remote-debugging-port=${port}`] // Đặt trường tham số chạy của đối tượng dữ liệu hoặc cấu hình.
 }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 const context=await browser.newContext({viewport:{width:1500,height:1050}}); // Khai báo context để lưu kết quả browser.newContext.
 const state={pid:process.pid,endpoint:`http://127.0.0.1:${port}`,projectUrl:cfg.projectUrl,started:new Date().toISOString(),status:'OPEN'}; // Khai báo trạng thái để lưu đối tượng dữ liệu.
 fs.writeFileSync(path.join(sessionDir,'session.json'),JSON.stringify(state,null,2)); // Ghi dữ liệu vào tệp đã chọn.
 const markClosed=()=>{fs.writeFileSync(path.join(sessionDir,'session.json'),JSON.stringify({...state,status:'CLOSED'},null,2));}; // Khai báo markClosed để lưu hàm xử lý.
 context.on('close',markClosed);browser.on('disconnected',markClosed); // Đăng ký xử lý sự kiện close.
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>browser.close()); // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
 const page=context.pages()[0]||await context.newPage(); // Khai báo page để lưu 0 hoặc kết quả context.newPage.
 await page.goto(cfg.projectUrl,{waitUntil:'domcontentloaded',timeout:60000}); // Chờ hoàn tất: Gọi page.goto để tiếp tục bước xử lý.
 await page.waitForFunction(()=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith('sketch.ino')),null,{timeout:60000}); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
 console.log(JSON.stringify({status:'READY',endpoint:state.endpoint,title:await page.title(),url:page.url(),buttons:await page.getByRole('button').allTextContents()},null,2)); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
})().catch(async e=>{console.error(e.stack);process.exitCode=1;if(browser)await browser.close().catch(()=>{});}); // Sử dụng catch cho biểu thức đang xử lý.
