// Real existing Wokwi project, unmodified firmware. No synthetic MQTT publishes.
const {chromium}=require('playwright'),mqtt=require('mqtt'),fs=require('fs'),assert=require('assert/strict');
const ROOT='n14/cnc/476196575269685249',report={source:'REAL Wokwi simulation + public HiveMQ + Node-RED + Chrome',started:new Date().toISOString(),checks:[],messages:[]};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label,ms=30000){const end=Date.now()+ms;let next=Date.now()+15000;while(Date.now()<end){if(await fn())return;if(Date.now()>next){console.log('Still waiting: '+label);next=Date.now()+15000;}await delay(250)}throw Error('Timeout: '+label);}
(async()=>{let browser,client,wokwi,dash;try{
 client=mqtt.connect('mqtt://broker.hivemq.com:1883',{clientId:'n14-evidence-'+require('crypto').randomBytes(6).toString('hex'),reconnectPeriod:0,connectTimeout:12000});
 await new Promise((r,j)=>{client.once('connect',r);client.once('error',j)});
 await new Promise((r,j)=>client.subscribe([ROOT+'/telemetry',ROOT+'/ack',ROOT+'/status',ROOT+'/cmd/#'],{qos:1},e=>e?j(e):r()));
 client.on('message',(topic,p,packet)=>{try{report.messages.push({time:new Date().toISOString(),topic,retain:packet.retain,payload:JSON.parse(p)})}catch{}});
 browser=await chromium.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
 wokwi=await browser.newPage({viewport:{width:1500,height:1100}});
 await wokwi.goto('https://wokwi.com/projects/477576818528089089',{waitUntil:'domcontentloaded',timeout:45000});
 await wokwi.getByRole('button',{name:'Start the simulation',exact:true}).click();console.log('Started original Wokwi project; waiting for live telemetry (up to 300 seconds)');
 await until(()=>report.messages.some(m=>m.topic===ROOT+'/telemetry'&&!m.retain),'real telemetry',300000);
 report.checks.push('PASS real Wokwi emitted live telemetry via public HiveMQ');
 dash=await browser.newPage({viewport:{width:1400,height:1100}});await dash.goto('http://127.0.0.1:1880/dashboard/cnc');await dash.getByTestId('boost').waitFor();
 await until(async()=>!await dash.getByTestId('boost').isDisabled(),'real dashboard online');
 report.checks.push('PASS real telemetry -> dashboard online');
 const baseline=report.messages.filter(m=>m.topic===ROOT+'/telemetry').at(-1).payload;report.baseline=baseline;
 const offset=report.messages.length;await dash.getByTestId('boost').click();
 await until(()=>report.messages.slice(offset).some(m=>m.topic===ROOT+'/cmd/boost'),'BOOST command observed');
 const cmd=report.messages.slice(offset).find(m=>m.topic===ROOT+'/cmd/boost');report.boost=cmd;
 assert.deepEqual(cmd.payload,{id:cmd.payload.id,device_id:'n14-cnc-01',command:'BOOST',duration:10});assert.equal(cmd.retain,false);
 await until(()=>report.messages.slice(offset).some(m=>m.topic===ROOT+'/ack'&&m.payload.id===cmd.payload.id&&m.payload.accepted&&!m.payload.duplicate),'correlated real ACK');
 await until(()=>report.messages.slice(offset).some(m=>m.topic===ROOT+'/telemetry'&&m.payload.mode==='BOOST'&&m.payload.pwm_raw===255),'real BOOST PWM');
 report.checks.push('PASS dashboard BOOST -> correct non-retained command -> real matching accepted ACK -> telemetry BOOST / PWM 255');
 await until(()=>dash.getByText('ĐƯỢC CHẤP NHẬN',{exact:true}).count(),'ACK displayed');
 await dash.screenshot({path:'evidence/dashboard-wokwi-boost.png',fullPage:true});
 // Allow firmware to finish its ten-second BOOST before testing AUTO explicitly.
 await delay(11000);await until(()=>report.messages.filter(m=>m.topic===ROOT+'/telemetry').at(-1)?.payload.mode==='AUTO','BOOST expires');
 assert.ok(report.messages.filter(m=>m.topic===ROOT+'/telemetry').at(-1).payload.pwm_raw<255);report.checks.push('PASS firmware BOOST expires and PWM returns below 255 at normal temperature');
 const autoOffset=report.messages.length;await dash.getByTestId('auto').click();
 await until(()=>report.messages.slice(autoOffset).some(m=>m.topic===ROOT+'/cmd/mode'),'AUTO command observed');
 const auto=report.messages.slice(autoOffset).find(m=>m.topic===ROOT+'/cmd/mode');assert.deepEqual(auto.payload,{id:auto.payload.id,device_id:'n14-cnc-01',mode:'AUTO'});assert.notEqual(auto.payload.id,cmd.payload.id);assert.equal(auto.retain,false);
 await until(()=>report.messages.slice(autoOffset).some(m=>m.topic===ROOT+'/ack'&&m.payload.id===auto.payload.id&&m.payload.accepted),'AUTO ACK');report.checks.push('PASS dashboard AUTO -> new ID, correct topic/payload -> real accepted ACK');
 await wokwi.screenshot({path:'evidence/wokwi-running.png',fullPage:true});report.result='PASS';
 }catch(e){report.result='INCOMPLETE';report.error=e.stack;process.exitCode=1;console.error(e.stack);if(wokwi){report.wokwiText=(await wokwi.locator('body').innerText().catch(()=>'' )).slice(-14000);await wokwi.screenshot({path:'evidence/wokwi-blocked.png',fullPage:true}).catch(()=>{});}}
 finally{if(wokwi){const stop=wokwi.getByRole('button',{name:'Stop the simulation',exact:true});if(await stop.count())await stop.click().catch(()=>{});}if(dash){await delay(6500);report.offlineAfterStop=await dash.getByTestId('boost').isDisabled().catch(()=>null);if(report.offlineAfterStop)report.checks.push('PASS stopping real simulation disables controls');await dash.screenshot({path:'evidence/dashboard-wokwi-offline.png',fullPage:true}).catch(()=>{});}if(browser)await browser.close();if(client)await new Promise(r=>client.end(true,r));report.ended=new Date().toISOString();fs.writeFileSync('evidence/wokwi-live-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({...report,messages:'see evidence/wokwi-live-report.json'},null,2));}
})();
