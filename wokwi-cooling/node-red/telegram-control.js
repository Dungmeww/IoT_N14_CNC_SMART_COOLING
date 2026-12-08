// Only the configured private chat may issue cooling commands.
const token=env.get('TELEGRAM_BOT_TOKEN');
if(!token)return null;
const chat='9261430046';
let s=context.get('telegramControl');
if(!s){
 s={started:Date.now(),offset:0,busy:false,nextPoll:0,view:null,pending:[],closed:false};
 try{const saved=JSON.parse(telegramFs.readFileSync(CURSOR_FILE,'utf8'));if(Number.isSafeInteger(saved.offset)&&saved.offset>=0)s.offset=saved.offset;}catch(error){if(error.code!=='ENOENT'){node.status({fill:'red',shape:'ring',text:'Telegram cursor unavailable'});return null;}}
 context.set('telegramControl',s);
}
function api(method,payload,done){
 const body=JSON.stringify(payload);
 try{
  const req=telegramHttps.request({hostname:'api.telegram.org',path:'/bot'+token+'/'+method,method:'POST',
   headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)},timeout:15000},res=>{
    let text='';res.on('data',bytes=>{text+=bytes;if(text.length>262144)res.destroy();});
    res.on('error',()=>done(null));
    res.on('end',()=>{try{const value=JSON.parse(text);done(res.statusCode===200&&value.ok?value.result:null,Date.parse(res.headers?.date));}catch{done(null);}});
   });
  req.on('timeout',()=>req.destroy());req.on('error',()=>done(null));req.end(body);
 }catch{done(null);}
}
function reply(text){api('sendMessage',{chat_id:chat,text},()=>{});}
function fresh(){const v=s.view;return v&&v.online===true&&v.connection==='ONLINE'&&Date.now()-s.viewAt+v.age_ms<5000;}
function status(){
 if(!fresh())return 'CNC đang offline hoặc dữ liệu đã cũ. Chờ Wokwi và telemetry mới.';
 const v=s.view;
 return `CNC ${v.state}\nDS18B20: ${v.ds18b20_ok?v.ds18b20_temperature.toFixed(2)+'°C':'Lỗi cảm biến'}\nQuạt: ${v.pwm}%\nNguồn nhiệt: ${v.heat_watts} W\nNguồn cảm biến: ${v.sensor_drive}\nCầu nối: ${v.bridge_status}\nBoot ${v.boot_id}`;
}
if(msg.payload&&typeof msg.payload==='object'&&typeof msg.payload.online==='boolean'){
 s.view=msg.payload;s.viewAt=Date.now();
 for(const pending of s.pending){
  if(pending.done)continue;
  const c=(s.view.commands||[]).find(c=>c.source==='telegram'&&c.telegramRequestId===pending.id);
  if(c&&(['REJECTED','TIMEOUT'].includes(c.status)||c.execution==='UNCONFIRMED')){
   reply(`${pending.label}: ${c.status==='REJECTED'?'ESP32 từ chối lệnh':'Hết hạn, chưa xác nhận thực thi'}.`);pending.done=true;
  }else if(c&&c.execution==='CONFIRMED'&&c.boot===s.view.boot_id&&fresh()){
   if(!pending.confirmed){
    pending.confirmed=true;pending.commandId=c.id;pending.boot=c.boot;
    reply(`${pending.label}: telemetry ESP32 đã xác nhận. Quạt ${s.view.pwm}%. Nhiệt độ ${s.view.ds18b20_temperature??'—'}°C.`);
    if(c.action==='AUTO')pending.done=true;
   }
   if(!pending.done&&s.view.mode==='AUTO'&&s.view.boost_remaining_ms===0){
    reply(`${pending.label} kết thúc. DS18B20 ${pending.before??'—'} → ${s.view.ds18b20_temperature??'—'}°C. Trạng thái ${s.view.state}, quạt ${s.view.pwm}%.`);pending.done=true;
   }
  }else if(c&&!pending.acked&&['ACCEPTED','DUPLICATE'].includes(c.status)){
   pending.acked=true;reply(`${pending.label}: ESP32 đã nhận ACK, đang chờ telemetry xác nhận thực thi.`);
  }
  if(!pending.done&&Date.now()-pending.at>pending.timeout){reply(`${pending.label}: hết thời gian theo dõi hoặc phiên ESP32 đã thay đổi. Kiểm tra /status.`);pending.done=true;}
 }
 s.pending=s.pending.filter(p=>!p.done);
}
if(s.busy||Date.now()<s.nextPoll)return null;
s.busy=true;
api('getUpdates',{offset:s.offset,timeout:8,limit:30,allowed_updates:['message']},(updates,serverNow)=>{
 if(s.closed)return;
 s.busy=false;s.nextPoll=Date.now()+1000;
 if(!Array.isArray(updates)||!Number.isFinite(serverNow)){node.status({fill:'red',shape:'ring',text:'Telegram receive/time unavailable'});return;}
 // Message dates and the HTTPS Date header share Telegram's clock.
 // Translate startup once so queued commands from before startup stay blocked.
 if(!Number.isFinite(s.serverStarted))s.serverStarted=serverNow-Math.max(0,Date.now()-s.started);
 node.status({fill:'green',shape:'dot',text:'Telegram commands ready'});
 for(const update of updates){
  if(!Number.isSafeInteger(update.update_id)||update.update_id<s.offset)continue;
  // Persist consumption before emitting a command, so restart cannot replay it.
  try{telegramFs.writeFileSync(CURSOR_FILE+'.new',JSON.stringify({offset:update.update_id+1}));telegramFs.renameSync(CURSOR_FILE+'.new',CURSOR_FILE);s.offset=update.update_id+1;}
  catch{node.status({fill:'red',shape:'ring',text:'Telegram cursor write failed'});break;}
  const m=update.message;
  if(!m||m.chat?.type!=='private'||String(m.chat.id)!==chat||String(m.from?.id)!==chat||m.from?.is_bot||typeof m.text!=='string')continue;
  if(!Number.isFinite(m.date)||m.date*1000<s.serverStarted-1000||serverNow-m.date*1000>30000){reply('Lệnh đã cũ, vui lòng gửi lại khi demo đang chạy.');continue;}
  if(m.date*1000>serverNow+5000){reply('Thời gian bản tin Telegram chưa hợp lệ, vui lòng gửi lại lệnh.');continue;}
  const text=m.text.trim().toLowerCase();
  if(text==='/status'){reply(status());continue;}
  const action=text==='/auto'?'AUTO':/^\/boost(?: 10)?$/.test(text)?'BOOST':text==='/boost 60'?'BOOST60':null;
  if(!action){reply('Lệnh hỗ trợ: /boost 10, /boost 60, /auto, /status');continue;}
  if(!fresh()){reply('Chưa gửi lệnh vì ESP32 offline hoặc telemetry đã cũ.');continue;}
  if(s.pending.some(p=>!p.confirmed)||(action!=='AUTO'&&s.pending.length)){reply('Đang theo dõi lệnh trước. Chờ kết thúc hoặc gửi /auto để về tự động.');continue;}
  const id=String(update.update_id),label=action==='AUTO'?'AUTO':action==='BOOST60'?'BOOST 60 giây':'BOOST 10 giây';
  s.pending.push({id,label,at:Date.now(),timeout:action==='BOOST60'?85000:35000,before:s.view.ds18b20_temperature});
  node.send({kind:'telegram',payload:action,telegramRequestId:id});
  reply(`${label}: đã gửi qua MQTT, đang chờ ESP32.`);
 }
});
return null;
