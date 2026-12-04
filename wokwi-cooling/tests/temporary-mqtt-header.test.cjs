'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {spawnSync}=require('node:child_process');
const {randomUUID,timingSafeEqual}=require('node:crypto');
const profileApi=require('../scripts/mqtt-profile.cjs');
const staging=require('../scripts/local-staging.cjs');
const {withMqttCredential}=require('../scripts/mqtt-credentials.cjs');
const {withLocalMqttHeader}=require('../scripts/temporary-mqtt-header.cjs');
const windows=process.platform==='win32',live=windows&&process.env.CNC_HEADER_LIVE_TEST==='1';
const prefix=Buffer.from('#pragma once\n#define CNC_MQTT_USERNAME "cnc_esp32"\n#define CNC_MQTT_PASSWORD "');
const suffix=Buffer.from('"\n'),owned=new Set(),observed=[];
const powershell=path.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe');
const flags=['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File'];
const message='Temporary MQTT header operation failed (details redacted)';
function fresh(){
  const buildId='header-check-'+randomUUID().replaceAll('-','');
  const paths=profileApi.resolveLocalFirmwarePaths(buildId);
  staging.prepareLocalStaging(buildId);owned.add(paths.buildDir);
  return {buildId,...paths,headerPath:path.join(paths.firmwareWorkspace,'mqtt_private.h')};
}
function moduleWith({provider,inspect=staging.inspectLocalStaging,fileSystem=fs,spawn=require('node:child_process').spawn}){
  const module={exports:{}};
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/temporary-mqtt-header.cjs'),'utf8'),{
    module,Buffer,process,__dirname:path.resolve(__dirname,'../scripts'),require(id){
      if(id==='node:fs')return fileSystem;
      if(id==='node:path')return path;
      if(id==='node:child_process')return {spawn};
      if(id==='./mqtt-profile.cjs')return profileApi;
      if(id==='./local-staging.cjs')return {inspectLocalStaging:inspect};
      if(id==='./mqtt-credentials.cjs')return {withMqttCredential:provider};
      throw Error('Unexpected test dependency');
    }
  });return module.exports;
}
test.after(()=>{
  const profile=windows?profileApi.loadMqttProfile('local'):null;
  for(const directory of owned){
    assert.equal(path.dirname(directory).toLowerCase(),profile.paths.buildsDir.toLowerCase());
    assert.match(path.basename(directory),/^header-check-[0-9a-f]{32}$/);
    const workspace=path.join(directory,'firmware');
    assert.equal(fs.realpathSync.native(workspace).toLowerCase(),workspace.toLowerCase());
    // Never recursively delete: any unexpected remaining header fails cleanup.
    assert.deepEqual(fs.readdirSync(workspace),[]);
    fs.rmdirSync(workspace);fs.rmdirSync(directory);
  }
  if(observed.length)console.log('TEMPORARY_HEADER_EVIDENCE '+JSON.stringify({cases:observed,own_build_directories_removed:true}));
});

test('invalid IDs/callback are rejected without credential or filesystem writes',{skip:!windows},async()=>{
  for(const id of [undefined,null,'','../escape','a/b',{password:'test-only-marker'}]){
    await assert.rejects(withLocalMqttHeader(id,()=>{}),{message});
  }
  await assert.rejects(withLocalMqttHeader('valid',null),{message});
});

test('bad staging or pre-existing header is refused before provider/child access',{skip:!windows},async()=>{
  for(const mode of ['acl','exists']){
    let providers=0,children=0;
    const fakeFs=Object.create(fs);fakeFs.lstatSync=()=>({});
    const api=moduleWith({fileSystem:fakeFs,inspect:()=>{if(mode==='acl')throw Error('ACL rejected');},
      provider:()=>{providers++;throw Error('must not call');},spawn:()=>{children++;throw Error('must not call');}});
    await assert.rejects(api.withLocalMqttHeader('test-guard',()=>{}),{message});
    assert.equal(providers,0);assert.equal(children,0);
  }
});

