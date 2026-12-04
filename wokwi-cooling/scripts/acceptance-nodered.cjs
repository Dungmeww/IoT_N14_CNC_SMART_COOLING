const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
function probePlan(flows,cfg){
 const broker=flows.find(n=>n.type==='mqtt-broker'&&n.broker===cfg.broker&&Number(n.port)===cfg.brokerPort);
 assert.ok(broker&&flows.some(n=>n.type==='mqtt in'&&n.topic===cfg.topicRoot+'/telemetry'&&n.broker===broker.id),'Expected project broker/telemetry flow');
 const id=()=>crypto.randomBytes(8).toString('hex'),tab=id(),out=id(),disconnect=id(),connect=id();
 const added=[{id:tab,type:'tab',label:'Temporary CNC acceptance probe',disabled:false,info:'Removed after test; no telemetry publishing'},
  {id:out,type:'mqtt out',z:tab,name:'Connection actions only',topic:'',qos:'',retain:'false',broker:broker.id,x:400,y:100,wires:[]},
  ...[[disconnect,'disconnect'],[connect,'connect']].map(([nodeId,action])=>({id:nodeId,type:'inject',z:tab,name:action,props:[{p:'action',v:action,vt:'str'}],repeat:'',crontab:'',once:false,onceDelay:0.1,topic:'',x:100,y:100,wires:[[out]]}))];
 return {flows:[...flows,...added],added,disconnect,connect};
}
function removeProbe(current,plan,original){
 const ids=new Set(plan.added.map(n=>n.id));
 for(const n of plan.added)assert.deepEqual(current.find(x=>x.id===n.id),n,'Probe changed externally; refusing to overwrite it');
 const restored=current.filter(n=>!ids.has(n.id));assert.deepEqual(restored,original,'Concurrent flow edit; refusing to overwrite another change');return restored;
}
async function nodeRedProbe({cfg,runtimeFile},test){
 const base='http://127.0.0.1:'+cfg.nodeRedPort,bytes=fs.readFileSync(runtimeFile);
 const request=async(url,method='GET',body)=>{
  const response=await fetch(base+url,{method,headers:{'Node-RED-API-Version':'v2','Node-RED-Deployment-Type':'nodes','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('Node-RED '+method+' '+url+': HTTP '+response.status);
  return url==='/flows'?response.json():null;
 };
 const original=await request('/flows');assert.ok(original.rev&&Array.isArray(original.flows),'Versioned Node-RED flow API required');
 const plan=probePlan(original.flows,cfg);await request('/flows','POST',{rev:original.rev,flows:plan.flows});
 const connect=()=>request('/inject/'+plan.connect,'POST',{}),disconnect=()=>request('/inject/'+plan.disconnect,'POST',{});
 try{return await test({connect,disconnect});}
 finally{
  try{await connect();}finally{
   const current=await request('/flows');const restored=removeProbe(current.flows,plan,original.flows);
   await request('/flows','POST',{rev:current.rev,flows:restored});
   const verified=await request('/flows');assert.deepEqual(verified.flows,original.flows,'Failed to restore original runtime flow');
   // Canonical source bytes restored only after runtime identity is verified.
   fs.writeFileSync(runtimeFile,bytes);
  }
 }
}
module.exports={probePlan,removeProbe,nodeRedProbe};
