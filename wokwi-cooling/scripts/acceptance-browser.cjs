const assert=require('node:assert/strict');
async function createDashboard(wokwi,url){
 const browser=wokwi.context().browser();assert.ok(browser,'Managed Wokwi browser required');
 // browser.newPage() owns its context and forbids context.newPage(). Keep the
 // same browser/ESP32, but create an explicit context for the Dashboard tab.
 const context=await browser.newContext({viewport:{width:1400,height:1000}});
 try{const page=await context.newPage();await page.goto(url);await wokwi.bringToFront();return {page,context};}
 catch(e){await context.close();throw e;}
}
function consoleRecorder(report,emit=()=>{},now=Date.now){
 const seen=new Map();report.console=[];report.console_total=0;report.pageerror_total=0;report.console_overflow=0;
 return (type,message)=>{
  report.console_total++;if(type==='pageerror')report.pageerror_total++;
  const key=type+':'+message.slice(0,4096);let item=seen.get(key);
  if(item){item.count++;item.last_at=now();if(item.count%100===0)emit({...item});}
  else if(seen.size<200){item={type,message:message.slice(0,4096),count:1,first_at:now(),last_at:now()};seen.set(key,item);report.console.push(item);emit({...item});}
  else report.console_overflow++;
 };
}
module.exports={createDashboard,consoleRecorder};
