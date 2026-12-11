// Read the saved source from the exact FINAL URL in a fresh browser context.
const {chromium}=require('playwright'); // Nạp playwright để sử dụng chromium.
const cfg=require('../config.json'); // Nạp ../config.json để sử dụng cfg.
const {readCloudFiles}=require('./session-files.cjs'); // Nạp ./session-files.cjs để sử dụng readCloudFiles.
(async()=>{ // Gọi .catch để tiếp tục bước xử lý.
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true}); // Khai báo browser để lưu kết quả chromium.launch.
 try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  const page=await browser.newPage(); // Khai báo page để lưu kết quả browser.newPage.
  await page.goto(cfg.finalProjectUrl,{waitUntil:'domcontentloaded',timeout:60000}); // Chờ hoàn tất: Gọi page.goto để tiếp tục bước xử lý.
  await page.waitForFunction(()=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith('sketch.ino')),null,{timeout:60000}); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
  if(page.url().split('?')[0]!==cfg.finalProjectUrl)throw Error(`Unexpected project URL: ${page.url()}`); // Chỉ xử lý nhánh này khi 0 khác finalProjectUrl.
  console.log(JSON.stringify({projectUrl:page.url().split('?')[0],files:await readCloudFiles(page)},null,2)); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
 }finally{await browser.close();} // Chờ hoàn tất: Kết thúc hoặc giải phóng browser theo vòng đời phiên.
})().catch(e=>{console.error(e.stack);process.exitCode=1;}); // Sử dụng catch cho biểu thức đang xử lý.
