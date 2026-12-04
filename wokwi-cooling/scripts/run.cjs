const {fork}=require('node:child_process'),path=require('node:path');
const fs=require('node:fs');
const vscode=process.argv.includes('--vscode');
const children=new Set();let closing=false;
function stop(){if(closing)return;closing=true;for(const c of children)if(c.connected)c.send('shutdown');}
function launch(name,args=[]){
 const c=fork(path.join(__dirname,name),args,{stdio:['inherit','inherit','inherit','ipc'],windowsHide:true});children.add(c);
 c.on('error',e=>{console.error(e.message);process.exitCode=1;stop();});
 c.on('exit',code=>{children.delete(c);if(!closing){process.exitCode=code||1;stop();}if(closing&&children.size===0&&process.connected)process.disconnect();});return c;
}
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{
 try{fs.appendFileSync(path.resolve(__dirname,'../logs/launcher-lifecycle.jsonl'),JSON.stringify({at:new Date().toISOString(),event:'signal',signal:sig,pid:process.pid,children:[...children].map(c=>c.pid)})+'\n');}catch(e){console.error('Lifecycle log:',e.message);}
 stop();
});
process.on('message',m=>{if(m==='shutdown')stop();});
const red=launch('start.cjs',vscode?['--vscode']:[]);
red.once('message',message=>{if(message==='ready'&&!closing){
 const worker=launch(vscode?'open-vscode.cjs':'open.cjs',vscode?[]:process.argv.filter(a=>['--manual','--acceptance','--acceptance-stale','--acceptance-stability'].includes(a)));
 worker.on('message',m=>{if(process.connected)process.send(m);});
}});
console.log(vscode?'CNC Smart Cooling: checked Node-RED + VS Code Serial/helper bridge. Start Wokwi in the firmware window and open ds1 popup. Ctrl+C stops owned children.':'CNC Smart Cooling: starting checked Node-RED, then one unsaved Wokwi session and sensor bridge. Ctrl+C stops these children.');
