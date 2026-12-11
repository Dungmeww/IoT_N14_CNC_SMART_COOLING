const fs=require('node:fs'),path=require('node:path'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path.
const {chromium}=require('playwright'); // Nạp playwright để sử dụng chromium.
(async()=>{let browser;try{ // Gọi .catch để tiếp tục bước xử lý.
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true}); // Cập nhật browser bằng kết quả chromium.launch.
 const page=await browser.newPage({viewport:{width:1500,height:1100}}); // Khai báo page để lưu kết quả browser.newPage.
 await page.goto(`http://127.0.0.1:${process.env.WOKWI_RED_PORT||1882}/dashboard/cnc`); // Chờ hoàn tất: Gọi page.goto để tiếp tục bước xử lý.
 await page.getByTestId('boost').waitFor(); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
 await page.waitForFunction(()=>document.querySelector('[data-testid="boost"]')?.disabled===false,{timeout:45000}); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
 const report={at:new Date().toISOString(),source:'Read-only check of interactive Wokwi session on running dashboard', // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
  temperature:await page.getByTestId('temperature').innerText(),chipTemperature:await page.getByTestId('chip-temperature').innerText(), // Đặt trường nhiệt độ của đối tượng dữ liệu hoặc cấu hình.
  pwm:await page.getByTestId('pwm-raw').innerText(),state:await page.getByTestId('state').innerText(),heat:await page.getByTestId('heat-watts').innerText(),boostEnabled:!await page.getByTestId('boost').isDisabled()}; // Đặt trường công suất quạt của đối tượng dữ liệu hoặc cấu hình.
 fs.writeFileSync(path.resolve(__dirname,'../evidence/running-session.json'),JSON.stringify(report,null,2)); // Ghi dữ liệu vào tệp đã chọn.
 await page.screenshot({path:path.resolve(__dirname,'../evidence/running-session.png'),fullPage:true});console.log(JSON.stringify(report,null,2)); // Chờ hoàn tất: Gọi page.screenshot để tiếp tục bước xử lý.
}finally{if(browser)await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;}); // Chỉ xử lý nhánh này khi browser.
