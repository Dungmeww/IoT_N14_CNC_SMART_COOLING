import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {ROOT,config} from '../backend/config.js';
import {startApp} from '../backend/server.js';
import {buildSimulationFlow} from './build-flow.js';
const cfg=config();
async function check(port){const s=net.createServer();await new Promise((r,j)=>{s.once('error',j);s.listen(port,'127.0.0.1',()=>s.close(r));});}
let app,child,stopping=false;
async function close(code=0){if(stopping)return;stopping=true;if(child)child.kill();if(app)await app.close();process.exitCode=code;}
try {
  if(cfg.mode!=='SIMULATION')throw Error('Laptop demo yêu cầu DATA_MODE=SIMULATION');
  await check(cfg.port);await check(cfg.redPort);
  if(cfg.embedded)await check(Number(new URL(cfg.mqttUrl).port||1883));
  const runtime=path.join(ROOT,'runtime');fs.mkdirSync(runtime,{recursive:true});
  // Only regenerates the simulation runtime; never touches ../runtime or legacy flows.
  const flow=buildSimulationFlow(cfg);
  fs.writeFileSync(path.join(runtime,'flows.json'),JSON.stringify(flow,null,2));
  app=await startApp(cfg);
  child=spawn(process.execPath,[path.resolve(ROOT,'../node_modules/node-red/red.js'),'--userDir',runtime,'--settings',path.join(ROOT,'node-red/settings.cjs'),'--port',String(cfg.redPort)],{cwd:ROOT,stdio:'inherit',windowsHide:true});
  child.on('error',e=>{console.error(e);close(1);});
  child.on('exit',code=>{if(!stopping)close(code||0);});
  for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>close());
  console.log(`SIMULATION MODE · DỮ LIỆU GIẢ LẬP\nDashboard: http://127.0.0.1:${cfg.redPort}/dashboard/cnc\nMQTT: ${new URL(cfg.mqttUrl).hostname} · ${cfg.simRoot}\nCtrl+C để dừng demo.`);
} catch(e){console.error(`Không khởi chạy demo: ${e.message}. Không dừng tiến trình khác.`);await close(1);}
