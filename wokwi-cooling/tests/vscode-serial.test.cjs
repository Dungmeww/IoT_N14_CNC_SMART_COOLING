const test=require('node:test'),assert=require('node:assert/strict');
const {TelnetReceiver,parseData,verifyBuild}=require('../scripts/read-vscode-serial.cjs');
test('receive-only decoder preserves escaped IAC across chunks and removes Telnet negotiation',()=>{
 const d=new TelnetReceiver();
 const parts=[[65,255],[255,66,255,253],[44,67,255,250,44,1,255],[240,68]].map(x=>d.decode(Buffer.from(x)));
 assert.deepEqual([...Buffer.concat(parts)],[65,255,66,67,68]);
});
test('Serial parser keeps DS temperature distinct from model and accepts initial sensor fault',()=>{
 const suffix=' pwm_raw=128 pwm=50.2% state=AUTO boost_ms=0 seq=2 uptime_ms=2599 boot=abc123 heat_w=50.0';
 const valid=parseData('[DATA] sensor=45.00C sensor_ok=true chip_model=44.89C'+suffix);
 assert.equal(valid.sensor,45);assert.equal(valid.chip_model,44.89);assert.equal(valid.seq,2);
 const initial=parseData('[DATA] sensor=nanC sensor_ok=false chip_model=45.00C'+suffix);
 assert.equal(initial.sensor,null);assert.equal(initial.sensor_ok,false);
 assert.equal(parseData('[DATA] incomplete'),null);
});
test('probe config still identifies verified ELF/BIN and source',()=>{
 const b=verifyBuild();assert.equal(Object.keys(b.files).length,4);
 assert.match(b.files.firmware.path,/sketch\.ino\.merged\.bin$/);
});
