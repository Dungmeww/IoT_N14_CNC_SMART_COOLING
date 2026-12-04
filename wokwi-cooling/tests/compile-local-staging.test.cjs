'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {spawn,spawnSync}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const {EventEmitter}=require('node:events');
const {PassThrough,Writable}=require('node:stream');
const {buildFirmware}=require('../scripts/build-firmware.cjs');
const {planLocalCompile}=require('../scripts/compile-local-dry-run.cjs');
const {prepareCompileWorkingDirs,withStagedHeaderCopy}=require('../scripts/compile-local-staging.cjs');
const live=process.platform==='win32'&&process.env.CNC_COMPILE_STAGING_TEST==='1';
const owned=new Set(),evidence=[];let shared;
const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe');
const flags=['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'compile-staging-fixture.ps1')];
function fresh(){
  const id='compile-check-'+randomUUID().replaceAll('-',''),plan=planLocalCompile(id);owned.add(plan.paths.buildDir);
  buildFirmware({profile:'local',buildId:id});return plan;
}
function prepared(){if(!shared){const plan=fresh();shared={plan,report:prepareCompileWorkingDirs(plan.buildId)};}return shared;}
async function withFakeSource(plan,consume){
  const child=spawn(exe,[...flags,'-BuildId',plan.buildId,'-Mode','hold'],{windowsHide:true,stdio:['pipe','pipe','pipe']});
  let resolveReady,rejectReady,resolveClosed,pending='',audit,final,stderr=false;
  const ready=new Promise((r,j)=>{resolveReady=r;rejectReady=j;});ready.catch(()=>{});
  const closed=new Promise(r=>{resolveClosed=r;});
  child.stdout.on('data',b=>{pending+=b.toString();let n;while((n=pending.indexOf('\n'))>=0){const line=pending.slice(0,n);pending=pending.slice(n+1);try{const r=JSON.parse(line);if(r.status==='READY'){audit=r.audit;resolveReady();}else final=r;}catch{rejectReady(Error('Bad fixture metadata'));child.stdin.end();}}});
  child.stderr.on('data',b=>{stderr=true;b.fill(0);});
  child.on('error',()=>rejectReady(Error('Fixture spawn failed')));
  child.stdin.on('error',()=>rejectReady(Error('Fixture pipe failed')));
  child.on('close',code=>{if(!audit)rejectReady(Error('Fixture did not become ready'));resolveClosed(code);});
  try{await ready;await consume(audit);}
  finally{child.stdin.end();const code=await closed;assert.ok(code===0&&!stderr&&final?.source_removed&&final.both_absent);}
}
test.after(()=>{
  for(const directory of owned){
    const plan=planLocalCompile(path.basename(directory));
    assert.equal(path.dirname(directory).toLowerCase(),path.dirname(plan.paths.buildDir).toLowerCase());
    assert.match(path.basename(directory),/^compile-check-[0-9a-f]{32}$/);
    if(!fs.existsSync(directory))continue;
    for(const h of [plan.paths.sourceHeader,plan.paths.stagedHeader])assert.equal(fs.existsSync(h),false);
    assert.equal(fs.realpathSync.native(directory).toLowerCase(),directory.toLowerCase());
    fs.rmSync(directory,{recursive:true});
  }
  if(evidence.length)console.log('COMPILE_STAGING_EVIDENCE '+JSON.stringify({cases:evidence,owned_builds_removed:true,no_dpapi:true,no_compiler:true}));
});

test('module has no credential/compiler imports and rejects invalid IDs before subprocesses',async()=>{
  const module={exports:{}},imports=[];let children=0;
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/compile-local-staging.cjs'),'utf8'),{
    module,Buffer,process,__dirname:path.resolve(__dirname,'../scripts'),require(id){imports.push(id);
      if(id==='node:fs')return fs;if(id==='node:path')return path;
      if(id==='node:child_process')return {spawn(){children++;throw Error('not permitted');},spawnSync(){children++;throw Error('not permitted');}};
      if(id==='./compile-local-dry-run.cjs')return {planLocalCompile};throw Error('Unexpected dependency');}
  });
  for(const id of [undefined,null,'../escape',''])assert.throws(()=>module.exports.prepareCompileWorkingDirs(id));
  await assert.rejects(module.exports.withStagedHeaderCopy('../escape',()=>{}));
  assert.equal(children,0);assert.ok(!imports.some(id=>/dpapi|credentials|temporary-mqtt-header/.test(id)));
});

test('fragmented cleanup diagnostic remains CLEANUP_FAILED even before READY',async()=>{
  const module={exports:{}};
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scripts/compile-local-staging.cjs'),'utf8'),{
    module,Buffer,process,__dirname:path.resolve(__dirname,'../scripts'),require(id){
      if(id==='node:fs')return fs;if(id==='node:path')return path;
      if(id==='./compile-local-dry-run.cjs')return {planLocalCompile};
      if(id==='node:child_process')return {spawn(){
        const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();
        child.stdin=new Writable({write(chunk,encoding,next){next();queueMicrotask(()=>{
          child.stderr.write(Buffer.from('CNC_COMPILE_STAGING_ERROR:CLEAN'));
          child.stderr.write(Buffer.from('UP_FAILED'));
          child.stdout.write(Buffer.from('{"status":"CLOSED","created":false,"removed":false}\n'));
          child.emit('close',1);
        });}});return child;
      }};
      throw Error('Unexpected dependency');
    }
  });
  await assert.rejects(module.exports.withStagedHeaderCopy('metadata-only-test',()=>assert.fail('must not consume')),{code:'CLEANUP_FAILED'});
});

