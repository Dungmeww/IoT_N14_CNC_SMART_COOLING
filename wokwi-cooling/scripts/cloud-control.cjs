// Attach only to the dedicated, user-authorized Wokwi account browser.
const fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const {createHash}=require('node:crypto');
const {loadWorkspaceFiles}=require('./session-files.cjs');
const root=path.resolve(__dirname,'..'),session=JSON.parse(fs.readFileSync(path.join(root,'.cloud-session/session.json'),'utf8'));
(async()=>{
 if(['save-final','prepare-copy'].includes(process.argv[2]))throw Error('Cloud FINAL is already provisioned. Refusing to create another project or run the retired Save a Copy flow.');
 if(process.argv[2]==='close-session'&&session.status==='CLOSED'){console.log('Dedicated Wokwi account browser is already closed.');process.exit(0);}
 const browser=await chromium.connectOverCDP(session.endpoint);
 if(process.argv[2]==='close-session'){
  const cdp=await browser.newBrowserCDPSession();await cdp.send('Browser.close').catch(()=>{});
  console.log('Dedicated Wokwi account browser closed.');process.exit(0);
 }
 const pages=browser.contexts().flatMap(c=>c.pages());
 const page=pages.find(p=>/^https:\/\/wokwi\.com\/projects\//.test(p.url()));
 if(!page)throw Error('No Wokwi project page in the dedicated account session');
 if(process.argv[2]==='save-final'){
  if(page.url().split('?')[0]!==session.projectUrl)throw Error('Refuse to save over an unexpected project');
  const accepted=JSON.parse(fs.readFileSync(path.join(root,'evidence/latest-live.json'),'utf8'));
  if(accepted.result!=='PASS')throw Error('Latest live acceptance is not PASS');
  for(const file of accepted.loadedFiles){
   const text=await page.evaluate(name=>window.monaco.editor.getModels().find(m=>m.uri.toString().endsWith(name))?.getValue(),file.name);
   if(typeof text!=='string'||createHash('sha256').update(text).digest('hex')!==file.sha256)throw Error('Editor source mismatch before Cloud save: '+file.name);
  }
  const dialog=page.getByRole('dialog');await dialog.waitFor({state:'visible'});
  const name=dialog.getByRole('textbox');if(await name.count()!==1)throw Error('Expected one project-name field');
  await name.fill('N14 – CNC Smart Cooling – FINAL');
  await dialog.getByRole('button',{name:'Save Copy',exact:true}).click();
  await page.waitForURL(url=>/^https:\/\/wokwi\.com\/projects\/\d+$/.test(url.href)&&url.href!==session.projectUrl,{timeout:60000});
  await page.waitForFunction(()=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith('sketch.ino')),null,{timeout:60000});
  const receipt={title:'N14 – CNC Smart Cooling – FINAL',projectUrl:page.url(),originalProjectUrl:session.projectUrl,savedAt:new Date().toISOString(),sourceFiles:accepted.loadedFiles,verification:'PENDING_INDEPENDENT_CLOUD_REOPEN',backup:'versioned project backup'};
  fs.writeFileSync(path.join(root,'cloud-final.json'),JSON.stringify(receipt,null,2)+'\n');
  fs.writeFileSync(path.join(root,'evidence/cloud-save-receipt.json'),JSON.stringify(receipt,null,2)+'\n');
  await page.close();console.log(JSON.stringify({...receipt,creatorPageClosed:true},null,2));process.exit(0);
 }
 if(process.argv[2]==='prepare-copy'){
  if(page.url().split('?')[0]!==session.projectUrl)throw Error('Only prepare a copy from the original project');
  const accepted=JSON.parse(fs.readFileSync(path.join(root,'evidence/latest-live.json'),'utf8'));
  if(accepted.result!=='PASS')throw Error('Latest firmware acceptance is not PASS');
  for(const file of accepted.loadedFiles){const value=fs.readFileSync(path.join(root,'firmware',file.name));if(createHash('sha256').update(value).digest('hex')!==file.sha256)throw Error('Source changed after live acceptance: '+file.name);}
  const files=await loadWorkspaceFiles(page);
  await page.getByRole('button',{name:'Save',exact:true}).locator('..').getByRole('button').nth(1).click();
  await page.getByRole('menuitem',{name:'Save a copy',exact:true}).click();
  await page.waitForTimeout(1500);
  console.log(JSON.stringify({files,url:page.url().split('?')[0],dialogs:await page.getByRole('dialog').allTextContents(),buttons:await page.getByRole('button').allTextContents()},null,2));process.exit(0);
 }
 if(process.argv[2]==='save-menu'){
  await page.getByRole('button',{name:'Save',exact:true}).locator('..').getByRole('button').nth(1).click();
  console.log(JSON.stringify({menu:await page.getByRole('menuitem').allTextContents(),visibleText:(await page.locator('body').innerText()).slice(0,1500)},null,2));process.exit(0);
 }
 if(process.argv[2]==='save-layout'){
  console.log(JSON.stringify(await page.getByRole('button',{name:'Save',exact:true}).evaluate(b=>[b.parentElement,b.parentElement.parentElement].map(e=>({tag:e.tagName,children:Array.from(e.children).map(x=>({tag:x.tagName,text:x.textContent.slice(0,100),label:x.getAttribute('aria-label')}))}))),null,2));process.exit(0);
 }
 const buttons=await page.locator('button').evaluateAll(nodes=>nodes.map(b=>({text:b.textContent.trim(),title:b.title,label:b.getAttribute('aria-label'),popup:b.getAttribute('aria-haspopup'),testId:b.getAttribute('data-testid')})));
 console.log(JSON.stringify({url:page.url().split('?')[0],title:await page.title(),authenticationRequired:buttons.some(b=>/Sign in/.test(b.text)),buttons},null,2));
 process.exit(0); // Disconnect CDP without closing the user's account browser.
})().catch(e=>{console.error(e.stack);process.exit(1);});
