const {test}=require('node:test'),assert=require('node:assert/strict');
const {createDashboard,consoleRecorder}=require('../scripts/acceptance-browser.cjs');
test('Dashboard uses an explicit context on the same browser, never the owned Wokwi context',async()=>{
 const calls=[],dash={goto:async url=>calls.push(url)},context={newPage:async()=>dash,close:async()=>calls.push('close')};
 const browser={newContext:async()=>{calls.push('newContext');return context;}};
 const wokwi={context:()=>({browser:()=>browser,newPage:()=>{throw Error('Please use browser.newContext()');}}),bringToFront:async()=>calls.push('Wokwi foreground')};
 const result=await createDashboard(wokwi,'http://127.0.0.1:1882/dashboard/cnc');assert.equal(result.page,dash);assert.equal(result.context,context);assert.deepEqual(calls,['newContext','http://127.0.0.1:1882/dashboard/cnc','Wokwi foreground']);
});
test('failed Dashboard navigation closes only its new context',async()=>{
 let closed=0;const wokwi={context:()=>({browser:()=>({newContext:async()=>({newPage:async()=>({goto:async()=>{throw Error('unavailable');}}),close:async()=>closed++})})})};
 await assert.rejects(createDashboard(wokwi,'http://127.0.0.1:1882/dashboard/cnc'),/unavailable/);assert.equal(closed,1);
});
test('console flood is bounded and later page errors are still counted',()=>{
 const report={},emitted=[];let time=0;const record=consoleRecorder(report,e=>emitted.push(e),()=>++time);
 for(let i=0;i<10000;i++)record('console','APP_CPU repeated');assert.equal(report.console.length,1);assert.equal(report.console[0].count,10000);assert.equal(emitted.length,101);
 for(let i=0;i<300;i++)record('console','unique'+i);record('pageerror','new failure after cap');assert.equal(report.console.length,200);assert.equal(report.pageerror_total,1);assert.ok(report.console_overflow>0);
});