test('actual preparation creates six private dirs and three protected byte-identical source copies',{skip:!live},()=>{
  const {plan,report}=prepared();
  assert.equal(report.status,'WORKING_DIRS_PREPARED_NOT_BUILD_READY');assert.equal(report.compilerCalled,false);assert.equal(report.configWritten,false);
  assert.equal(report.directories.length,6);assert.equal(report.sourceFiles.length,3);
  for(const d of report.directories)assert.ok(d.protected&&d.rules.length===2&&d.rules.every(r=>!r.inherited&&r.type==='Allow'&&r.rights==='FullControl'));
  for(let i=0;i<3;i++){
    const copy=plan.sourceCopies[i],audit=report.sourceFiles[i];
    assert.ok(audit.protected&&audit.roundtrip_verified&&audit.rules.length===2);
    assert.deepEqual(audit.rules.map(r=>r.sid).sort(),[audit.owner,'S-1-5-18'].sort());
    assert.ok(fs.readFileSync(copy.from).equals(fs.readFileSync(copy.to)));
  }
  for(const file of [plan.paths.configFile,plan.paths.manifestFile,plan.paths.pinFile])assert.equal(fs.existsSync(file),false);
  evidence.push({case:'prepare',buildId:plan.buildId,directories:report.directories,sourceFiles:report.sourceFiles});
});

test('stale working dir is refused before creating other dirs or overwriting source',{skip:!live},()=>{
  const plan=fresh();fs.mkdirSync(plan.paths.cacheDir);
  assert.throws(()=>prepareCompileWorkingDirs(plan.buildId),{code:'PREPARE_FAILED'});
  assert.equal(fs.existsSync(plan.paths.stagingDir),false);assert.equal(fs.existsSync(plan.paths.outputDir),false);
  assert.deepEqual(fs.readdirSync(plan.paths.cacheDir),[]);evidence.push({case:'stale_dir',refused_before_other_dirs:true});
});

test('missing source is refused before any working dir is created',{skip:!live},()=>{
  const plan=fresh();fs.unlinkSync(path.join(plan.paths.sourceDir,'libraries.txt'));
  assert.throws(()=>prepareCompileWorkingDirs(plan.buildId),{code:'PREPARE_FAILED'});
  assert.equal(fs.existsSync(plan.paths.stagingDir),false);assert.equal(fs.existsSync(plan.paths.cacheDir),false);
  evidence.push({case:'missing_source',refused_before_working_dirs:true});
});

test('synthetic header copy is protected, matches bytes, and is removed before source scope ends',{skip:!live},async()=>{
  const {plan}=prepared(),sequence=[];
  await withFakeSource(plan,async()=>{
    const result=await withStagedHeaderCopy(plan.buildId,context=>{
      sequence.push('both_present');assert.ok(context.audit.protected&&context.audit.roundtrip_verified);
      const a=fs.readFileSync(plan.paths.sourceHeader),b=fs.readFileSync(context.headerPath);
      try{assert.ok(a.equals(b),'Synthetic header comparison failed');}finally{a.fill(0);b.fill(0);}
    });
    assert.ok(result.removed&&!fs.existsSync(plan.paths.stagedHeader)&&fs.existsSync(plan.paths.sourceHeader));
    sequence.push('copy_removed_source_present');
  });
  sequence.push('both_absent');evidence.push({case:'copy_success',sequence,synthetic_only:true});
});

test('consumer failure redacts error and cleans copy then source',{skip:!live},async()=>{
  const {plan}=prepared();let present=false;
  await assert.rejects(withFakeSource(plan,()=>withStagedHeaderCopy(plan.buildId,context=>{
    present=fs.existsSync(context.headerPath);throw Error('test callback marker');
  })),{message:'Local compile staging failed (details redacted)'});
  assert.ok(present&&!fs.existsSync(plan.paths.stagedHeader)&&!fs.existsSync(plan.paths.sourceHeader));
  evidence.push({case:'consumer_error',both_removed:true,error_redacted:true});
});

test('helper fault after copy and bad working DACL leave no header and do not repair ACL',{skip:!live},()=>{
  for(const mode of ['helper-fault','acl-fault']){
    const plan=mode==='helper-fault'?prepared().plan:fresh();if(mode==='acl-fault')prepareCompileWorkingDirs(plan.buildId);
    const result=spawnSync(exe,[...flags,'-BuildId',plan.buildId,'-Mode',mode],{windowsHide:true,timeout:20000,maxBuffer:16384});
    assert.ok(!result.error&&result.status===0&&result.stderr.length===0,'Fault fixture failed (raw diagnostics suppressed)');
    const report=JSON.parse(result.stdout.toString());
    assert.ok(report.both_absent&&report.fault_verified&&report.bad_acl_unchanged);
    evidence.push({case:mode,...report});
  }
});

test('existing staged header is preserved without overwrite or deleting another owner file',{skip:!live},async()=>{
  const {plan}=prepared(),marker=Buffer.from('non-secret collision marker');
  await withFakeSource(plan,async()=>{
    fs.writeFileSync(plan.paths.stagedHeader,marker,{flag:'wx'});
    try{
      await assert.rejects(withStagedHeaderCopy(plan.buildId,()=>assert.fail('must not consume')),{code:'COPY_FAILED'});
      assert.ok(fs.readFileSync(plan.paths.stagedHeader).equals(marker));
    }finally{fs.unlinkSync(plan.paths.stagedHeader);}
  });
  evidence.push({case:'existing_copy',preserved:true,no_overwrite:true});
});
