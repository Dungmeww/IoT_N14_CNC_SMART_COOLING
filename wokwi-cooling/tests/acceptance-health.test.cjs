const {test}=require('node:test'),assert=require('node:assert/strict');
const {readbackBudget,hasRecentReadback}=require('../scripts/acceptance-health.cjs');
test('readback budget follows real frame cadence; slow Wokwi is not mistaken for a frozen sensor',()=>{
 const frames=[1,2,3,4].map(seq=>({boot_id:'unit',seq,received_at:seq*2600}));const budget=readbackBudget(frames,'unit');assert.equal(budget,9200);
 assert.equal(hasRecentReadback([{type:'readback',boot:'unit',at:new Date(10000).toISOString()}],'unit',15240,budget),true);
});
test('no echo, wrong boot, future timestamps or a long frozen sensor still fail',()=>{
 const e=[{type:'readback',boot:'unit',at:new Date(10000).toISOString()}];assert.equal(hasRecentReadback([],'unit',11000,6000),false);assert.equal(hasRecentReadback(e,'other',11000,6000),false);assert.equal(hasRecentReadback(e,'unit',9000,6000),false);assert.equal(hasRecentReadback(e,'unit',610000,6000),false);
});
