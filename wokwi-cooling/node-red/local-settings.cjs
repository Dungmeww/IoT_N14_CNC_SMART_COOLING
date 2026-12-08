'use strict';
const path=require('node:path'),{spawnSync}=require('node:child_process');
// Dùng runtime và cổng của profile Local.
const profile=require('../scripts/mqtt-profile.cjs').loadMqttProfile('local');
const ps=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
// Đọc khóa mã hóa credential Node-RED qua provider private.
const r=spawnSync(ps,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',
  path.resolve(__dirname,'../scripts/node-red-local-key.ps1')],{windowsHide:true,stdio:['pipe','pipe','pipe'],timeout:15000,maxBuffer:4096,
  input:JSON.stringify({schemaVersion:1,operation:'read',expectedRoot:profile.paths.privateRoot})});
try{
  // Dừng nếu provider lỗi hoặc kết quả khóa sai định dạng.
  if(r.error||r.status!==0||r.stderr.length||r.stdout.length!==44)throw Error();
  const secret=r.stdout.toString('ascii');
  // Ghép settings chung với khóa mã hóa và giao diện demo Local.
  module.exports={...require('./settings.cjs'),credentialSecret:secret,userDir:profile.paths.runtimeDir,uiPort:profile.nodeRed.port,
    httpAdminMiddleware:require('./demo-observer.cjs').middleware};
}catch{throw Error('Local Node-RED private settings failed (details redacted)');}
// Xóa buffer trả về sau khi nạp settings.
finally{r.stdout?.fill(0);r.stderr?.fill(0);}
