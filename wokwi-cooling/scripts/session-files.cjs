const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:crypto để sử dụng createHash.
const root=path.resolve(__dirname,'..'); // Khai báo thư mục gốc để lưu kết quả path.resolve.
const fileNames=['sketch.ino','diagram.json','libraries.txt']; // Khai báo fileNames để lưu danh sách 3 mục.
const hash=s=>createHash('sha256').update(s).digest('hex'); // Hàm hash: tính SHA-256 của tệp để đối chiếu tính toàn vẹn.
async function readCloudFiles(page,{includeContent=false}={}){ // Hàm readCloudFiles: xử lý readCloudFiles trong mô-đun hiện tại.
 const records=[]; // Khai báo records để lưu danh sách 0 mục.
 for(const name of fileNames){ // Duyệt từng mục trong fileNames để xử lý độc lập.
  await page.getByRole('button',{name,exact:true}).click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  await page.waitForFunction(n=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith(n)),name); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
  const value=await page.evaluate(n=>window.monaco.editor.getModels().find(m=>m.uri.toString().endsWith(n)).getValue(),name); // Khai báo value để lưu kết quả page.evaluate.
  records.push({name,sha256:hash(value),bytes:Buffer.byteLength(value),...(includeContent?{content:value}:{})}); // Lưu mục mới vào records.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 await page.getByRole('button',{name:'sketch.ino',exact:true}).click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
 return records; // Trả về records cho nơi gọi.
} // Kết thúc hàm readCloudFiles.
async function loadWorkspaceFiles(page,{overrides={}}={}){ // Hàm loadWorkspaceFiles: xử lý loadWorkspaceFiles trong mô-đun hiện tại.
 const records=[]; // Khai báo records để lưu danh sách 0 mục.
 for(const name of fileNames){ // Duyệt từng mục trong fileNames để xử lý độc lập.
  await page.getByRole('button',{name,exact:true}).click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  await page.waitForFunction(n=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith(n)),name); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
  const value=overrides[name]??fs.readFileSync(path.join(root,'firmware',name),'utf8'); // Khai báo value để lưu [name] hoặc giá trị thay thế kết quả fs.readFileSync.
  // Only this unsaved editor session is changed, never the remote saved project.
  await page.evaluate(({name,value})=>window.monaco.editor.getModels().find(m=>m.uri.toString().endsWith(name)).setValue(value),{name,value}); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  records.push({name,sha256:hash(value),bytes:Buffer.byteLength(value)}); // Lưu mục mới vào records.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 await page.waitForTimeout(500); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
 for(const record of records){ // Duyệt từng mục trong records để xử lý độc lập.
  const loaded=await page.evaluate(n=>window.monaco.editor.getModels().find(m=>m.uri.toString().endsWith(n)).getValue(),record.name); // Khai báo loaded để lưu kết quả page.evaluate.
  if(hash(loaded)!==record.sha256)throw Error(`Nạp sai ${record.name}; không Start mô phỏng`); // Chỉ xử lý nhánh này khi kết quả tính SHA-256 để phát hiện thay đổi tệp khác hash SHA-256.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 await page.getByRole('button',{name:'sketch.ino',exact:true}).click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
 return records; // Trả về records cho nơi gọi.
} // Kết thúc hàm loadWorkspaceFiles.
const serialPanel=page=>page.locator('[class*="serial-monitor_serialMonitor"]').first(); // Khai báo serialPanel để lưu hàm xử lý.
async function verifySerial(page,{timeout=240000}={}){ // Hàm verifySerial: xử lý verifySerial trong mô-đun hiện tại.
 const panel=serialPanel(page); // Khai báo panel để lưu kết quả serialPanel.
 await panel.waitFor({state:'visible',timeout}); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
 await page.waitForFunction(()=>document.querySelector('[class*="serial-monitor_serialMonitor"]')?.textContent.includes('[DATA]'),null,{timeout}); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
 const rect=await panel.boundingBox(); // Khai báo rect để lưu kết quả panel.boundingBox.
 if(!rect||rect.height<80)throw Error('Serial Monitor đang thu gọn hoặc không có diện tích hiển thị'); // Chỉ xử lý nhánh này khi không có hoặc không đúng rect hoặc height nhỏ hơn 80.
 return {visible:true,rect,text:await panel.innerText()}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm verifySerial.
module.exports={loadWorkspaceFiles,readCloudFiles,serialPanel,verifySerial}; // Cập nhật exports bằng đối tượng dữ liệu.
