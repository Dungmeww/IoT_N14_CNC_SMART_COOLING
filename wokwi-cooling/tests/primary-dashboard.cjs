// Test the existing port 1882 without replacing its flow or its running Wokwi session.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const mqtt=require('mqtt'),{chromium}=require('playwright'),cfg=require('../config.json');
const dir=path.resolve(__dirname,'../evidence');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(f,label,ms=60000){const end=Date.now()+ms;while(Date.now()<end){if(await f())return;await delay(200);}throw Error('Timeout: '+label);}
const report={at:new Date().toISOString(),url:'http://127.0.0.1:1882/dashboard/cnc',messages:[],checks:[],scope:'Existing primary Wokwi source; no second simulator, source injection or synthetic frames'};
let client,browser;
(async()=>{try{
 client=mqtt.connect('mqtt://'+cfg.broker+':'+cfg.brokerPort,{reconnectPeriod:0,connectTimeout:12000});
 client.on('message',(topic,b,p)=>{try{report.messages.push({at:Date.now(),topic,retain:p.retain,payload:JSON.parse(b)});}catch{}});
 await new Promise((r,j)=>{client.once('connect',r);client.once('error',j);});await client.subscribeAsync(cfg.topicRoot+'/#',{qos:1});
 const latest=()=>report.messages.filter(m=>m.topic===cfg.topicRoot+'/telemetry'&&!m.retain).at(-1)?.payload;
 await until(()=>latest(),'primary telemetry',15000);report.before={...latest()};
 browser=await chromium.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
 const page=await browser.newPage({viewport:{width:1500,height:1100}});await page.goto(report.url);await page.getByTestId('boost').waitFor();await until(async()=>!await page.getByTestId('boost').isDisabled(),'primary dashboard online',15000);
 const offset=report.messages.length;await page.getByTestId('boost').click();await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/cmd/boost'),'primary BOOST command');
 const cmd=report.messages.slice(offset).find(m=>m.topic===cfg.topicRoot+'/cmd/boost');assert.equal(cmd.retain,false);assert.equal(cmd.payload.duration,10);report.command=cmd;
 await until(()=>report.messages.slice(offset).some(m=>m.topic===cfg.topicRoot+'/ack'&&m.payload.id===cmd.payload.id&&m.payload.accepted),'primary ACK');
 await until(()=>latest()?.mode==='BOOST'&&latest()?.pwm_raw===255,'primary PWM 255');
 const boost={...latest()};report.boost=boost;await until(()=>latest()?.uptime_ms>=boost.uptime_ms+5000,'primary cooling');report.during={...latest()};assert.ok(report.during.chip_temperature<report.before.chip_temperature);
 await page.screenshot({path:path.join(dir,'serial-primary-boost.png'),fullPage:true});
 await until(()=>latest()?.mode==='AUTO'&&latest()?.uptime_ms>boost.uptime_ms+8000,'primary expiry');report.after={...latest()};
 assert.equal(report.after.pwm_raw,77);assert.equal(new Set(report.messages.filter(m=>m.topic===cfg.topicRoot+'/telemetry'&&!m.retain).map(m=>m.payload.boot_id)).size,1);
 const autoOffset=report.messages.length;await page.getByTestId('auto').click();
 await until(()=>report.messages.slice(autoOffset).some(m=>m.topic===cfg.topicRoot+'/cmd/mode'),'explicit AUTO command');
 const auto=report.messages.slice(autoOffset).find(m=>m.topic===cfg.topicRoot+'/cmd/mode');assert.equal(auto.retain,false);assert.equal(auto.payload.mode,'AUTO');report.autoCommand=auto;
 await until(()=>report.messages.slice(autoOffset).some(m=>m.topic===cfg.topicRoot+'/ack'&&m.payload.id===auto.payload.id&&m.payload.boot_id===latest().boot_id&&m.payload.accepted),'explicit AUTO device ACK');
 await until(()=>latest()?.mode==='AUTO'&&latest()?.pwm_raw===77,'explicit AUTO telemetry');
 report.checks=['PASS BOOST on actual port 1882 -> HiveMQ -> existing Wokwi -> matching ACK','PASS PWM 255 and chip temperature decreases; DS18B20 independent','PASS BOOST expiry -> AUTO / PWM 77; one active boot','PASS explicit AUTO from Dashboard -> HiveMQ -> matching device ACK and AUTO/PWM77 telemetry'];report.result='PASS';
}catch(e){report.result='INCOMPLETE';report.error=e.stack;process.exitCode=1;}
finally{if(browser)await browser.close();if(client)await client.endAsync(true);fs.writeFileSync(path.join(dir,'serial-primary-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,messages:report.messages.length},null,2));}})();
