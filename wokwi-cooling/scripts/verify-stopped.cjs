// Run in the user's project terminal AFTER Ctrl+C. Read/probe only: never kills
// a process, removes a lock, changes a port or starts another runtime.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:net để sử dụng net.
const root=path.resolve(__dirname,'..'),cfg=require('../config.json'); // Khai báo thư mục gốc để lưu kết quả path.resolve; Nạp ../config.json cho cấu hình.
function isDead(pid,probe=process.kill){ // Hàm isDead: xử lý isDead trong mô-đun hiện tại.
 if(!Number.isSafeInteger(pid)||pid<=0)throw Error('Missing trustworthy project owner PID'); // Chỉ xử lý nhánh này khi không có hoặc không đúng điều kiện kiểu số của pid hoặc pid không vượt quá 0.
 try{probe(pid,0);return false;}catch(e){if(e.code==='ESRCH')return true;throw Error('Cannot verify project PID '+pid+': '+e.code);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
} // Kết thúc hàm isDead.
function freePort(){return new Promise((resolve,reject)=>{const server=net.createServer();server.once('error',reject);server.listen(cfg.nodeRedPort,'127.0.0.1',()=>server.close(resolve));});} // Hàm freePort: xử lý freePort trong mô-đun hiện tại.
function findSignal(events,opened){return events.find(e=>e.event==='signal'&&e.signal==='SIGINT'&&e.pid===opened.owners.launcher&&Date.parse(e.at)>=Date.parse(opened.at));} // Hàm findSignal: xử lý findSignal trong mô-đun hiện tại.
async function verifyStopped(){ // Hàm verifyStopped: xử lý verifyStopped trong mô-đun hiện tại.
 const opened=JSON.parse(fs.readFileSync(path.join(root,'evidence/last-open-files.json'))); // Khai báo opened để lưu kết quả JSON.parse.
 if(opened.url!==cfg.projectUrl||opened.saved!==false||!opened.owners)throw Error('Need last-open evidence from current launcher with project owners'); // Chỉ xử lý nhánh này khi url khác projectUrl hoặc saved khác sai hoặc không có hoặc không đúng owners.
 const owners=Object.values(opened.owners),deadline=Date.now()+20000; // Khai báo owners để lưu kết quả Object.values; Khai báo hạn chờ để lưu kết quả Date.now cộng 20000.
 while(true){ // Tiếp tục vòng lặp khi đúng.
  if(owners.every(pid=>isDead(pid))&&!['node-red','wokwi-session'].some(n=>fs.existsSync(path.join(root,'runtime',n+'.lock'))))break; // Chỉ xử lý nhánh này khi kết quả owners.every và không có hoặc không đúng kết quả .some.
  if(Date.now()>=deadline)throw Error('Project owners/locks still present; no process stopped and no lock removed'); // Chỉ xử lý nhánh này khi kết quả Date.now ít nhất bằng hạn chờ.
  await new Promise(r=>setTimeout(r,200)); // Chờ hoàn tất: Gọi Promise để tiếp tục bước xử lý.
 } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
 await freePort(); // Chờ hoàn tất: Gọi freePort để tiếp tục bước xử lý.
 const lifecycle=path.join(root,'logs/launcher-lifecycle.jsonl'); // Khai báo lifecycle để lưu kết quả path.join.
 const signal=findSignal(fs.existsSync(lifecycle)?fs.readFileSync(lifecycle,'utf8').split('\n').filter(Boolean).map(s=>JSON.parse(s)):[],opened); // Khai báo tín hiệu hủy để lưu kết quả findSignal.
 if(!signal)throw Error('Clean stop found, but no matching launcher SIGINT evidence; not counted as a Ctrl+C cycle'); // Chỉ xử lý nhánh này khi không có hoặc không đúng tín hiệu hủy.
 const file=path.join(root,'evidence/launcher-stop-checks.jsonl'); // Khai báo đường dẫn tệp để lưu kết quả path.join.
 const previous=fs.existsSync(file)?fs.readFileSync(file,'utf8').split('\n').filter(Boolean).map(s=>JSON.parse(s)):[]; // Khai báo previous để lưu giá trị tùy điều kiện.
 if(previous.some(e=>e.opened_at===opened.at)){console.log('Already verified this stopped session; not counted twice.');return;} // Chỉ xử lý nhánh này khi kết quả previous.some.
 const result={at:new Date().toISOString(),opened_at:opened.at,owners:opened.owners,signal,result:'PASS',layer:'ACTUAL_SIGINT_PROCESS_AND_PORT_PROBE',port:cfg.nodeRedPort,port_free:true,owners_dead:true,locks_absent:true,projectUrl:opened.url,cloud_preflight:opened.cloudPreflight,saved_to_cloud:false}; // Khai báo kết quả xử lý để lưu đối tượng dữ liệu.
 fs.appendFileSync(file,JSON.stringify(result)+'\n');console.log('STOP_CHECK PASS: project owners exited, locks absent, port1882 free. Verified sessions: '+(previous.length+1)); // Gọi fs.appendFileSync để tiếp tục bước xử lý.
} // Kết thúc hàm verifyStopped.
if(require.main===module)verifyStopped().catch(e=>{console.error('STOP_CHECK NOT VERIFIED: '+e.message);process.exitCode=1;}); // Chỉ xử lý nhánh này khi main bằng mô-đun.
module.exports={isDead,findSignal,verifyStopped}; // Cập nhật exports bằng đối tượng dữ liệu.
