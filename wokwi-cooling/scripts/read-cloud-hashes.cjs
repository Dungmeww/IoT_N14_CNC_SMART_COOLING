// Read the saved source from the exact FINAL URL in a fresh browser context.
const {chromium}=require('playwright');
const cfg=require('../config.json');
const {readCloudFiles}=require('./session-files.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
 try{
  const page=await browser.newPage();
  await page.goto(cfg.finalProjectUrl,{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith('sketch.ino')),null,{timeout:60000});
  if(page.url().split('?')[0]!==cfg.finalProjectUrl)throw Error(`Unexpected project URL: ${page.url()}`);
  console.log(JSON.stringify({projectUrl:page.url().split('?')[0],files:await readCloudFiles(page)},null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
