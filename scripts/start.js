const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');
const root = path.resolve(__dirname,'..');
const port = Number(process.env.CNC_PORT || 1880);
const userDir = path.join(root,'runtime');
// Never replace an existing runtime flow or settings file on restart.
const server = net.createServer();
server.once('error', e => { console.error(`Không khởi chạy: cổng ${port} đang bận (${e.code}). Không dừng tiến trình khác. Đặt CNC_PORT nếu cần.`); process.exitCode=1; });
server.listen(port,'127.0.0.1',()=>server.close(()=>{
  fs.mkdirSync(userDir,{recursive:true}); fs.mkdirSync(path.join(root,'logs'),{recursive:true});
  if(!fs.existsSync(path.join(userDir,'flows.json'))) fs.copyFileSync(path.join(root,'exports/cnc-flow.json'),path.join(userDir,'flows.json'));
  const child=spawn(process.execPath,[path.join(root,'node_modules/node-red/red.js'),'--userDir',userDir,'--settings',path.join(root,'settings.cjs'),'--port',String(port)],{cwd:root,stdio:'inherit',windowsHide:true});
  fs.writeFileSync(path.join(userDir,'server.pid'),String(child.pid));
  child.on('exit',code=>{process.exitCode=code || 0;});
  process.on('SIGINT',()=>child.kill('SIGINT'));
  process.on('SIGTERM',()=>child.kill('SIGTERM'));
}));
