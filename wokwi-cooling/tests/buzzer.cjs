// Actual Wokwi Cloud simulator with local, unsaved firmware files.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const cfg=require('../config.json'),root=path.resolve(__dirname,'..');
const {loadWorkspaceFiles,readCloudFiles,serialPanel}=require('../scripts/session-files.cjs');
const {temperatureSlider}=require('../scripts/ds18b20-boost.cjs');
const dir=path.join(root,'evidence','buzzer-'+Date.now());fs.mkdirSync(dir,{recursive:true});
const report={started:new Date().toISOString(),projectUrl:cfg.finalProjectUrl,source:'Wokwi Cloud browser simulation; local source loaded into unsaved editor only',checks:[],directory:dir};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label,timeout=30000){const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return;await delay(100);}throw Error('Timeout: '+label);}
let browser,page,simulationStarted=false;
const panel=()=>serialPanel(page);
const serial=async()=>panel().innerText();
const buzzerLines=async()=> (await serial()).split(/\r?\n/).filter(line=>line.includes('[BUZZER]'));
const hasData=(value,state)=>serial().then(text=>text.split(/\r?\n/).some(line=>line.includes(`sensor=${value.toFixed(2)}C`)&&line.includes(`state=${state}`)));
async function waitForTone(pattern,frequency,label,after=0){
 await until(async()=> (await buzzerLines()).slice(after).some(line=>line.includes(`pattern=${pattern} tone=${frequency}Hz`)),label);
}
async function waitForQuiet(label){
 await until(async()=> ((await buzzerLines()).at(-1)||'').includes('pattern=OFF tone=0Hz'),label);
}
async function setTemperature(value){
 const slider=await temperatureSlider(page),step=await slider.evaluate(e=>Number(e.step)),current=Number(await slider.inputValue());
 const count=Math.round(Math.abs(value-current)/step);assert.ok(count<=2000);
 for(let i=0;i<count;i++)await slider.press(value>current?'ArrowRight':'ArrowLeft');
 await until(async()=> (await serial()).includes(`sensor=${value.toFixed(2)}C`),`DS18B20 ${value}C`);
}
async function start(){
 await page.getByRole('button',{name:'Start the simulation',exact:true}).click();simulationStarted=true;
 await until(async()=>/\[DATA\]/.test(await serial()),'Wokwi serial data',180000);
}
async function stop(){
 if(!simulationStarted)return;
 await page.getByRole('button',{name:'Stop the simulation',exact:true}).click({timeout:5000});
 await page.getByRole('button',{name:'Start the simulation',exact:true}).waitFor({timeout:15000});simulationStarted=false;
}
(async()=>{try{
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:process.env.WOKWI_HEADLESS!=='0'});
 page=await browser.newPage({viewport:{width:1500,height:1100}});
 page.setDefaultTimeout(30000);
 await page.goto(cfg.finalProjectUrl,{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForFunction(()=>window.monaco?.editor?.getModels().some(m=>m.uri.toString().endsWith('sketch.ino')),null,{timeout:60000});
 const cloud=await readCloudFiles(page),known=JSON.parse(fs.readFileSync(path.join(root,'cloud-final.json'),'utf8'));
 assert.equal(page.url().split('?')[0],known.projectUrl);assert.deepEqual(cloud.map(({name,sha256})=>({name,sha256})),known.sourceFiles.map(({name,sha256})=>({name,sha256})),'Refuse local test edits if the saved Cloud files changed');
 report.cloudFilesBefore=cloud;report.checks.push('PASS correct FINAL project URL; saved Cloud hashes match baseline before any unsaved test edits');
 report.loadedFiles=await loadWorkspaceFiles(page);await start();
 await until(async()=> (await serial()).includes('sensor=25.00C sensor_ok=true'),'healthy DS18B20 startup');
 await setTemperature(45);await waitForQuiet('45C silent');
 report.checks.push('PASS 45C: buzzer is off');
 marks=(await buzzerLines()).length;
 await setTemperature(55);await waitForTone('TEMP_WARN',2000,'55C short warning tone',marks);
 report.checks.push('PASS 55C: periodic short warning tone');
 marks=(await buzzerLines()).length;
 await setTemperature(60);await until(()=>hasData(60,'OVERHEAT'),'60C OVERHEAT latch');
 await waitForTone('OVERHEAT',2400,'60C overheat cadence',marks);
 report.checks.push('PASS 60C: OVERHEAT and high-priority cadence');
 marks=(await buzzerLines()).length;
 await setTemperature(59);await until(()=>hasData(59,'OVERHEAT'),'59C latch stays active');
 await waitForTone('OVERHEAT',2400,'59C latched overheat cadence',marks);
 report.checks.push('PASS 59C: OVERHEAT latch and buzzer continue');
 marks=(await buzzerLines()).length;
 await setTemperature(57);await until(()=>hasData(57,'AUTO'),'57C latch release');
 await waitForTone('TEMP_WARN',2000,'57C ordinary warning after latch release',marks);
 await setTemperature(45);
 await waitForQuiet('safe temperature silences buzzer');
 report.checks.push('PASS 57C: OVERHEAT latch releases; normal 50–<60C warning takes over, then 45C silences buzzer');
 await page.screenshot({path:path.join(dir,'temperature-warning.png'),fullPage:true});

 await stop();
 const faultDiagram=JSON.parse(fs.readFileSync(path.join(root,'firmware/diagram.json'),'utf8'));
 const sensorWires=faultDiagram.connections.filter(c=>c.some(p=>typeof p==='string'&&(p.startsWith('ds1:')||p.startsWith('pullup:'))));
 assert.equal(sensorWires.length,5);faultDiagram.connections=faultDiagram.connections.filter(c=>!c.some(p=>typeof p==='string'&&(p.startsWith('ds1:')||p.startsWith('pullup:'))));
 await loadWorkspaceFiles(page,{overrides:{'diagram.json':JSON.stringify(faultDiagram,null,2)+'\n'}});await start();marks=0;
 await until(async()=> (await serial()).includes('state=SENSOR_FAULT'),'SENSOR_FAULT state after disconnected DS18B20');
 await waitForTone('SENSOR_FAULT',650,'SENSOR_FAULT first note',marks);
 await waitForTone('SENSOR_FAULT',1300,'SENSOR_FAULT second note',marks);
 report.sensorFaultSerial=(await serial()).split(/\r?\n/).filter(line=>line.includes('[BUZZER]'));
 report.checks.push('PASS disconnected DS18B20: SENSOR_FAULT has its distinct two-note 650/1300Hz cadence');

 await stop();await loadWorkspaceFiles(page);await start();
 await until(async()=> (await serial()).includes('sensor=25.00C sensor_ok=true'),'healthy reboot after restoring sensor');
 const latest=(await serial()).split('=== CNC SMART COOLING ===').at(-1)||'';
 assert.ok(!latest.includes('pattern=SENSOR_FAULT tone=650Hz'),'healthy startup must not emit a false SENSOR_FAULT beep');
 assert.ok(!/Guru Meditation|panic'ed|Stack canary|watchdog got triggered|assert failed|Brownout/i.test(latest));
 report.checks.push('PASS restored wiring and reboot: DS18B20 healthy, AUTO resumes, no startup fault beep or reset error');
 report.serial=await serial();await page.screenshot({path:path.join(dir,'healthy-restart.png'),fullPage:true});
 report.result='PASS';
}catch(e){report.result='INCOMPLETE';report.error=e.stack;process.exitCode=1;console.error(e.stack);if(page){report.body=(await page.locator('body').innerText().catch(()=>'' )).slice(-12000);await page.screenshot({path:path.join(dir,'failure.png'),fullPage:true}).catch(()=>{});}}
finally{
 try{await stop();}catch(e){report.cleanupError=e.message;report.result='INCOMPLETE';process.exitCode=1;}
 if(browser)await browser.close().catch(()=>{});
 report.ended=new Date().toISOString();fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({...report,serial:report.serial?'captured':'not captured'},null,2));
}})();
