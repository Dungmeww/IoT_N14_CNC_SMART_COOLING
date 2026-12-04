// Opens an interactive Wokwi session with the workspace sketch. Does not click Save.
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),mqtt=require('mqtt');
const {loadWorkspaceFiles,readCloudFiles,verifySerial}=require('./session-files.cjs');
const {buildFirmware}=require('./build-firmware.cjs');
const {attachDs18b20Bridge}=require('./ds18b20-boost.cjs');
const {acquire,checkOtherSimulator}=require('./ownership.cjs');
const {preparePreview}=require('./preview-policy.cjs');
const {waitForMqtt}=require('./mqtt-ready.cjs');
const cfg=require('../config.json'),root=path.resolve(__dirname,'..');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const assertOpen=()=>{if(closing)throw Error('Startup cancelled');};
let browser,client,page,bridge,release,closing=false,statusTimer,verifiedBoot;
async function close(){
 if(closing)return;closing=true;
 clearInterval(statusTimer);bridge?.dispose();
 if(page&&!page.isClosed())await page.getByRole('button',{name:'Stop the simulation',exact:true}).click({timeout:3000}).catch(()=>{});
 if(browser)await browser.close().catch(()=>{});
 if(client)await new Promise(r=>client.end(true,r));
 release?.();
 if(process.connected)process.disconnect();
}
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>close());
process.on('message',message=>{if(message==='shutdown')close();});
(async()=>{try{
 release=acquire('wokwi-session');
 buildFirmware();
 await checkOtherSimulator();assertOpen();
 client=mqtt.connect(`mqtt://${cfg.broker}:${cfg.brokerPort}`,{clientId:'cnc-wokwi-open-'+Date.now(),reconnectPeriod:1000,connectTimeout:12000});
 let active=false;client.on('message',(t,b,p)=>{if(t===cfg.topicRoot+'/telemetry'&&!p.retain){try{const d=JSON.parse(b);if(d.device_id===cfg.deviceId&&d.schema===1)active=true;
  if(verifiedBoot&&d.boot_id===verifiedBoot&&d.device_id===cfg.deviceId&&d.source==='WOKWI'&&d.firmware_revision==='ds-loop-v1')fs.writeFileSync(path.join(root,'runtime/last-telemetry.json'),JSON.stringify({received_at:Date.now(),retain:false,payload:d}));
 }catch{}}});
 client.on('error',e=>console.error('MQTT:',e.message));
 console.log('MQTT_PREFLIGHT: waiting up to 60 seconds for HiveMQ; transient errors retry on this same client.');
 await waitForMqtt(client);assertOpen();
 await new Promise((r,j)=>client.subscribe(cfg.topicRoot+'/telemetry',e=>e?j(e):r()));
 await delay(3000);assertOpen();if(active)throw Error('Đang có Wokwi phát telemetry trên topic này. Dừng phiên cũ trước; không tạo nguồn thứ hai.');
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:process.env.WOKWI_HEADLESS==='1'});
 assertOpen();
 browser.on('disconnected',()=>{browser=null;close();});
 // Interactive layout must follow the real Chrome window. A forced 1000px
 // viewport can place Serial Monitor below the user's visible screen.
 page=await browser.newPage({viewport:process.env.WOKWI_HEADLESS==='1'?{width:1500,height:1000}:null});
 await page.goto(cfg.projectUrl,{waitUntil:'domcontentloaded',timeout:45000});assertOpen();
 await page.waitForFunction(()=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith('sketch.ino')));
 const upgraded=fs.readFileSync(path.join(root,'firmware/sketch.ino'),'utf8');
 const cloudFiles=await readCloudFiles(page,{includeContent:true});
 const preflight=preparePreview({root,projectUrl:page.url().split(/[?#]/)[0]})(cloudFiles);
 console.log('CLOUD_PREFLIGHT: '+preflight.approvedBy+'; exact Cloud backup: '+preflight.backup);
 const manual=process.argv.includes('--manual');
 const loaded=await loadWorkspaceFiles(page,{overrides:manual?{'sketch.ino':upgraded.replace('bool sensorDriveModel=true;','bool sensorDriveModel=false;')}: {}});
 const evidence=path.join(root,'evidence');fs.mkdirSync(evidence,{recursive:true});
 // Bridge mirrors only the firmware model into the actual DS18B20 UI control.
 fs.writeFileSync(path.join(evidence,'last-open-files.json'),JSON.stringify({at:new Date().toISOString(),owners:{launcher:process.ppid,wokwi:process.pid,nodeRed:JSON.parse(fs.readFileSync(path.join(root,'runtime/node-red.lock'))).pid},url:page.url(),files:loaded,saved:false,cloudPreflight:preflight,sensorControl:manual?'MANUAL':'MODEL_VIA_DS18B20_UI'},null,2));
 assertOpen();
 await page.getByRole('button',{name:'Start the simulation',exact:true}).click();
 console.log(`Đã mở Wokwi tương tác và Start phiên dùng sketch nâng cấp.\nChưa lưu lên tài khoản Wokwi. Source chuẩn ở wokwi-cooling/firmware/sketch.ino.\nDashboard: http://127.0.0.1:${process.env.WOKWI_RED_PORT||cfg.nodeRedPort}/dashboard/cnc\nGiữ terminal/cửa sổ Wokwi mở. Ctrl+C để dừng phiên này.`);
 console.log('Đã nạp và đối chiếu SHA256 đủ sketch.ino, diagram.json, libraries.txt. Đang chờ Serial Monitor...');
 const serial=await verifySerial(page);assertOpen();
 verifiedBoot=[...serial.text.matchAll(/\[BOOT\] id=([\w-]+)/g)].at(-1)?.[1];
 const logDir=path.join(root,'logs');fs.mkdirSync(logDir,{recursive:true});
 const bridgeEvents=[];
 bridge=await attachDs18b20Bridge(page,client,{...cfg,onEvent:e=>{
  bridgeEvents.push(e);if(bridgeEvents.length>12000)bridgeEvents.shift();
  console.log('[BRIDGE]',JSON.stringify(e));
  try{fs.appendFileSync(path.join(logDir,'bridge.jsonl'),JSON.stringify(e)+'\n');}catch(err){console.error('Bridge log:',err.message);}
 }});
 statusTimer=setInterval(async()=>{
  if(closing)return;
  const state={...bridge.state,at:Date.now()};
  try{fs.writeFileSync(path.join(root,'runtime/bridge-state.json'),JSON.stringify(state));}catch(e){console.error(e.message);}
  if(page&&!page.isClosed())await page.evaluate(s=>{let b=document.getElementById('cnc-bridge-badge');if(!b){b=document.createElement('div');b.id='cnc-bridge-badge';b.style.cssText='position:fixed;bottom:8px;right:8px;z-index:9999;background:#e7f5f3;color:#173849;padding:10px;border:1px solid #168889;font:12px Segoe UI;pointer-events:none';document.body.append(b);}b.textContent='DS18B20 '+s.mode+' | '+s.reason;},state).catch(()=>{});
 },1000);
 fs.writeFileSync(path.join(evidence,'last-open-serial.json'),JSON.stringify({at:new Date().toISOString(),...serial},null,2));
 await page.screenshot({path:path.join(evidence,'last-open-serial.png'),fullPage:true});
 console.log('WOKWI_READY: ds-loop-v1 loaded; bridge attached. Switch MODEL/MANUAL in dashboard. No cloud save.');
 console.log('ĐÃ KIỂM CHỨNG: Serial Monitor hiển thị và [DATA] đang cập nhật.');
 if(process.argv.some(a=>['--acceptance','--acceptance-stale','--acceptance-stability'].includes(a)))await require('./acceptance-live.cjs').runAcceptance({page,client,cfg,bridge,bridgeEvents,root,startupSerial:serial,isClosing:()=>closing});
}catch(e){console.error(e.message);process.exitCode=1;if(closing){if(browser)await browser.close().catch(()=>{});client?.end(true);release?.();}else await close();}})();
