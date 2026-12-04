const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const fileNames=['sketch.ino','diagram.json','libraries.txt'];
const hash=s=>createHash('sha256').update(s).digest('hex');
async function readCloudFiles(page,{includeContent=false}={}){
 const records=[];
 for(const name of fileNames){
  await page.getByRole('button',{name,exact:true}).click();
  await page.waitForFunction(n=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith(n)),name);
  const value=await page.evaluate(n=>window.monaco.editor.getModels().find(m=>m.uri.toString().endsWith(n)).getValue(),name);
  records.push({name,sha256:hash(value),bytes:Buffer.byteLength(value),...(includeContent?{content:value}:{})});
 }
 await page.getByRole('button',{name:'sketch.ino',exact:true}).click();
 return records;
}
async function loadWorkspaceFiles(page,{overrides={}}={}){
 const records=[];
 for(const name of fileNames){
  await page.getByRole('button',{name,exact:true}).click();
  await page.waitForFunction(n=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith(n)),name);
  const value=overrides[name]??fs.readFileSync(path.join(root,'firmware',name),'utf8');
  // Only this unsaved editor session is changed, never the remote saved project.
  await page.evaluate(({name,value})=>window.monaco.editor.getModels().find(m=>m.uri.toString().endsWith(name)).setValue(value),{name,value});
  records.push({name,sha256:hash(value),bytes:Buffer.byteLength(value)});
 }
 await page.waitForTimeout(500);
 for(const record of records){
  const loaded=await page.evaluate(n=>window.monaco.editor.getModels().find(m=>m.uri.toString().endsWith(n)).getValue(),record.name);
  if(hash(loaded)!==record.sha256)throw Error(`Nạp sai ${record.name}; không Start mô phỏng`);
 }
 await page.getByRole('button',{name:'sketch.ino',exact:true}).click();
 return records;
}
const serialPanel=page=>page.locator('[class*="serial-monitor_serialMonitor"]').first();
async function verifySerial(page,{timeout=240000}={}){
 const panel=serialPanel(page);
 await panel.waitFor({state:'visible',timeout});
 await page.waitForFunction(()=>document.querySelector('[class*="serial-monitor_serialMonitor"]')?.textContent.includes('[DATA]'),null,{timeout});
 const rect=await panel.boundingBox();
 if(!rect||rect.height<80)throw Error('Serial Monitor đang thu gọn hoặc không có diện tích hiển thị');
 return {visible:true,rect,text:await panel.innerText()};
}
module.exports={loadWorkspaceFiles,readCloudFiles,serialPanel,verifySerial};
