'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const {createDemoMiddleware} = require('../node-red/demo-observer.cjs');
const {derive} = require('../node-red/demo/model.js');

function view() {
  return {source:'WOKWI',device_id:'n14-cnc-01',boot_id:'boot-a',online:true,broker:true,
    last_valid:new Date(10000).toISOString(),ds18b20_ok:true,ds18b20_temperature:41,pwm_raw:90,
    chart:[{boot:'boot-a',at:8000,seq:10,ds18b20:45.5,pwm:52.2,state:'AUTO'},
      {boot:'boot-a',at:9000,seq:11,ds18b20:41,pwm:100,state:'BOOST'},
      {boot:'boot-a',at:10000,seq:12,ds18b20:41,pwm:35.3,state:'AUTO'}],
    commands:[{id:'cmd-a',boot:'boot-a',seq:10,sentAt:8500,action:'BOOST',status:'ACCEPTED',
      execution:'CONFIRMED',expected:{boot_id:'boot-a',duration:10},
      ack:{device_id:'n14-cnc-01',id:'cmd-a',boot_id:'boot-a',accepted:true,duplicate:false}}]};
}
test('same-Boot ACK, real DS samples and actual AUTO are separate evidence', () => {
  const v=view(), d=derive(v,10500,10500,true);
  assert.equal(d.live,true);assert.equal(d.temperature,41);assert.equal(d.pwm,90);
  assert.equal(d.steps.filter(x=>x.state==='done').length,5);
  assert.deepEqual(d.cooling,{before:45.5,minimum:41});
  v.commands[0].ack.boot_id='old';assert.equal(derive(v,10500,10500,true).steps[1].state,'waiting');
  v.commands[0].status='TIMEOUT';assert.equal(derive(v,10500,10500,true).steps[1].state,'warning');
  v.chart=v.chart.filter(p=>p.state!=='BOOST');
  const missing=derive(v,10500,10500,true);assert.equal(missing.cooling,null);
  assert.equal(missing.steps[2].state,'waiting');assert.equal(missing.steps[4].state,'waiting');
});
test('fresh HTTP cannot turn stale/invalid DS into live data; old Boot history is excluded', () => {
  const v=view();assert.equal(derive(v,16000,16000,true).live,false);
  assert.equal(derive(v,10500,10500,false).pwm,null);
  v.ds18b20_ok=false;assert.equal(derive(v,10500,10500,true).temperature,null);
  v.boot_id='boot-b';const next=derive(v,10500,10500,true);
  assert.equal(next.chart.length,0);assert.equal(next.command,null);
});
test('HTTP observer is GET/HEAD only, reads the actual Dashboard cache and leaves it intact', async () => {
  const store=require(path.join(path.dirname(require.resolve('@flowfuse/node-red-dashboard/package.json')),'nodes/store/data.js'));
  // A separate in-process cache; never a running Node-RED, MQTT or private store.
  store.setConfig({util:{cloneMessage:structuredClone},plugins:{getByType:()=>[]}});
  const payload=view();store.save({acceptsClientConfig:[]},{id:'wokwi_n14_dashboard',type:'ui-template'},{payload});
  const before=JSON.stringify(store.get('wokwi_n14_dashboard'));
  const middleware=createDemoMiddleware();
  const server=http.createServer((req,res)=>middleware(req,res,()=>{res.writeHead(418);res.end('existing route');}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  try {
    const r=await fetch(base+'/cnc-demo/state.json'), body=await r.json();
    assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(body.view,payload);
    for(const method of ['POST','PUT','DELETE']) assert.equal((await fetch(base+'/cnc-demo/state.json',{method})).status,405);
    assert.equal((await fetch(base+'/cnc-demo/private.dpapi')).status,404);
    assert.equal((await fetch(base+'/flows')).status,418);
    for(const asset of ['','/','/app.js','/model.js','/machine.js','/style.css']) assert.equal((await fetch(base+'/cnc-demo'+asset)).status,200);
    assert.equal(JSON.stringify(store.get('wokwi_n14_dashboard')),before);
    store.clear('wokwi_n14_dashboard');assert.equal((await (await fetch(base+'/cnc-demo/state.json')).json()).view,null);
  } finally { server.closeAllConnections();await new Promise(resolve=>server.close(resolve)); }
});