test('helper failure after creating/writing a synthetic header removes it and wipes input',{skip:!live},()=>{
  const selected=fresh();
  const result=spawnSync(powershell,[...flags,path.join(__dirname,'temporary-header-fault.ps1'),'-BuildId',selected.buildId],
    {windowsHide:true,timeout:20000,maxBuffer:16384});
  assert.ok(!result.error&&result.status===0&&result.stderr.length===0,'Helper fault test failed; raw diagnostics suppressed');
  const report=JSON.parse(result.stdout.toString());
  assert.ok(report.created&&report.removed&&report.input_buffer_zero&&report.after_write_error);
  assert.equal(fs.existsSync(selected.headerPath),false);observed.push({case:'helper_after_write_error',...report});
});

test('malformed private payload is rejected without creating a header',{skip:!live},()=>{
  const selected=fresh(),profile=profileApi.loadMqttProfile('local');
  const metadata=Buffer.from(JSON.stringify({schemaVersion:1,buildId:selected.buildId,expectedRoot:profile.paths.privateRoot,payloadLength:1})+'\n');
  const result=spawnSync(powershell,[...flags,path.resolve(__dirname,'../scripts/temporary-mqtt-header.ps1')],
    {windowsHide:true,timeout:20000,maxBuffer:16384,input:Buffer.concat([metadata,Buffer.from([0])])});
  assert.ok(!result.error&&result.status===1&&result.stderr.equals(Buffer.from('CNC_HEADER_ERROR:FORMAT_REJECTED')));
  const report=JSON.parse(result.stdout.toString());
  assert.ok(report.status==='CLOSED'&&!report.created&&!report.removed);
  assert.equal(fs.existsSync(selected.headerPath),false);observed.push({case:'malformed_payload',rejected:true,created:false});
});

test('provider rejection closes the waiting helper with no header left',{skip:!live},async()=>{
  const selected=fresh();
  const api=moduleWith({provider:async()=>{throw Error('provider error marker');}});
  await assert.rejects(api.withLocalMqttHeader(selected.buildId,()=>{assert.fail('must not consume');}),{message});
  assert.equal(fs.existsSync(selected.headerPath),false);observed.push({case:'provider_error',header_absent:true});
});

test('existing DPAPI becomes a private header only during callback; content matches in RAM and is removed',{skip:!live},async()=>{
  const selected=fresh();let consumed=false,audit;
  const report=await withLocalMqttHeader(selected.buildId,async context=>{
    consumed=true;audit=context.audit;assert.equal(context.headerPath,selected.headerPath);
    assert.ok(audit.protected&&audit.roundtrip_verified&&audit.rules.length===2);
    assert.deepEqual(audit.rules.map(r=>r.sid).sort(),[audit.owner,'S-1-5-18'].sort());
    assert.ok(audit.rules.every(r=>r.rights==='FullControl'&&r.type==='Allow'&&!r.inherited));
    const bytes=fs.readFileSync(context.headerPath);
    try{
      await withMqttCredential('local','esp32',credential=>{
        const expected=Buffer.concat([prefix,credential.password,suffix]);
        try{assert.ok(bytes.length===expected.length&&timingSafeEqual(bytes,expected),'Private content comparison failed (redacted)');}
        finally{expected.fill(0);}
      });
    }finally{bytes.fill(0);}
  });
  assert.ok(consumed&&report.removed&&!fs.existsSync(selected.headerPath));
  observed.push({case:'real_dpapi_success',buildId:selected.buildId,audit,compared_in_ram:true,removed:true});
});

test('consumer exception after real header exists is redacted and header is removed',{skip:!live},async()=>{
  const selected=fresh();let present=false;
  await assert.rejects(withLocalMqttHeader(selected.buildId,context=>{
    present=fs.existsSync(context.headerPath);throw Error('callback failure marker');
  }),{message});
  assert.ok(present&&!fs.existsSync(selected.headerPath));
  observed.push({case:'real_dpapi_consumer_error',existed_during_callback:present,removed:true,error_redacted:true});
});
