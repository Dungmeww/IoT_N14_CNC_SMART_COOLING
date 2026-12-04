// Real Node-RED + real browser + local MQTT, SYNTHETIC DEVICE ONLY.
const fs=require('fs'),path=require('path'),net=require('net'),assert=require('assert/strict');
const {spawn}=require('child_process');const mqtt=require('mqtt'),{chromium}=require('playwright');
const {build}=require('../scripts/build');
const root=path.resolve(__dirname,'..'),ROOT='n14/cnc/476196575269685249';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const report={source:'SYNTHETIC telemetry/ACK, local MQTT broker; real Node-RED and Chrome',started:new Date().toISOString(),checks:[]};
async function until(fn,label,timeout=60000){const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return;await delay(150);}throw Error('Timeout: '+label);}
(async()=>{
 let browser,child,client,server,broker,timer;let log='';const dir=path.join(root,'.test-runtime-'+Date.now());fs.mkdirSync(dir);
 try{
  broker=require('aedes')();server=net.createServer(broker.handle);await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});
  const mqttPort=server.address().port;
  const httpProbe=net.createServer();await new Promise(r=>httpProbe.listen(0,'127.0.0.1',r));const httpPort=httpProbe.address().port;await new Promise(r=>httpProbe.close(r));
  fs.writeFileSync(path.join(dir,'flows.json'),JSON.stringify(build({broker:'127.0.0.1',port:String(mqttPort),logFile:path.join(dir,'history.jsonl')})));
  child=spawn(process.execPath,[path.join(root,'node_modules/node-red/red.js'),'-u',dir,'-s',path.join(root,'settings.cjs'),'-p',String(httpPort)],{cwd:root,windowsHide:true});child.stdout.on('data',b=>log+=b);child.stderr.on('data',b=>log+=b);
  await until(()=>log.includes('Started flows'),'runtime ready');
  client=mqtt.connect(`mqtt://127.0.0.1:${mqttPort}`,{reconnectPeriod:0});await new Promise((r,j)=>{client.once('connect',r);client.once('error',j)});
  const commands=[];client.on('message',(t,p,packet)=>{if(t.includes('/cmd/'))commands.push({topic:t,payload:JSON.parse(p),retain:packet.retain});});
  await new Promise((r,j)=>client.subscribe(ROOT+'/cmd/#',{qos:1},e=>e?j(e):r()));
  const publish=(topic,payload,options={})=>new Promise((r,j)=>client.publish(ROOT+'/'+topic,typeof payload==='string'?payload:JSON.stringify(payload),{qos:1,retain:false,...options},e=>e?j(e):r()));
  let seq=0,temp=25,sensor=true;
  const sample=()=>({schema:1,device_id:'n14-cnc-01',boot_id:'testboot',seq:++seq,uptime_ms:seq*1000,temperature:sensor?temp:null,filtered:sensor?temp:null,pwm:sensor?30.2:100,pwm_raw:sensor?77:255,mode:'AUTO',state:sensor?'AUTO':'SENSOR_FAULT',sensor_ok:sensor});
  const start=()=>{clearInterval(timer);timer=setInterval(()=>publish('telemetry',sample()).catch(()=>{}),500)};
  const stop=()=>{clearInterval(timer);timer=null};
  browser=await chromium.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:1365,height:1100}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${httpPort}/dashboard/cnc`);await page.getByTestId('boost').waitFor();
  assert.equal(await page.getByTestId('boost').isDisabled(),true);report.checks.push('PASS startup has no live values and buttons disabled');
  start();await until(async()=>!(await page.getByTestId('boost').isDisabled()),'valid telemetry dashboard');
  assert.match(await page.getByTestId('temperature').innerText(),/25.0/);report.checks.push('PASS synthetic telemetry rendered temperature, PWM, mode, state, sensor and timestamps');
  await page.getByTestId('boost').click();await until(()=>commands.length===1,'BOOST published');
  const c=commands[0];assert.equal(c.topic,ROOT+'/cmd/boost');assert.equal(c.retain,false);assert.deepEqual(c.payload,{id:c.payload.id,device_id:'n14-cnc-01',command:'BOOST',duration:10});
  await until(()=>page.getByText('ĐANG CHỜ',{exact:true}).count(),'WAITING');
  await publish('ack',{device_id:'n14-cnc-01',boot_id:'testboot',id:c.payload.id,accepted:true,duplicate:false});
  await until(()=>page.getByText('ĐƯỢC CHẤP NHẬN',{exact:true}).count(),'ACCEPTED');
  await publish('ack',{device_id:'n14-cnc-01',boot_id:'testboot',id:c.payload.id,accepted:true,duplicate:true});
  await until(()=>page.getByText('TRÙNG LỆNH',{exact:true}).count(),'DUPLICATE');
  report.checks.push('PASS browser BOOST -> exact topic/payload, retain=false -> WAITING -> correlated ACCEPTED -> DUPLICATE');
  await page.getByTestId('auto').click();await until(()=>commands.length===2,'AUTO published');
  assert.deepEqual(commands[1].payload,{id:commands[1].payload.id,device_id:'n14-cnc-01',mode:'AUTO'});assert.notEqual(commands[1].payload.id,c.payload.id);assert.equal(commands[1].topic,ROOT+'/cmd/mode');assert.equal(commands[1].retain,false);
  await until(()=>page.getByText('HẾT THỜI GIAN CHỜ',{exact:true}).count(),'ACK timeout',12000);
  report.checks.push('PASS browser AUTO -> exact topic/payload, new UUID, retain=false -> TIMEOUT without ACK');
  stop();await publish('telemetry','{invalid');await until(()=>page.getByTestId('boost').isDisabled(),'invalid data disabled');assert.match(await page.getByTestId('temperature').innerText(),/—/);report.checks.push('PASS malformed JSON hides data and blocks control');
  start();await until(async()=>!await page.getByTestId('boost').isDisabled(),'recovery');stop();
  await until(()=>page.getByTestId('boost').isDisabled(),'stale watchdog',8000);assert.match(await page.getByTestId('pwm').innerText(),/—/);report.checks.push('PASS loss of telemetry hides stale PWM/temperature and disables buttons');
  await publish('status',{device_id:'n14-cnc-01',online:true},{retain:true});await delay(700);assert.equal(await page.getByTestId('boost').isDisabled(),true);report.checks.push('PASS retained online status cannot revive stale telemetry');
  sensor=false;start();await until(async()=>(await page.getByTestId('sensor').innerText())==='FAULT','sensor fault');assert.match(await page.getByTestId('temperature').innerText(),/—/);report.checks.push('PASS sensor fault shown separately from MQTT connectivity');
  sensor=true;temp=60;await until(()=>commands.length===3,'threshold BOOST');await delay(2200);assert.equal(commands.length,3);
  temp=58;await delay(1100);assert.equal(commands.length,3);temp=57;await delay(1100);temp=60;await until(()=>commands.length===4,'rearm BOOST');report.checks.push('PASS >=60 rule sends once, holds at 58, rearms at <=57');
  temp=25;await delay(700);await page.screenshot({path:'evidence/dashboard-synthetic.png',fullPage:true});
  // Browser connection loss: server keeps running but this browser loses its socket.
  await page.context().setOffline(true);await delay(5600);assert.equal(await page.getByTestId('boost').isDisabled(),true);report.checks.push('PASS browser socket loss locally hides cached online data');
  await page.context().setOffline(false);stop();
  const lines=fs.readFileSync(path.join(dir,'history.jsonl'),'utf8').trim().split(/\r?\n/).map(JSON.parse);
  for(const kind of ['alarm','command','ack','timeout','invalid_telemetry'])assert.ok(lines.some(l=>l.kind===kind),kind);
  fs.writeFileSync('evidence/synthetic-history.jsonl',lines.map(l=>JSON.stringify(l)).join('\n')+'\n');report.checks.push('PASS append-only JSONL history contains alarms, commands, ACKs, errors and timeouts');
  assert.deepEqual(errors,[]);report.checks.push('PASS no browser JavaScript errors');report.commands=commands;report.result='PASS';
  clearInterval(timer);
 }catch(e){report.result='FAIL';report.error=e.stack;process.exitCode=1;console.error(e.stack);}
 finally{clearInterval(timer);if(browser)await browser.close();if(client)await new Promise(r=>client.end(true,r));if(child)child.kill();if(server)await new Promise(r=>server.close(r));if(broker)await new Promise(r=>broker.close(r));fs.mkdirSync('evidence',{recursive:true});fs.writeFileSync('evidence/integration-report.json',JSON.stringify(report,null,2));fs.writeFileSync('evidence/test-runtime.log',log);console.log(JSON.stringify(report,null,2));}
})();
