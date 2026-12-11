const fs=require('node:fs'),path=require('node:path'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path.
const {chromium}=require('playwright'); // Nạp playwright để sử dụng chromium.
const dir=path.resolve(__dirname,'../evidence');fs.mkdirSync(dir,{recursive:true}); // Khai báo thư mục để lưu kết quả path.resolve.
(async()=>{let browser;try{ // Gọi .catch để tiếp tục bước xử lý.
 browser=await chromium.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true}); // Cập nhật browser bằng kết quả chromium.launch.
 const page=await browser.newPage({viewport:{width:1500,height:1000}}); // Khai báo page để lưu kết quả browser.newPage.
 const response=await page.goto('https://wokwi.com/projects/477576818528089089',{waitUntil:'domcontentloaded',timeout:45000}); // Khai báo phản hồi để lưu kết quả page.goto.
 await page.waitForTimeout(2000); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
 fs.writeFileSync(path.join(dir,'current-page.html'),await page.content()); // Ghi dữ liệu vào tệp đã chọn.
 fs.writeFileSync(path.join(dir,'current-page.txt'),await page.locator('body').innerText()); // Ghi dữ liệu vào tệp đã chọn.
 const state=await page.evaluate(()=>({next:window.__NEXT_DATA__,keys:Object.keys(window).filter(k=>/wokwi|project|monaco|store/i.test(k))})); // Khai báo trạng thái để lưu kết quả page.evaluate.
 await page.waitForFunction(()=>window.monaco?.editor?.getModels().length>0,{timeout:15000}); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
 const reference=path.resolve(__dirname,'../reference');fs.mkdirSync(reference,{recursive:true}); // Khai báo reference để lưu kết quả path.resolve.
 for(const name of ['sketch.ino','diagram.json','libraries.txt']) { // Duyệt từng mục trong danh sách 3 mục để xử lý độc lập.
   await page.getByRole('button',{name,exact:true}).click();await page.waitForTimeout(200); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
   const models=await page.evaluate(()=>window.monaco.editor.getModels().map(m=>({uri:m.uri.toString(),value:m.getValue()}))); // Khai báo models để lưu kết quả page.evaluate.
   const model=models.find(m=>m.uri.endsWith('/'+name)||m.uri.endsWith(name)); // Khai báo model để lưu kết quả models.find.
   if(!model)throw Error(`Không đọc được ${name}: ${models.map(m=>m.uri)}`); // Chỉ xử lý nhánh này khi không có hoặc không đúng model.
   fs.writeFileSync(path.join(reference,name),model.value); // Ghi dữ liệu vào tệp đã chọn.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 fs.writeFileSync(path.join(reference,'provenance.json'),JSON.stringify({url:page.url(),fetchedAt:new Date().toISOString(),files:['sketch.ino','diagram.json','libraries.txt']},null,2)); // Ghi dữ liệu vào tệp đã chọn.
 fs.writeFileSync(path.join(dir,'page-state.json'),JSON.stringify(state,null,2)); // Ghi dữ liệu vào tệp đã chọn.
 await page.screenshot({path:path.join(dir,'before.png'),fullPage:true}); // Chờ hoàn tất: Gọi page.screenshot để tiếp tục bước xử lý.
 console.log(JSON.stringify({status:response.status(),title:await page.title(),buttons:await page.getByRole('button').allTextContents(),state,body:(await page.locator('body').innerText()).slice(-16000)},null,2)); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
}finally{if(browser)await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;}); // Chỉ xử lý nhánh này khi browser.
