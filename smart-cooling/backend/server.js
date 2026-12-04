import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import mqtt from 'mqtt';
import aedes from 'aedes';
import { WebSocketServer } from 'ws';
import { ROOT, config, control } from './config.js';
import { Simulator } from './simulator.js';
import { validateTelemetry } from './protocol.js';

export async function startApp(cfg=config()) {
  let broker, brokerServer;
  if(cfg.embedded) {
    broker=aedes(); brokerServer=net.createServer(broker.handle);
    const u=new URL(cfg.mqttUrl);
    await new Promise((resolve,reject)=>{brokerServer.once('error',reject);brokerServer.listen(Number(u.port||1883),'127.0.0.1',resolve);});
  }
  const model={mode:cfg.mode,mqtt:false,telemetry:null,lastValidAt:0,history:[],commands:[],points:[],invalid:null};
  const boots={REAL:{boot:null,seq:-1,old:new Set()},SIMULATION:{boot:null,seq:-1,old:new Set()}};
  const logDir=cfg.logDir||path.join(ROOT,'logs'); fs.mkdirSync(logDir,{recursive:true});
  const log=fs.createWriteStream(path.join(logDir,'events.jsonl'),{flags:'a'});
  let logError=null;
  log.on('error',e=>{logError=e.message;console.error('History storage:',e.message);});
  function event(type,message,extra={}) {
    const entry={at:Date.now(),source:model.mode,type,message,...extra};
    model.history.unshift(entry);model.history.length=Math.min(150,model.history.length);
    if(!log.destroyed) log.write(JSON.stringify(entry)+'\n');
  }
  const root=()=>model.mode==='REAL'?cfg.realRoot:cfg.simRoot;
  const device=()=>model.mode==='REAL'?cfg.realDevice:'smart-cooling-sim';
  const client=mqtt.connect(cfg.mqttUrl,{username:cfg.username,password:cfg.password,clientId:`cooling-monitor-${randomUUID()}`,reconnectPeriod:1000,connectTimeout:5000,queueQoSZero:false,clean:true});
  const simulator=new Simulator(cfg,event);
  function snapshot() {
    const fresh=model.mqtt && !model.invalid && !!model.telemetry && Date.now()-model.lastValidAt<cfg.staleMs;
    return {...model,telemetry:fresh?model.telemetry:null,online:fresh,now:Date.now(),topicRoot:root(),staleMs:cfg.staleMs,realConfirmed:cfg.realConfirmed,
      message:model.mode==='REAL'&&!cfg.realConfirmed?'Chưa xác nhận ESP32 vật lý. REAL bị khóa để tránh gán dữ liệu Wokwi thành dữ liệu thật.':!fresh?'Không có telemetry hợp lệ mới. Chưa xác nhận cảm biến/thiết bị đang kết nối.':null,
      simulation:simulator.plant.settings,control,logError};
  }
  function broadcast() { const data=JSON.stringify(snapshot());for(const ws of wss.clients) if(ws.readyState===1 && ws.bufferedAmount<1000000) ws.send(data); }
  client.on('connect',()=>{
    model.mqtt=true;model.telemetry=null;model.lastValidAt=0;model.invalid=null;
    client.subscribe([cfg.realRoot,cfg.simRoot].flatMap(r=>[`${r}/telemetry`,`${r}/ack`,`${r}/status`]),{qos:1},err=>{if(err){model.mqtt=false;event('mqtt_error',err.message);}});
    event('mqtt_connected','MQTT đã kết nối; chờ telemetry mới');
  });
  client.on('close',()=>{model.mqtt=false;model.telemetry=null;model.lastValidAt=0;event('mqtt_disconnected','Mất MQTT; điều khiển cục bộ tiếp tục');});
  client.on('error',e=>event('mqtt_error',e.message));
  client.on('message',(topic,bytes,packet)=>{
    if(!topic.startsWith(root()+'/') || packet.retain || bytes.length>8192 || (model.mode==='REAL'&&!cfg.realConfirmed)) return;
    try {
      const d=JSON.parse(bytes.toString());
      if(topic===`${root()}/telemetry`) {
        validateTelemetry(d,device(),model.mode);
        const b=boots[model.mode];
        if(b.old.has(d.boot_id) || (b.boot===d.boot_id && d.seq<=b.seq)) return;
        if(b.boot!==d.boot_id){if(b.boot)b.old.add(b.boot);b.boot=d.boot_id;model.points=[];event('boot','Thiết bị bắt đầu phiên mới');}
        b.seq=d.seq;model.telemetry=d;model.lastValidAt=Date.now();model.invalid=null;
        model.points.push({at:model.lastValidAt,temperature:d.temperature,pwm:d.pwm,pwm_raw:d.pwm_raw,source:model.mode});
        if(model.points.length>360)model.points.shift();
        if(!model.history.length || model.history[0].type!=='telemetry' || Date.now()-model.history[0].at>1000) event('telemetry',`${d.state} · ${d.temperature??'FAULT'} °C · PWM ${d.pwm}%`,{seq:d.seq});
      } else if(topic===`${root()}/ack`) {
        const cmd=model.commands.find(c=>c.id===d.id && c.source===model.mode && c.boot===d.boot_id);
        if(d.device_id!==device() || typeof d.accepted!=='boolean' || typeof d.duplicate!=='boolean' || !cmd || cmd.status!=='WAITING') return;
        cmd.status=Date.now()>cmd.deadline?'TIMEOUT':!d.accepted?'REJECTED':d.duplicate?'DUPLICATE':'ACCEPTED';
        event('ack',`${cmd.action}: ${cmd.status}`,{id:d.id});
      } else if(topic===`${root()}/status` && d.device_id===device() && d.online===false) {
        model.telemetry=null;model.lastValidAt=0;event('device_offline','Thiết bị báo offline');
      }
    } catch(e) {model.telemetry=null;model.invalid=e.message;event('invalid',e.message);}
    broadcast();
  });
  async function jsonBody(req) {
    let data='';for await(const chunk of req){data+=chunk;if(data.length>4096)throw Error('Yêu cầu quá lớn');}
    return JSON.parse(data||'{}');
  }
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    const send=(code,obj)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj));};
    const url=new URL(req.url,'http://localhost');
    try {
      if(req.method==='GET'&&url.pathname==='/api/state')return send(200,snapshot());
      if(req.method==='GET'&&url.pathname==='/') {res.writeHead(302,{Location:`http://127.0.0.1:${cfg.redPort}/dashboard/cnc`});return res.end();}
      if(req.method==='POST'&&url.pathname.startsWith('/api/')) {
        const origin=req.headers.origin;
        if(origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin))return send(403,{error:'Origin không được phép'});
        if(!req.headers['content-type']?.startsWith('application/json'))return send(415,{error:'Cần application/json'});
        const body=await jsonBody(req);
        if(url.pathname==='/api/mode') {
          if(!['REAL','SIMULATION'].includes(body.mode))throw Error('Chế độ không hợp lệ');
          if(body.mode!==model.mode) {
            for(const c of model.commands)if(c.status==='WAITING')c.status='MODE_CHANGED';
            model.mode=body.mode;model.telemetry=null;model.lastValidAt=0;model.points=[];model.invalid=null;
            simulator.setEnabled(body.mode==='SIMULATION');event('mode',`Chuyển sang ${body.mode}; chờ dữ liệu mới`);
          }
          broadcast();return send(200,snapshot());
        }
        if(url.pathname==='/api/simulation') {
          if(model.mode!=='SIMULATION')throw Error('Chỉ thay đổi mô hình trong SIMULATION');
          simulator.plant.configure(body);event('simulation_config','Đổi thông số mô hình',body);broadcast();return send(200,snapshot());
        }
        if(url.pathname==='/api/command') {
          if(!['BOOST','AUTO'].includes(body.action))throw Error('Chỉ chấp nhận BOOST/AUTO');
          const s=snapshot();if(!s.online || (model.mode==='REAL'&&!cfg.realConfirmed))return send(409,{error:'Chưa có thiết bị và telemetry mới để gửi lệnh'});
          const id=randomUUID(),now=Date.now();
          const payload={id,device_id:device(),...(body.action==='BOOST'?{command:'BOOST',duration:control.boostSeconds}:{mode:'AUTO'})};
          const topic=`${root()}/cmd/${body.action==='BOOST'?'boost':'mode'}`;
          const cmd={id,action:body.action,source:model.mode,boot:model.telemetry.boot_id,at:now,deadline:now+8000,status:'WAITING'};
          model.commands.unshift(cmd);model.commands.length=Math.min(40,model.commands.length);
          client.publish(topic,JSON.stringify(payload),{qos:1,retain:false},err=>{if(err){cmd.status='PUBLISH_ERROR';event('publish_error',err.message,{id});}});
          event('command',`${body.action} gửi qua MQTT`,{id,topic,payload});broadcast();return send(202,cmd);
        }
        return send(404,{error:'Không có API này'});
      }
      if(req.method!=='GET')return send(405,{error:'Method không hợp lệ'});
      const dist=path.join(ROOT,'dist');
      const relative=decodeURIComponent(url.pathname).replace(/^\/+/, '');
      let file=path.resolve(dist,relative||'index.html');
      if(!file.startsWith(dist+path.sep))return send(403,{error:'Đường dẫn không hợp lệ'});
      if(!fs.existsSync(file) || !fs.statSync(file).isFile())file=path.join(dist,'index.html');
      if(!fs.existsSync(file))return send(503,{error:'Chạy npm run build hoặc npm run dev trước'});
      const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
      res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
    } catch(e){send(400,{error:e.message});}
  });
  const wss=new WebSocketServer({server,path:'/ws',maxPayload:4096,verifyClient:({origin})=>!origin||/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)});
  wss.on('connection',ws=>ws.send(JSON.stringify(snapshot())));
  const watchdog=setInterval(()=>{
    for(const c of model.commands)if(c.status==='WAITING'&&Date.now()>c.deadline){c.status='TIMEOUT';event('timeout','Không nhận ACK trong 8 giây',{id:c.id});}
    broadcast();
  },500);
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(cfg.port,'127.0.0.1',resolve);});
  return {server,client,simulator,broker,brokerServer,snapshot,port:server.address().port,async close(){
    clearInterval(watchdog);for(const ws of wss.clients)ws.terminate();wss.close();
    await simulator.close();await client.endAsync(true);await new Promise(r=>server.close(r));
    if(brokerServer){await new Promise(r=>broker.close(r));await new Promise(r=>brokerServer.close(r));}
    log.end();
  }};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  startApp().then(app=>{console.log(`Smart Cooling: http://127.0.0.1:${app.port}`);for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>app.close().then(()=>process.exit(0)));}).catch(e=>{console.error(e);process.exit(1);});
}
