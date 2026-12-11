const {fork}=require('node:child_process'),path=require('node:path'); // Nạp node:child_process để sử dụng fork; Nạp node:path để sử dụng path.
const fs=require('node:fs'); // Nạp node:fs để sử dụng fs.
const vscode=process.argv.includes('--vscode'); // Khai báo vscode để lưu danh sách có chuỗi "--vscode".
const children=new Set();let closing=false; // Khai báo children để lưu kết quả Set.
function stop(){if(closing)return;closing=true;for(const c of children)if(c.connected)c.send('shutdown');} // Hàm stop: dừng đúng các tiến trình thuộc phiên hiện tại.
function launch(name,args=[]){ // Hàm launch: xử lý launch trong mô-đun hiện tại.
 const c=fork(path.join(__dirname,name),args,{stdio:['inherit','inherit','inherit','ipc'],windowsHide:true});children.add(c); // Khai báo c để lưu kết quả fork.
 c.on('error',e=>{console.error(e.message);process.exitCode=1;stop();}); // Đăng ký xử lý sự kiện error.
 c.on('exit',code=>{children.delete(c);if(!closing){process.exitCode=code||1;stop();}if(closing&&children.size===0&&process.connected)process.disconnect();});return c; // Đăng ký xử lý sự kiện exit.
} // Kết thúc hàm launch.
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{ // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
 try{fs.appendFileSync(path.resolve(__dirname,'../logs/launcher-lifecycle.jsonl'),JSON.stringify({at:new Date().toISOString(),event:'signal',signal:sig,pid:process.pid,children:[...children].map(c=>c.pid)})+'\n');}catch(e){console.error('Lifecycle log:',e.message);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
 stop(); // Dừng đúng các tiến trình thuộc phiên hiện tại.
}); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
process.on('message',m=>{if(m==='shutdown')stop();}); // Đăng ký xử lý sự kiện message.
const red=launch('start.cjs',vscode?['--vscode']:[]); // Khai báo red để lưu kết quả launch.
red.once('message',message=>{if(message==='ready'&&!closing){ // Đăng ký xử lý sự kiện message.
 const worker=launch(vscode?'open-vscode.cjs':'open.cjs',vscode?[]:process.argv.filter(a=>['--manual','--acceptance','--acceptance-stale','--acceptance-stability'].includes(a))); // Khai báo worker để lưu kết quả launch.
 worker.on('message',m=>{if(process.connected)process.send(m);}); // Đăng ký xử lý sự kiện message.
}}); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
console.log(vscode?'CNC Smart Cooling: checked Node-RED + VS Code Serial/helper bridge. Start Wokwi in the firmware window and open ds1 popup. Ctrl+C stops owned children.':'CNC Smart Cooling: starting checked Node-RED, then one unsaved Wokwi session and sensor bridge. Ctrl+C stops these children.'); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
