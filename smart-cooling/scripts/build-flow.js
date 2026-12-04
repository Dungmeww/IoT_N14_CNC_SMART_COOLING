import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { ROOT,config } from '../backend/config.js';
const require=createRequire(import.meta.url);
const {build}=require('../../scripts/build.js');
export function buildSimulationFlow(cfg=config()) {
  const u=new URL(cfg.mqttUrl);
  // Reuse the proven week-6 engine, with separate IDs/topics/runtime.
  const flow=build({broker:u.hostname,port:u.port||'1883',logFile:path.join(cfg.logDir||path.join(ROOT,'logs'),'node-red-history.jsonl')});
  const mapping=new Map(flow.map(n=>[n.id,`sim_${n.id}`]));
  for(const n of flow) {
    n.id=mapping.get(n.id);
    for(const field of ['z','broker','ui','theme','page','group'])if(mapping.has(n[field]))n[field]=mapping.get(n[field]);
    if(n.scope)n.scope=n.scope.map(x=>mapping.get(x)||x);
    if(n.wires)n.wires=n.wires.map(port=>port.map(x=>mapping.get(x)||x));
    if(n.type==='tab'){n.label='CNC · SIMULATION MODE';n.info='Laptop simulation; independent of week 3 / week 6. No hardware measurements.';}
    if(n.type==='mqtt-broker') {
      n.name='Smart Cooling MQTT · SIMULATION';n.usetls=u.protocol==='mqtts:';n.protocolVersion='4';
      if(!['mqtt:','mqtts:'].includes(u.protocol))throw Error('Node-RED demo hỗ trợ MQTT TCP/TLS');
      if(n.usetls){n.tls='sim_tls';}
      if(cfg.username)n.credentials={user:cfg.username,password:cfg.password||''};
    }
    if(n.topic)n.topic=n.topic.replace('n14/cnc/476196575269685249',cfg.simRoot);
    if(n.type==='function') {
      n.func=n.func.replace("const ROOT = 'n14/cnc/476196575269685249';",`const ROOT = ${JSON.stringify(cfg.simRoot)};`).replace("const DEVICE = 'n14-cnc-01';","const DEVICE = 'smart-cooling-sim';");
      n.func=n.func.replace('const d = decode(msg.payload);\n        if (d.schema',"const d = decode(msg.payload);\n        if (d.source !== 'SIMULATION') throw Error('Cần nguồn SIMULATION');\n        if (d.schema");
      // Label and history are only added to this generated simulation copy.
      n.func=n.func.replace('const view = {',`s.chart = s.chart || [];
if (online && s.chart.length && s.chart[s.chart.length-1].boot !== s.boot) s.chart=[];
if (online && (!s.chart.length || s.chart[s.chart.length-1].seq !== s.seq || s.chart[s.chart.length-1].boot !== s.boot)) {
  s.chart.push({at:now,temperature:s.sample.temperature,pwm:s.sample.pwm,state:s.sample.state,seq:s.seq,boot:s.boot});
  s.chart = s.chart.slice(-360);
}
const view = { source:'SIMULATION', chart:s.chart, boost_remaining_ms:online?s.sample.boost_remaining_ms:0,`);
    }
    if(n.type==='ui-template')n.format=fs.readFileSync(path.join(ROOT,'node-red/dashboard.vue'),'utf8');
    if(n.id==='sim_n14_manual') {
      n.type='function';delete n.rules;n.outputs=2;n.func=`if (msg.payload && typeof msg.payload === 'object') {
 const p=msg.payload;
 if (p.type !== 'SIM_CONFIG') return null;
 const payload={device_id:'smart-cooling-sim',...(p.reset?{reset:true}:{settings:p.settings})};
 return [null,{topic:${JSON.stringify(cfg.simRoot+'/cmd/simulation')},payload:JSON.stringify(payload),qos:1,retain:false}];
}
msg.kind='manual';return [msg,null];`;
      n.wires=[['sim_n14_engine'],['sim_n14_out']];
    }
  }
  if(flow.some(n=>n.tls==='sim_tls')) flow.push({id:'sim_tls',type:'tls-config',name:'MQTT TLS verify',cert:'',key:'',ca:'',certname:'',keyname:'',caname:'',servername:u.hostname,verifyservercert:true});
  return flow;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  fs.mkdirSync(path.join(ROOT,'exports'),{recursive:true});
  const flow=buildSimulationFlow();
  // Export never writes credentials. Runtime receives them from .env at start.
  for(const n of flow)delete n.credentials;
  fs.writeFileSync(path.join(ROOT,'exports/simulation-flow.json'),JSON.stringify(flow,null,2));
  console.log('Built smart-cooling/exports/simulation-flow.json');
}
