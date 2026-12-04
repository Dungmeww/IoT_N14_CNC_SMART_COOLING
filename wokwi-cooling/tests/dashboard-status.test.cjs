const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {parse,compileScript,compileTemplate}=require('@vue/compiler-sfc');
const source=fs.readFileSync(path.join(__dirname,'../node-red/dashboard.vue'),'utf8');
const parsed=parse(source);if(parsed.errors.length)throw Error(String(parsed.errors));
const options=new Function(parsed.descriptor.script.content.replace('export default','return'))();
test('connected MQTT does not label offline or invalid device data as waiting',()=>{
 const label=(connection,broker=true)=>options.computed.statusText.call({v:{connection,broker}});
 assert.equal(label('DEVICE_OFFLINE'),'THIẾT BỊ OFFLINE');assert.equal(label('STALE'),'DỮ LIỆU CŨ');
 assert.equal(label('INVALID_DATA'),'DỮ LIỆU KHÔNG HỢP LỆ');assert.equal(label('BROKER_OFFLINE',false),'MQTT OFFLINE');
 assert.equal(label('WAITING_DATA'),'CHỜ TELEMETRY');
 // The last view may still say ONLINE when the browser stops receiving updates.
 assert.equal(label('ONLINE'),'DỮ LIỆU CŨ');
});
test('unchanged dashboard layout and updated script/template compile',()=>{
 compileScript(parsed.descriptor,{id:'cnc-status'});
 const built=compileTemplate({id:'cnc-status',source:parsed.descriptor.template.content,filename:'dashboard.vue'});
 assert.deepEqual(built.errors,[]);
 for(const id of ['temperature','pwm-raw','boost','boost60','cnc-load','control-source-select'])assert.ok(source.includes('data-testid="'+id+'"'));
});
