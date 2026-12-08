const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../node-red/telegram-control.js'),'utf8');
function harness({serverOffset=0}={}){
 let now=100000,updates=[],cache={},disk={},sent=[],commands=[];
 const view={online:true,connection:'ONLINE',age_ms:0,boot_id:'boot-a',ds18b20_ok:true,ds18b20_temperature:50,pwm:70,state:'AUTO',mode:'AUTO',boost_remaining_ms:0,commands:[]};
 const https={request(options,callback){
  const request={on(){return request;},destroy(){},end(body){
   const method=options.path.split('/').at(-1);
   if(method==='sendMessage')sent.push(JSON.parse(body).text);
   const response={headers:{date:new Date(now+serverOffset).toUTCString()},on(event,handler){if(event==='data')handler(JSON.stringify({ok:true,result:method==='getUpdates'?updates: {}}));if(event==='end')handler();return response;},statusCode:200};
   callback(response);
  }};return request;
 }};
 const io={readFileSync(file){if(!disk[file]){const error=Error();error.code='ENOENT';throw error;}return disk[file];},writeFileSync(f,v){disk[f]=v;},renameSync(from,to){disk[to]=disk[from];delete disk[from];}};
 const fn=vm.compileFunction(code,['msg','context','env','node','telegramHttps','telegramFs','Buffer','Date','CURSOR_FILE']);
 const context={get:k=>cache[k],set:(k,v)=>cache[k]=v};
 const run=()=>fn({payload:view},context,{get:()=> 'test-token'},{status(){},send:c=>commands.push(c)},https,io,Buffer,class extends Date{static now(){return now;}},'cursor.json');
 const message=(id,text,extra={})=>({update_id:id,message:{date:Math.floor((now+serverOffset)/1000),text,chat:{id:9261430046,type:'private'},from:{id:9261430046,is_bot:false},...extra}});
 return {run,view,sent,commands,message,setUpdates:a=>updates=a,advance:ms=>now+=ms,disk};
}
test('fresh Telegram commands work with slow or fast Windows clocks while queued old commands remain blocked',()=>{
 for(const serverOffset of [7000,3600000,-3600000]){
  const h=harness({serverOffset});
  h.setUpdates([h.message(1,'/boost 10')]);h.run();
  assert.equal(h.commands.length,1,'fresh command accepted despite local clock skew');
  h.advance(40000);
  h.setUpdates([h.message(2,'/auto',{date:Math.floor((100000+serverOffset)/1000)})]);h.run();
  assert.equal(h.commands.length,1);assert.match(h.sent.at(-1),/Lệnh đã cũ/);
 }
});
test('authorized fresh command executes once, reports ACK then execution and final measured temperature',()=>{
 const h=harness();h.setUpdates([h.message(1,'/boost 10')]);h.run();
 assert.equal(h.commands.length,1);assert.equal(h.commands[0].payload,'BOOST');assert.equal(JSON.parse(h.disk['cursor.json']).offset,2);
 h.advance(1100);h.run();assert.equal(h.commands.length,1);
 h.view.commands=[{id:'uuid',telegramRequestId:'1',source:'telegram',boot:'boot-a',action:'BOOST',status:'ACCEPTED',execution:'WAITING_TELEMETRY'}];
 h.run();assert.match(h.sent.at(-1),/chờ telemetry/);
 h.view.commands[0].execution='CONFIRMED';h.view.mode='BOOST';h.view.boost_remaining_ms=9000;h.view.pwm=100;h.run();assert.match(h.sent.at(-1),/telemetry ESP32 đã xác nhận/);
 h.view.mode='AUTO';h.view.boost_remaining_ms=0;h.view.ds18b20_temperature=47;h.run();assert.match(h.sent.at(-1),/50 → 47/);
});
test('wrong chat, stale, edited updates and offline commands cannot emit MQTT actions',()=>{
 const h=harness();h.setUpdates([h.message(1,'/auto',{chat:{id:123,type:'private'}}),h.message(2,'/auto',{date:1}),{update_id:3,edited_message:h.message(0,'/auto').message}]);h.run();assert.equal(h.commands.length,0);
 h.advance(1100);h.view.online=false;h.setUpdates([h.message(4,'/auto')]);h.run();assert.equal(h.commands.length,0);assert.match(h.sent.at(-1),/offline/);
});
test('status replies without a command, invalid durations are rejected and rejection never reports success',()=>{
 const h=harness();h.setUpdates([h.message(1,'/status'),h.message(2,'/boost 999'),h.message(3,'/auto')]);h.run();assert.equal(h.commands.length,1);assert.match(h.sent[0],/DS18B20/);
 h.view.commands=[{telegramRequestId:'3',source:'telegram',boot:'boot-a',status:'REJECTED',execution:'WAITING_TELEMETRY'}];h.run();assert.match(h.sent.at(-1),/từ chối/);
});
