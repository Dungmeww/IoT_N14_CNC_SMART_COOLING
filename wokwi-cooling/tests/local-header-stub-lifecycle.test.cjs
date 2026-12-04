'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {randomUUID}=require('node:crypto'),cp=require('node:child_process');
const api=require('../scripts/local-cli-environment.cjs');
const sourceApi=require('../scripts/temporary-mqtt-header.cjs'),stageApi=require('../scripts/compile-local-staging.cjs');
const {buildFirmware}=require('../scripts/build-firmware.cjs');
const {planLocalCompile}=require('../scripts/compile-local-dry-run.cjs');
const live=process.platform==='win32'&&process.env.CNC_HEADER_STUB_LIFECYCLE_TEST==='1';
const owned=[],evidence=[],root=path.resolve(__dirname,'..');
const message='Local CLI environment operation failed (details redacted)';
function fresh(){
  const plan=planLocalCompile('header-stub-'+randomUUID().replaceAll('-',''));owned.push(plan);
  buildFirmware({profile:'local',buildId:plan.buildId});stageApi.prepareCompileWorkingDirs(plan.buildId);return plan;
}
function instrument(plan,fault){
  const trace=[],audits=[],children=[];
  const source=async(id,consume)=>{
    if(fault==='provider')throw Error('synthetic private failure marker');
    try{return await sourceApi.withLocalMqttHeader(id,async ctx=>{
      trace.push('source_present');audits.push(ctx.audit);return consume(ctx);
    });}finally{trace.push(!fs.existsSync(plan.paths.sourceHeader)&&!fs.existsSync(plan.paths.stagedHeader)?'both_absent':'cleanup_incomplete');}
  };
  const staged=async(id,consume)=>{
    if(fault==='copy'){trace.push(fs.existsSync(plan.paths.sourceHeader)?'source_present_copy_fault':'bad_source');throw Error('synthetic private failure marker');}
    try{return await stageApi.withStagedHeaderCopy(id,async ctx=>{
      trace.push(fs.existsSync(plan.paths.sourceHeader)&&fs.existsSync(plan.paths.stagedHeader)?'both_present':'bad_presence');
      audits.push(ctx.audit);return consume(ctx);
    });}finally{trace.push(!fs.existsSync(plan.paths.stagedHeader)&&fs.existsSync(plan.paths.sourceHeader)?'copy_removed_source_present':'cleanup_incomplete');}
  };
  const module={exports:{}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'scripts/local-cli-environment.cjs'),'utf8'),{
    // Share JSON's realm with the real plan/YAML parser: strict config equality
    // checks prototypes as well as values. Do not alter production validation.
    module,Buffer,process,JSON,setTimeout,clearTimeout,__dirname:path.join(root,'scripts'),require(id){
      if(id==='./temporary-mqtt-header.cjs')return {withLocalMqttHeader:source};
      if(id==='./compile-local-staging.cjs')return {withStagedHeaderCopy:staged};
      if(id==='./compile-local-dry-run.cjs')return {planLocalCompile};
      // This suite covers header unwinding only; the fresh CLI gate and its
      // ordering are exercised separately in local-cli-preflight.test.cjs.
      if(id==='./local-cli-preflight.cjs')return {preflightLocalCli:async()=>{
        // Exercise append capture after preflight without repeating CLI reads.
        if(!fault)fs.appendFileSync(plan.paths.compileLog,'MOCK_PREFLIGHT_PRIVATE_ONLY\n');
        return {status:'MOCK_FOR_HEADER_SCOPE_TEST_ONLY'};
      }};
      if(id==='node:child_process')return {...cp,spawn(exe,args,opts){
        assert.equal(exe,process.execPath);assert.equal(args[0],path.join(root,'tests/fixtures/compiler-environment-stub.cjs'));
        assert.equal(opts.shell,false);assert.equal(opts.cwd,plan.paths.stagingDir);
        assert.equal(Object.keys(opts.env).some(k=>/^ARDUINO_|PASSWORD|SECRET|NODE_OPTIONS/i.test(k)),false);
        trace.push('fixed_stub_attempt');
        if(fault==='spawn')throw Error('synthetic private failure marker');
        const child=cp.spawn(exe,args,opts);children.push(child.pid);child.once('close',()=>trace.push('stub_closed'));return child;
      }};
      if(['node:fs','node:path','node:stream/promises','node:util','js-yaml'].includes(id))return require(id);
      throw Error('Unexpected dependency');
    }
  });
  return {api:module.exports,trace,audits,children};
}
function checkNoArtifacts(plan){
  for(const p of [plan.paths.sourceHeader,plan.paths.stagedHeader,plan.paths.manifestFile,plan.expectedArtifacts.elf,plan.expectedArtifacts.mergedBin])assert.equal(fs.existsSync(p),false,'Unexpected header/artifact remains');
}
function checkAudit(a){
  assert.ok(a.protected&&a.roundtrip_verified&&a.rules.length===2);
  assert.equal(JSON.stringify(a.rules.map(r=>r.sid).sort()),JSON.stringify([a.owner,'S-1-5-18'].sort()));
  assert.ok(a.rules.every(r=>r.rights==='FullControl'&&r.type==='Allow'&&!r.inherited));
}
test.after(()=>{
  for(const plan of owned){
    checkNoArtifacts(plan);
    const directory=plan.paths.buildDir;
    assert.equal(path.dirname(directory),path.join(plan.paths.privateRoot,'builds'));
    assert.match(path.basename(directory),/^header-stub-[a-f0-9]{32}$/);
    assert.equal(fs.realpathSync.native(directory).toLowerCase(),directory.toLowerCase());
    fs.rmSync(directory,{recursive:true});
  }
  if(evidence.length)console.log('HEADER_STUB_LIFECYCLE_EVIDENCE '+JSON.stringify({cases:evidence,owned_builds_removed:true,private_raw_logs_removed:true,no_real_compiler:true,no_runtime:true}));
});

