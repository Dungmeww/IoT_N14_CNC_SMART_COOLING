// Attach only to the dedicated, user-authorized Wokwi account browser.
const fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp playwright để sử dụng chromium.
const {createHash}=require('node:crypto'); // Nạp node:crypto để sử dụng createHash.
const {loadWorkspaceFiles}=require('./session-files.cjs'); // Nạp ./session-files.cjs để sử dụng loadWorkspaceFiles.
const root=path.resolve(__dirname,'..'),session=JSON.parse(fs.readFileSync(path.join(root,'.cloud-session/session.json'),'utf8')); // Khai báo thư mục gốc để lưu kết quả path.resolve; Khai báo phiên cảm biến để lưu kết quả JSON.parse.
(async()=>{ // Gọi .catch để tiếp tục bước xử lý.
 if(['save-final','prepare-copy'].includes(process.argv[2]))throw Error('Cloud FINAL is already provisioned. Refusing to create another project or run the retired Save a Copy flow.'); // Chỉ xử lý nhánh này khi danh sách có 2.
 if(process.argv[2]==='close-session'&&session.status==='CLOSED'){console.log('Dedicated Wokwi account browser is already closed.');process.exit(0);} // Chỉ xử lý nhánh này khi 2 bằng chuỗi "close-session" và kết quả trạng thái bằng chuỗi "CLOSED".
 const browser=await chromium.connectOverCDP(session.endpoint); // Khai báo browser để lưu kết quả chromium.connectOverCDP.
 if(process.argv[2]==='close-session'){ // Chỉ xử lý nhánh này khi 2 bằng chuỗi "close-session".
  const cdp=await browser.newBrowserCDPSession();await cdp.send('Browser.close').catch(()=>{}); // Khai báo cdp để lưu kết quả browser.newBrowserCDPSession.
  console.log('Dedicated Wokwi account browser closed.');process.exit(0); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 const pages=browser.contexts().flatMap(c=>c.pages()); // Khai báo pages để lưu kết quả .flatMap.
 const page=pages.find(p=>/^https:\/\/wokwi\.com\/projects\//.test(p.url())); // Khai báo page để lưu kết quả pages.find.
 if(!page)throw Error('No Wokwi project page in the dedicated account session'); // Chỉ xử lý nhánh này khi không có hoặc không đúng page.
 if(process.argv[2]==='save-final'){ // Chỉ xử lý nhánh này khi 2 bằng chuỗi "save-final".
  if(page.url().split('?')[0]!==session.projectUrl)throw Error('Refuse to save over an unexpected project'); // Chỉ xử lý nhánh này khi 0 khác projectUrl.
  const accepted=JSON.parse(fs.readFileSync(path.join(root,'evidence/latest-live.json'),'utf8')); // Khai báo cờ chấp nhận lệnh để lưu kết quả JSON.parse.
  if(accepted.result!=='PASS')throw Error('Latest live acceptance is not PASS'); // Chỉ xử lý nhánh này khi kết quả xử lý khác chuỗi "PASS".
  for(const file of accepted.loadedFiles){ // Duyệt từng mục trong loadedFiles để xử lý độc lập.
   const text=await page.evaluate(name=>window.monaco.editor.getModels().find(m=>m.uri.toString().endsWith(name))?.getValue(),file.name); // Khai báo nội dung văn bản để lưu kết quả page.evaluate.
   if(typeof text!=='string'||createHash('sha256').update(text).digest('hex')!==file.sha256)throw Error('Editor source mismatch before Cloud save: '+file.name); // Chỉ xử lý nhánh này khi kiểu dữ liệu của nội dung văn bản khác chuỗi "string" hoặc kết quả .digest khác hash SHA-256.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  const dialog=page.getByRole('dialog');await dialog.waitFor({state:'visible'}); // Khai báo tiến trình hộp đăng nhập để lưu kết quả page.getByRole.
  const name=dialog.getByRole('textbox');if(await name.count()!==1)throw Error('Expected one project-name field'); // Khai báo tên mục để lưu kết quả dialog.getByRole.
  await name.fill('N14 – CNC Smart Cooling – FINAL'); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  await dialog.getByRole('button',{name:'Save Copy',exact:true}).click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  await page.waitForURL(url=>/^https:\/\/wokwi\.com\/projects\/\d+$/.test(url.href)&&url.href!==session.projectUrl,{timeout:60000}); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
  await page.waitForFunction(()=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith('sketch.ino')),null,{timeout:60000}); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
  const receipt={title:'N14 – CNC Smart Cooling – FINAL',projectUrl:page.url(),originalProjectUrl:session.projectUrl,savedAt:new Date().toISOString(),sourceFiles:accepted.loadedFiles,verification:'PENDING_INDEPENDENT_CLOUD_REOPEN',backup:'versioned project backup'}; // Khai báo receipt để lưu đối tượng dữ liệu.
  fs.writeFileSync(path.join(root,'cloud-final.json'),JSON.stringify(receipt,null,2)+'\n'); // Ghi dữ liệu vào tệp đã chọn.
  fs.writeFileSync(path.join(root,'evidence/cloud-save-receipt.json'),JSON.stringify(receipt,null,2)+'\n'); // Ghi dữ liệu vào tệp đã chọn.
  await page.close();console.log(JSON.stringify({...receipt,creatorPageClosed:true},null,2));process.exit(0); // Chờ hoàn tất: Kết thúc hoặc giải phóng page theo vòng đời phiên.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 if(process.argv[2]==='prepare-copy'){ // Chỉ xử lý nhánh này khi 2 bằng chuỗi "prepare-copy".
  if(page.url().split('?')[0]!==session.projectUrl)throw Error('Only prepare a copy from the original project'); // Chỉ xử lý nhánh này khi 0 khác projectUrl.
  const accepted=JSON.parse(fs.readFileSync(path.join(root,'evidence/latest-live.json'),'utf8')); // Khai báo cờ chấp nhận lệnh để lưu kết quả JSON.parse.
  if(accepted.result!=='PASS')throw Error('Latest firmware acceptance is not PASS'); // Chỉ xử lý nhánh này khi kết quả xử lý khác chuỗi "PASS".
  for(const file of accepted.loadedFiles){const value=fs.readFileSync(path.join(root,'firmware',file.name));if(createHash('sha256').update(value).digest('hex')!==file.sha256)throw Error('Source changed after live acceptance: '+file.name);} // Duyệt từng mục trong loadedFiles để xử lý độc lập.
  const files=await loadWorkspaceFiles(page); // Khai báo danh sách tệp để lưu kết quả loadWorkspaceFiles.
  await page.getByRole('button',{name:'Save',exact:true}).locator('..').getByRole('button').nth(1).click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  await page.getByRole('menuitem',{name:'Save a copy',exact:true}).click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  await page.waitForTimeout(1500); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
  console.log(JSON.stringify({files,url:page.url().split('?')[0],dialogs:await page.getByRole('dialog').allTextContents(),buttons:await page.getByRole('button').allTextContents()},null,2));process.exit(0); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 if(process.argv[2]==='save-menu'){ // Chỉ xử lý nhánh này khi 2 bằng chuỗi "save-menu".
  await page.getByRole('button',{name:'Save',exact:true}).locator('..').getByRole('button').nth(1).click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  console.log(JSON.stringify({menu:await page.getByRole('menuitem').allTextContents(),visibleText:(await page.locator('body').innerText()).slice(0,1500)},null,2));process.exit(0); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 if(process.argv[2]==='save-layout'){ // Chỉ xử lý nhánh này khi 2 bằng chuỗi "save-layout".
  console.log(JSON.stringify(await page.getByRole('button',{name:'Save',exact:true}).evaluate(b=>[b.parentElement,b.parentElement.parentElement].map(e=>({tag:e.tagName,children:Array.from(e.children).map(x=>({tag:x.tagName,text:x.textContent.slice(0,100),label:x.getAttribute('aria-label')}))}))),null,2));process.exit(0); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 const buttons=await page.locator('button').evaluateAll(nodes=>nodes.map(b=>({text:b.textContent.trim(),title:b.title,label:b.getAttribute('aria-label'),popup:b.getAttribute('aria-haspopup'),testId:b.getAttribute('data-testid')}))); // Khai báo buttons để lưu kết quả .evaluateAll.
 console.log(JSON.stringify({url:page.url().split('?')[0],title:await page.title(),authenticationRequired:buttons.some(b=>/Sign in/.test(b.text)),buttons},null,2)); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
 process.exit(0); // Disconnect CDP without closing the user's account browser. | Gọi process.exit để tiếp tục bước xử lý.
})().catch(e=>{console.error(e.stack);process.exit(1);}); // Sử dụng catch cho biểu thức đang xử lý.
