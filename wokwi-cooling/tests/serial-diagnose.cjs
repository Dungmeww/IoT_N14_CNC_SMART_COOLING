const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),mqtt=require('mqtt');
const cfg=require('../config.json'),root=path.resolve(__dirname,'..');
const dir=path.join(root,'evidence','serial-before-'+Date.now());fs.mkdirSync(dir,{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label,ms=240000){const end=Date.now()+ms;let next=Date.now()+15000;while(Date.now()<end){if(await fn())return;if(Date.now()>next){console.log('Waiting: '+label);next=Date.now()+15000;}await wait(250);}throw Error('Timeout '+label);}
const report={started:new Date().toISOString(),directory:dir,samples:[],errors:[]};
let browser,client,page;
(async()=>{try{
 const topic=cfg.topicRoot+'/serial-diagnostic-'+Date.now();
 client=mqtt.connect('mqtt://'+cfg.broker+':'+cfg.brokerPort,{reconnectPeriod:0,connectTimeout:10000});
 client.on('message',(t,b)=>{try{report.samples.push(JSON.parse(b));}catch{}});
 await new Promise((r,j)=>{client.once('connect',r);client.once('error',j);});await client.subscribeAsync(topic+'/telemetry');
 browser=await chromium.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});page=await browser.newPage({viewport:{width:1500,height:1100}});
 page.on('pageerror',e=>report.errors.push(e.message));
 await page.goto(cfg.projectUrl,{waitUntil:'domcontentloaded',timeout:45000});
 await page.waitForFunction(()=>window.monaco?.editor?.getModels().length);
 report.onlineFiles={};
 for(const name of ['sketch.ino','diagram.json','libraries.txt']){
  await page.getByRole('button',{name,exact:true}).click();await wait(150);
  const content=await page.evaluate(n=>window.monaco.editor.getModels().find(m=>m.uri.toString().endsWith(n)).getValue(),name);
  fs.writeFileSync(path.join(dir,'online-'+name),content);report.onlineFiles[name]={bytes:content.length};
  if(name==='diagram.json')report.onlineDiagram=JSON.parse(content);
 }
 const source=fs.readFileSync(path.join(root,'firmware/sketch.ino'),'utf8').replace(`const char* ROOT = "${cfg.topicRoot}";`,`const char* ROOT = "${topic}";`);
 fs.copyFileSync(path.join(root,'firmware/sketch.ino'),path.join(dir,'workspace-sketch.ino'));
 fs.copyFileSync(path.join(root,'firmware/diagram.json'),path.join(dir,'workspace-diagram.json'));
 await page.getByRole('button',{name:'sketch.ino',exact:true}).click();
 await page.evaluate(s=>window.monaco.editor.getModels().find(m=>m.uri.toString().endsWith('sketch.ino')).setValue(s),source);
 await wait(700);await page.getByRole('button',{name:'Start the simulation',exact:true}).click();
 await until(()=>report.samples.length>=4,'baseline telemetry');
 report.body=await page.locator('body').innerText();
 report.dom=await page.evaluate(()=>{
  const out=[];function scan(node){for(const e of node.querySelectorAll('*')){
   if(/serial|terminal|xterm/i.test(e.tagName+' '+e.className+' '+e.id)){const b=e.getBoundingClientRect();out.push({tag:e.tagName,cls:String(e.className),id:e.id,rect:{x:b.x,y:b.y,w:b.width,h:b.height},text:e.textContent?.slice(-1500)});}
   if(e.shadowRoot)scan(e.shadowRoot);
  }}scan(document);
  const esp=document.querySelector('wokwi-esp32-devkit-v1');return {elements:out,esp:esp?{keys:Object.keys(esp),pins:esp.pinInfo||esp.pins,prototype:Object.getOwnPropertyNames(Object.getPrototypeOf(esp))}:null,buttons:[...document.querySelectorAll('button')].map(e=>({text:e.textContent,label:e.getAttribute('aria-label'),title:e.title}))};
 });
 await page.screenshot({path:path.join(dir,'baseline.png'),fullPage:true});
 report.result='OBSERVED';console.log(JSON.stringify({directory:dir,samples:report.samples.length,onlineSerial:report.onlineDiagram.serialMonitor,dom:report.dom,body:report.body.slice(-3500)},null,2));
}catch(e){report.error=e.stack;console.error(e);process.exitCode=1;}
finally{if(page){const stop=page.getByRole('button',{name:'Stop the simulation',exact:true});if(await stop.count())await stop.click().catch(()=>{});}if(browser)await browser.close();if(client)await client.endAsync(true);fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(root,'evidence/latest-serial-before.json'),JSON.stringify(report,null,2));}})();
