// Visible, temporary Wokwi browser session for editing the existing FINAL project.
// Never export browser state, and do not create or save a copy of the project.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const {chromium}=require('playwright');
const cfg=require('../config.json'),root=path.resolve(__dirname,'..');
const sessionDir=path.join(root,'.cloud-session');fs.mkdirSync(sessionDir,{recursive:true});
async function freePort(){const s=net.createServer();await new Promise((r,j)=>{s.once('error',j);s.listen(0,'127.0.0.1',r)});const port=s.address().port;await new Promise(r=>s.close(r));return port;}
let browser;
(async()=>{
 const port=await freePort();
 browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:false,
  args:['--remote-debugging-address=127.0.0.1',`--remote-debugging-port=${port}`]
 });
 const context=await browser.newContext({viewport:{width:1500,height:1050}});
 const state={pid:process.pid,endpoint:`http://127.0.0.1:${port}`,projectUrl:cfg.projectUrl,started:new Date().toISOString(),status:'OPEN'};
 fs.writeFileSync(path.join(sessionDir,'session.json'),JSON.stringify(state,null,2));
 const markClosed=()=>{fs.writeFileSync(path.join(sessionDir,'session.json'),JSON.stringify({...state,status:'CLOSED'},null,2));};
 context.on('close',markClosed);browser.on('disconnected',markClosed);
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>browser.close());
 const page=context.pages()[0]||await context.newPage();
 await page.goto(cfg.projectUrl,{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForFunction(()=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith('sketch.ino')),null,{timeout:60000});
 console.log(JSON.stringify({status:'READY',endpoint:state.endpoint,title:await page.title(),url:page.url(),buttons:await page.getByRole('button').allTextContents()},null,2));
})().catch(async e=>{console.error(e.stack);process.exitCode=1;if(browser)await browser.close().catch(()=>{});});
