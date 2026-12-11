const fs=require('node:fs'),path=require('node:path'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path.
const {chromium}=require('playwright'),mqtt=require('mqtt'); // Nạp playwright để sử dụng chromium; Nạp mqtt để sử dụng mqtt.
const cfg=require('../config.json'),root=path.resolve(__dirname,'..'); // Nạp ../config.json để sử dụng cfg.
const dir=path.join(root,'evidence','serial-before-'+Date.now());fs.mkdirSync(dir,{recursive:true}); // Khai báo thư mục để lưu kết quả path.join.
const wait=ms=>new Promise(r=>setTimeout(r,ms)); // Khai báo wait để lưu hàm xử lý.
async function until(fn,label,ms=240000){const end=Date.now()+ms;let next=Date.now()+15000;while(Date.now()<end){if(await fn())return;if(Date.now()>next){console.log('Waiting: '+label);next=Date.now()+15000;}await wait(250);}throw Error('Timeout '+label);} // Hàm until: chờ điều kiện đạt trong giới hạn thời gian.
const report={started:new Date().toISOString(),directory:dir,samples:[],errors:[]}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
let browser,client,page; // Khai báo browser cho bước xử lý sau; Khai báo MQTT client cho bước xử lý sau; Khai báo page cho bước xử lý sau.
(async()=>{try{ // Gọi callback để tiếp tục bước xử lý.
 const topic=cfg.topicRoot+'/serial-diagnostic-'+Date.now(); // Khai báo topic MQTT để lưu topicRoot cộng chuỗi "/serial-diagnostic-" cộng kết quả Date.now.
 client=mqtt.connect('mqtt://'+cfg.broker+':'+cfg.brokerPort,{reconnectPeriod:0,connectTimeout:10000}); // Cập nhật MQTT client bằng kết quả mqtt.connect.
 client.on('message',(t,b)=>{try{report.samples.push(JSON.parse(b));}catch{}}); // Đăng ký xử lý sự kiện message.
 await new Promise((r,j)=>{client.once('connect',r);client.once('error',j);});await client.subscribeAsync(topic+'/telemetry'); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
 browser=await chromium.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});page=await browser.newPage({viewport:{width:1500,height:1100}}); // Cập nhật browser bằng kết quả chromium.launch.
 page.on('pageerror',e=>report.errors.push(e.message)); // Đăng ký xử lý sự kiện pageerror.
 await page.goto(cfg.projectUrl,{waitUntil:'domcontentloaded',timeout:45000}); // Chờ hoàn tất: Gọi page.goto để tiếp tục bước xử lý.
 await page.waitForFunction(()=>window.monaco?.editor?.getModels().length); // Chờ hoàn tất: Chờ trạng thái yêu cầu xuất hiện trước khi tiếp tục.
 report.onlineFiles={}; // Cập nhật onlineFiles bằng đối tượng dữ liệu.
 for(const name of ['sketch.ino','diagram.json','libraries.txt']){ // Duyệt từng mục trong danh sách 3 mục để xử lý độc lập.
  await page.getByRole('button',{name,exact:true}).click();await wait(150); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  const content=await page.evaluate(n=>window.monaco.editor.getModels().find(m=>m.uri.toString().endsWith(n)).getValue(),name); // Khai báo content để lưu kết quả page.evaluate.
  fs.writeFileSync(path.join(dir,'online-'+name),content);report.onlineFiles[name]={bytes:content.length}; // Ghi dữ liệu vào tệp đã chọn.
  if(name==='diagram.json')report.onlineDiagram=JSON.parse(content); // Chỉ xử lý nhánh này khi tên mục bằng chuỗi "diagram.json".
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 const source=fs.readFileSync(path.join(root,'firmware/sketch.ino'),'utf8').replace(`const char* ROOT = "${cfg.topicRoot}";`,`const char* ROOT = "${topic}";`); // Khai báo mã nguồn hoặc nguồn dữ liệu để lưu kết quả .replace.
 fs.copyFileSync(path.join(root,'firmware/sketch.ino'),path.join(dir,'workspace-sketch.ino')); // Sao chép tệp và giữ nguyên nội dung byte.
 fs.copyFileSync(path.join(root,'firmware/diagram.json'),path.join(dir,'workspace-diagram.json')); // Sao chép tệp và giữ nguyên nội dung byte.
 await page.getByRole('button',{name:'sketch.ino',exact:true}).click(); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
 await page.evaluate(s=>window.monaco.editor.getModels().find(m=>m.uri.toString().endsWith('sketch.ino')).setValue(s),source); // Chờ hoàn tất: Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
 await wait(700);await page.getByRole('button',{name:'Start the simulation',exact:true}).click(); // Chờ hoàn tất: Gọi wait để tiếp tục bước xử lý.
 await until(()=>report.samples.length>=4,'baseline telemetry'); // Chờ hoàn tất: Chờ điều kiện đạt trong giới hạn thời gian.
 report.body=await page.locator('body').innerText(); // Cập nhật body bằng kết quả .innerText.
 report.dom=await page.evaluate(()=>{ // Cập nhật dom bằng kết quả page.evaluate.
  const out=[];function scan(node){for(const e of node.querySelectorAll('*')){ // Khai báo kết quả đầu ra để lưu danh sách 0 mục.
   if(/serial|terminal|xterm/i.test(e.tagName+' '+e.className+' '+e.id)){const b=e.getBoundingClientRect();out.push({tag:e.tagName,cls:String(e.className),id:e.id,rect:{x:b.x,y:b.y,w:b.width,h:b.height},text:e.textContent?.slice(-1500)});} // Chỉ xử lý nhánh này khi kết quả /serial|terminal|xterm/i.test.
   if(e.shadowRoot)scan(e.shadowRoot); // Chỉ xử lý nhánh này khi shadowRoot.
  }}scan(document); // Gọi scan để tiếp tục bước xử lý.
  const esp=document.querySelector('wokwi-esp32-devkit-v1');return {elements:out,esp:esp?{keys:Object.keys(esp),pins:esp.pinInfo||esp.pins,prototype:Object.getOwnPropertyNames(Object.getPrototypeOf(esp))}:null,buttons:[...document.querySelectorAll('button')].map(e=>({text:e.textContent,label:e.getAttribute('aria-label'),title:e.title}))}; // Khai báo esp để lưu kết quả document.querySelector.
 }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 await page.screenshot({path:path.join(dir,'baseline.png'),fullPage:true}); // Chờ hoàn tất: Gọi page.screenshot để tiếp tục bước xử lý.
 report.result='OBSERVED';console.log(JSON.stringify({directory:dir,samples:report.samples.length,onlineSerial:report.onlineDiagram.serialMonitor,dom:report.dom,body:report.body.slice(-3500)},null,2)); // Cập nhật kết quả xử lý bằng chuỗi "OBSERVED".
}catch(e){report.error=e.stack;console.error(e);process.exitCode=1;} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
finally{if(page){const stop=page.getByRole('button',{name:'Stop the simulation',exact:true});if(await stop.count())await stop.click().catch(()=>{});}if(browser)await browser.close();if(client)await client.endAsync(true);fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(root,'evidence/latest-serial-before.json'),JSON.stringify(report,null,2));}})(); // Chỉ xử lý nhánh này khi page.
