const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const root=path.resolve(__dirname,'..');
// Tạo khóa độc quyền theo PID, ngăn mở trùng phiên.
function acquire(name){
 const dir=path.join(root,'runtime');fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,name+'.lock');
 for(let attempt=0;attempt<2;attempt++){
  try{const fd=fs.openSync(file,'wx');fs.writeFileSync(fd,JSON.stringify({pid:process.pid,started:new Date().toISOString()}));fs.closeSync(fd);
   let released=false;const release=()=>{if(!released){released=true;try{if(JSON.parse(fs.readFileSync(file)).pid===process.pid)fs.unlinkSync(file);}catch{}}};
   // Chỉ giải phóng khóa nếu khóa vẫn thuộc chính tiến trình này.
   process.once('exit',release);return release;
  }catch(e){
   if(e.code!=='EEXIST')throw e;
   let data;try{data=JSON.parse(fs.readFileSync(file));}catch{throw Error('Cannot verify existing '+name+' lock; inspect '+file);}
   try{process.kill(data.pid,0);}catch(error){if(error.code==='ESRCH'){fs.unlinkSync(file);continue;}throw Error('Cannot verify owner of '+name+' lock; refusing duplicate process');}
   throw Error(name+' already owned by PID '+data.pid+'; stop its terminal first');
  }
 }
 throw Error('Cannot acquire '+name+' lock');
}
// Kiểm cổng còn trống; gặp cổng bận thì từ chối, không tắt tiến trình khác.
function assertPortFree(port){return new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',e=>reject(Error('Port '+port+' unavailable ('+e.code+'); no process was stopped')));s.listen(port,'127.0.0.1',()=>s.close(resolve));});}
// Ngăn mô phỏng cũ cùng phát vào topic Wokwi của đồ án.
async function checkOtherSimulator(){
 try{
  const r=await fetch('http://127.0.0.1:3001/api/state',{signal:AbortSignal.timeout(1500)});
  if(!r.ok)throw Error('Cannot verify the simulator on port 3001');
  const state=await r.json(),cfg=require('../config.json');
  if(state?.mode==='SIMULATION'&&state.topicRoot===cfg.topicRoot)throw Error('Another simulator publishes the Wokwi topic; stop it first');
 }catch(e){if(e.cause?.code==='ECONNREFUSED')return;throw Error('Cannot verify legacy simulator: '+e.message);}
}
module.exports={acquire,assertPortFree,checkOtherSimulator};
