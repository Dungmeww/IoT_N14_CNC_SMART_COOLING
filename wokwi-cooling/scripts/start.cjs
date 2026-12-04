const fs=require('node:fs'),path=require('node:path');
const {spawn}=require('node:child_process'),{createHash}=require('node:crypto');
const {buildWokwiFlow}=require('./build-flow.cjs'),{buildFirmware}=require('./build-firmware.cjs');
const {acquire,assertPortFree,checkOtherSimulator}=require('./ownership.cjs');
const cfg=require('../config.json'),root=path.resolve(__dirname,'..');
const vscode=process.argv.includes('--vscode');
let child,release,closing=false;
function stop(){closing=true;if(child)child.kill();else {release?.();if(process.connected)process.disconnect();}}
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,stop);
process.on('message',m=>{if(m==='shutdown')stop();});
(async()=>{try{
 const port=Number(process.env.WOKWI_RED_PORT||cfg.nodeRedPort);
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid port');
 release=acquire('node-red');await assertPortFree(port);await checkOtherSimulator();
 if(closing)return stop();
 const pinned=vscode?require('./read-vscode-serial.cjs').verifyBuild():null;
 if(!vscode)buildFirmware();const flow=buildWokwiFlow();
 const runtime=path.join(root,'runtime');fs.mkdirSync(path.join(root,'logs'),{recursive:true});
 const flowFile=path.join(runtime,'flows.json');
 if(vscode&&fs.existsSync(flowFile)){
  if(JSON.stringify(JSON.parse(fs.readFileSync(flowFile)))!==JSON.stringify(flow))throw Error('Existing runtime flow differs from source; refusing to overwrite it in VS Code mode');
 }else fs.writeFileSync(flowFile,JSON.stringify(flow,null,2));
 const names=['scripts/build-firmware.cjs','firmware/thermal-model.h','firmware/sketch.ino','firmware/diagram.json','node-red/engine.js','node-red/extension.js','node-red/dashboard.vue','runtime/flows.json'];
 fs.writeFileSync(path.join(runtime,'build-manifest.json'),JSON.stringify({at:new Date().toISOString(),revision:'ds-loop-v1',runtime_mode:vscode?'VSCODE':'WEB',firmware_build_manifest:pinned?.manifest,files:Object.fromEntries(names.map(n=>[n,createHash('sha256').update(fs.readFileSync(path.join(root,n))).digest('hex')]))},null,2));
 child=spawn(process.execPath,[path.resolve(root,'../node_modules/node-red/red.js'),'--userDir',runtime,'--settings',path.join(root,'node-red/settings.cjs'),'--port',String(port)],{cwd:root,stdio:'inherit',windowsHide:true});
 child.on('error',e=>{console.error(e.message);process.exitCode=1;stop();});
 child.on('exit',code=>{child=null;release?.();process.exitCode=process.exitCode||code||0;if(process.connected)process.disconnect();});
 console.log(`Dashboard: http://127.0.0.1:${port}/dashboard/cnc | revision ds-loop-v1`);
 // Confirm the running instance actually loaded the newly generated flow.
 let attempts=0,checking=false;const timer=setInterval(async()=>{
  if(closing||!child){clearInterval(timer);return;}
  if(checking)return;
  checking=true;
  try{const response=await fetch(`http://127.0.0.1:${port}/flows`,{signal:AbortSignal.timeout(1000)});const body=await response.json();const nodes=Array.isArray(body)?body:body.flows;
   const expected=flow.find(n=>n.type==='function');
   if(nodes?.find(n=>n.id===expected.id)?.func===expected.func){clearInterval(timer);console.log('NODE_RED_READY: runtime flow matches source');if(process.connected)process.send('ready');return;}
  }catch{}
  finally{checking=false;}
  if(++attempts>=120){clearInterval(timer);console.error('Runtime flow verification timed out after 120 seconds; inspect Node-RED startup messages above');process.exitCode=1;stop();}
 },1000);
}catch(e){console.error(e.message);process.exitCode=1;stop();}})();