test('unsupported modes/extra executable overrides and invalid IDs are rejected before setup',async()=>{
  await assert.rejects(api.runLocalHeaderCompileStub('unit','compile'),{code:'INPUT_REJECTED'});
  await assert.rejects(api.runLocalHeaderCompileStub('unit','success',{},'compiler.exe'),{code:'INPUT_REJECTED'});
  await assert.rejects(api.runLocalHeaderCompileStub('../escape','success'));
});

for(const mode of ['success','failure'])test('real DPAPI header lifecycle with fixed stub '+mode,{skip:!live},async()=>{
  const plan=fresh(),h=instrument(plan),parent={...process.env,ARDUINO_CONFIG_FILE:'C:\\outside.yaml',MQTT_PASSWORD:'synthetic-filter-marker'};
  let result,rejection;
  try{result=await h.api.runLocalHeaderCompileStub(plan.buildId,mode,parent);}catch(e){rejection=e;}
  if(mode==='success'){
    assert.ok(!rejection,'Lifecycle success unexpectedly rejected (redacted)');
    assert.equal(result.status,'HEADER_LIFECYCLE_STUB_ONLY_NOT_A_FIRMWARE_BUILD');
    assert.equal(result.stubExitCode,0);assert.equal(result.rawOutputForwarded,false);
    assert.ok(result.cleanup.sourceRemoved&&result.cleanup.stagedRemoved&&result.cleanup.copyRemovedBeforeSource);
    result.configAudit.forEach(checkAudit);
  }else{
    assert.ok(rejection,'Nonzero stub must reject');assert.equal(rejection.code,'HEADER_STUB_FAILED');
    assert.equal(rejection.message,message);assert.equal(rejection.stubExitCode,7);assert.equal(rejection.phase,'stub');
    assert.ok(rejection.cleanup.sourceRemoved&&rejection.cleanup.stagedRemoved&&rejection.cleanup.copyRemovedBeforeSource);
  }
  assert.equal(JSON.stringify(h.trace),JSON.stringify(['source_present','both_present','fixed_stub_attempt','stub_closed','copy_removed_source_present','both_absent']));
  h.audits.forEach(checkAudit);checkNoArtifacts(plan);
  // Fixed stub emits markers and boolean checks only. Never export raw text.
  const raw=fs.readFileSync(plan.paths.compileLog);let checks;
  try{
    const line=raw.toString('utf8').split(/\r?\n/).find(l=>l.startsWith('STUB_CHECKS '));
    assert.ok(line,'Stub checks missing (raw suppressed)');checks=JSON.parse(line.slice(12));
    assert.ok(checks.envOk&&checks.configOk&&checks.headersMatch&&checks.headerBuffersWiped&&!checks.headersAbsent);
    assert.ok(raw.includes(Buffer.from('STUB_STDOUT_PRIVATE_ONLY_v1'))&&raw.includes(Buffer.from('STUB_STDERR_PRIVATE_ONLY_v1')));
    assert.equal(raw.includes(Buffer.from('CNC_MQTT_PASSWORD')),false);
  }finally{raw.fill(0);}
  const safe=JSON.stringify(result||{code:rejection.code,phase:rejection.phase,stubExitCode:rejection.stubExitCode,cleanup:rejection.cleanup});
  assert.equal(/STUB_STDOUT_PRIVATE|STUB_STDERR_PRIVATE|synthetic-filter-marker|synthetic private failure marker/.test(safe),false);
  evidence.push({case:'stub_'+mode,buildId:plan.buildId,stubExitCode:result?.stubExitCode??rejection.stubExitCode,trace:h.trace,checks,headerAudits:h.audits,rawNotExported:true});
});

for(const fault of ['provider','copy','spawn'])test('injected '+fault+' failure redacts details and unwinds owned headers',{skip:!live},async()=>{
  const plan=fresh(),h=instrument(plan,fault);
  await assert.rejects(h.api.runLocalHeaderCompileStub(plan.buildId),e=>{
    assert.equal(e.code,'HEADER_STUB_FAILED');assert.equal(e.message,message);
    assert.equal(e.phase,{provider:'source_header',copy:'staged_header',spawn:'stub'}[fault]);
    assert.ok(e.cleanup.sourceRemoved&&e.cleanup.stagedRemoved);
    assert.equal(JSON.stringify(e).includes('synthetic private failure marker'),false);return true;
  });
  checkNoArtifacts(plan);h.audits.forEach(checkAudit);
  assert.equal(h.children.length,0);assert.equal(fs.statSync(plan.paths.compileLog).size,0);
  if(fault!=='provider')assert.equal(h.trace.at(-1),'both_absent');
  if(fault==='spawn')assert.ok(h.trace.includes('copy_removed_source_present'));
  evidence.push({case:fault+'_fault',buildId:plan.buildId,trace:h.trace,headerAudits:h.audits,headersAbsent:true,noStubChild:true,errorRedacted:true});
});
