const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {waitForMqtt}=require('../scripts/mqtt-ready.cjs');
test('startup tolerates transient connack failures and resolves on the same client reconnect',async()=>{
 const c=new EventEmitter(),pending=waitForMqtt(c,{timeoutMs:1000});
 c.emit('error',Error('connack timeout'));c.emit('close');c.emit('error',Error('temporary network failure'));c.emit('connect');
 await pending;for(const name of ['error','connect','end'])assert.equal(c.listenerCount(name),0);
});
test('startup deadline reports the real last error and removes temporary listeners',async()=>{
 const c=new EventEmitter(),pending=waitForMqtt(c,{timeoutMs:10});c.emit('error',Error('connack timeout'));
 await assert.rejects(pending,/timeout after 10ms: connack timeout/);
 for(const name of ['error','connect','end'])assert.equal(c.listenerCount(name),0);
});
test('owned client shutdown cancels startup without waiting for the deadline',async()=>{
 const c=new EventEmitter(),pending=waitForMqtt(c,{timeoutMs:1000});c.emit('end');await assert.rejects(pending,/cancelled/);
 assert.equal(c.eventNames().length,0);
});
test('already connected client requires no retry or additional listener',async()=>{
 const c=new EventEmitter();c.connected=true;await waitForMqtt(c);assert.equal(c.eventNames().length,0);
});
