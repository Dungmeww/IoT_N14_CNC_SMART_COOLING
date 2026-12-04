const {test}=require('node:test'),assert=require('node:assert/strict');
const {probePlan,removeProbe}=require('../scripts/acceptance-nodered.cjs');
const cfg={broker:'unit-broker',brokerPort:1883,topicRoot:'unit/cnc'};
const original=[{id:'broker',type:'mqtt-broker',broker:'unit-broker',port:'1883'},{id:'telemetry',type:'mqtt in',topic:'unit/cnc/telemetry',broker:'broker'}];
test('connection probe adds isolated action nodes without changing originals or publishing telemetry',()=>{
 const before=JSON.stringify(original),plan=probePlan(original,cfg);assert.equal(JSON.stringify(original),before);assert.equal(plan.added.length,4);
 for(const n of plan.added.filter(n=>n.type==='inject')){assert.deepEqual(n.props.map(p=>p.v),[n.name]);assert.equal(n.once,false);assert.equal(n.repeat,'');}
 const out=plan.added.find(n=>n.type==='mqtt out');assert.equal(out.broker,'broker');assert.equal(out.topic,'');assert.deepEqual(removeProbe(plan.flows,plan,original),original);
});
test('probe refuses wrong project and restoration refuses concurrent edits',()=>{
 assert.throws(()=>probePlan(original,{...cfg,topicRoot:'other'}),/Expected project/);const plan=probePlan(original,cfg);
 assert.throws(()=>removeProbe([...plan.flows,{id:'external',type:'comment'}],plan,original),/Concurrent flow/);
 const modified=JSON.parse(JSON.stringify(plan.flows));modified.find(n=>n.type==='inject').name='changed';assert.throws(()=>removeProbe(modified,plan,original),/Probe changed/);
});
