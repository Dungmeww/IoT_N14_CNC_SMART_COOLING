const {test}=require('node:test'),assert=require('node:assert/strict');
const {isDead,findSignal}=require('../scripts/verify-stopped.cjs');
test('PID absence must be ESRCH; access denial or missing metadata never counts as a stopped process',()=>{
 assert.equal(isDead(123,()=>{}),false);assert.equal(isDead(123,()=>{throw Object.assign(Error(),{code:'ESRCH'});}),true);
 assert.throws(()=>isDead(123,()=>{throw Object.assign(Error(),{code:'EPERM'});}),/Cannot verify/);assert.throws(()=>isDead(undefined),/owner PID/);
});
test('Ctrl+C proof must match the actual launcher PID, SIGINT and current startup',()=>{
 const opened={at:'2026-11-27T10:00:00Z',owners:{launcher:42}};
 const e={event:'signal',signal:'SIGINT',pid:42,at:'2026-11-27T10:01:00Z'};assert.equal(findSignal([e],opened),e);
 assert.equal(findSignal([{...e,pid:43},{...e,signal:'SIGTERM'},{...e,at:'2026-11-27T09:00:00Z'}],opened),undefined);
});
