// Run in the user's project terminal AFTER Ctrl+C. Read/probe only: never kills
// a process, removes a lock, changes a port or starts another runtime.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const root=path.resolve(__dirname,'..'),cfg=require('../config.json');
function isDead(pid,probe=process.kill){
 if(!Number.isSafeInteger(pid)||pid<=0)throw Error('Missing trustworthy project owner PID');
 try{probe(pid,0);return false;}catch(e){if(e.code==='ESRCH')return true;throw Error('Cannot verify project PID '+pid+': '+e.code);}
}
function freePort(){return new Promise((resolve,reject)=>{const server=net.createServer();server.once('error',reject);server.listen(cfg.nodeRedPort,'127.0.0.1',()=>server.close(resolve));});}
function findSignal(events,opened){return events.find(e=>e.event==='signal'&&e.signal==='SIGINT'&&e.pid===opened.owners.launcher&&Date.parse(e.at)>=Date.parse(opened.at));}
async function verifyStopped(){
 const opened=JSON.parse(fs.readFileSync(path.join(root,'evidence/last-open-files.json')));
 if(opened.url!==cfg.projectUrl||opened.saved!==false||!opened.owners)throw Error('Need last-open evidence from current launcher with project owners');
 const owners=Object.values(opened.owners),deadline=Date.now()+20000;
 while(true){
  if(owners.every(pid=>isDead(pid))&&!['node-red','wokwi-session'].some(n=>fs.existsSync(path.join(root,'runtime',n+'.lock'))))break;
  if(Date.now()>=deadline)throw Error('Project owners/locks still present; no process stopped and no lock removed');
  await new Promise(r=>setTimeout(r,200));
 }
 await freePort();
 const lifecycle=path.join(root,'logs/launcher-lifecycle.jsonl');
 const signal=findSignal(fs.existsSync(lifecycle)?fs.readFileSync(lifecycle,'utf8').split('\n').filter(Boolean).map(s=>JSON.parse(s)):[],opened);
 if(!signal)throw Error('Clean stop found, but no matching launcher SIGINT evidence; not counted as a Ctrl+C cycle');
 const file=path.join(root,'evidence/launcher-stop-checks.jsonl');
 const previous=fs.existsSync(file)?fs.readFileSync(file,'utf8').split('\n').filter(Boolean).map(s=>JSON.parse(s)):[];
 if(previous.some(e=>e.opened_at===opened.at)){console.log('Already verified this stopped session; not counted twice.');return;}
 const result={at:new Date().toISOString(),opened_at:opened.at,owners:opened.owners,signal,result:'PASS',layer:'ACTUAL_SIGINT_PROCESS_AND_PORT_PROBE',port:cfg.nodeRedPort,port_free:true,owners_dead:true,locks_absent:true,projectUrl:opened.url,cloud_preflight:opened.cloudPreflight,saved_to_cloud:false};
 fs.appendFileSync(file,JSON.stringify(result)+'\n');console.log('STOP_CHECK PASS: project owners exited, locks absent, port1882 free. Verified sessions: '+(previous.length+1));
}
if(require.main===module)verifyStopped().catch(e=>{console.error('STOP_CHECK NOT VERIFIED: '+e.message);process.exitCode=1;});
module.exports={isDead,findSignal,verifyStopped};
