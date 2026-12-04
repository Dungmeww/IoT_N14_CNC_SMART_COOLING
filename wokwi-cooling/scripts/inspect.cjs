const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const dir=path.resolve(__dirname,'../evidence');fs.mkdirSync(dir,{recursive:true});
(async()=>{let browser;try{
 browser=await chromium.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
 const page=await browser.newPage({viewport:{width:1500,height:1000}});
 const response=await page.goto('https://wokwi.com/projects/477576818528089089',{waitUntil:'domcontentloaded',timeout:45000});
 await page.waitForTimeout(2000);
 fs.writeFileSync(path.join(dir,'current-page.html'),await page.content());
 fs.writeFileSync(path.join(dir,'current-page.txt'),await page.locator('body').innerText());
 const state=await page.evaluate(()=>({next:window.__NEXT_DATA__,keys:Object.keys(window).filter(k=>/wokwi|project|monaco|store/i.test(k))}));
 await page.waitForFunction(()=>window.monaco?.editor?.getModels().length>0,{timeout:15000});
 const reference=path.resolve(__dirname,'../reference');fs.mkdirSync(reference,{recursive:true});
 for(const name of ['sketch.ino','diagram.json','libraries.txt']) {
   await page.getByRole('button',{name,exact:true}).click();await page.waitForTimeout(200);
   const models=await page.evaluate(()=>window.monaco.editor.getModels().map(m=>({uri:m.uri.toString(),value:m.getValue()})));
   const model=models.find(m=>m.uri.endsWith('/'+name)||m.uri.endsWith(name));
   if(!model)throw Error(`Không đọc được ${name}: ${models.map(m=>m.uri)}`);
   fs.writeFileSync(path.join(reference,name),model.value);
 }
 fs.writeFileSync(path.join(reference,'provenance.json'),JSON.stringify({url:page.url(),fetchedAt:new Date().toISOString(),files:['sketch.ino','diagram.json','libraries.txt']},null,2));
 fs.writeFileSync(path.join(dir,'page-state.json'),JSON.stringify(state,null,2));
 await page.screenshot({path:path.join(dir,'before.png'),fullPage:true});
 console.log(JSON.stringify({status:response.status(),title:await page.title(),buttons:await page.getByRole('button').allTextContents(),state,body:(await page.locator('body').innerText()).slice(-16000)},null,2));
}finally{if(browser)await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
