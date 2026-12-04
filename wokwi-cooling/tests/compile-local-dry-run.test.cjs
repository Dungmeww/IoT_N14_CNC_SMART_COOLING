'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path').win32,vm=require('node:vm');
const {spawnSync}=require('node:child_process');
const {planLocalCompile,parseDryRunArgs}=require('../scripts/compile-local-dry-run.cjs');
const profileApi=require('../scripts/mqtt-profile.cjs');
const prepared=require('../evidence/toolchain/prepared.json');
const root=path.resolve(__dirname,'..');
const id='dryrun-20261201-no-compile';
function isolated(metadata=prepared){
  const imports=[],module={exports:{}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'scripts/compile-local-dry-run.cjs'),'utf8'),{
    module,__dirname:path.join(root,'scripts'),require(name){
      imports.push(name);
      if(name==='node:path')return {win32:path};
      if(name==='./mqtt-profile.cjs')return profileApi;
      if(name==='../evidence/toolchain/prepared.json')return structuredClone(metadata);
      throw Error('Unexpected IO/execution dependency');
    }
  });return {api:module.exports,imports};
}

test('Local staging/output/manifest/pin and sensitive copy stay outside HiveMQ source',()=>{
  const plan=planLocalCompile(id),local=profileApi.loadMqttProfile('local'),hive=profileApi.loadMqttProfile();
  const selected=profileApi.resolveLocalFirmwarePaths(id);
  assert.equal(plan.status,'PLAN_ONLY_NOT_BUILD_READY');assert.equal(plan.executed,false);
  assert.equal(plan.paths.sourceDir,selected.firmwareWorkspace);
  assert.equal(plan.paths.stagingDir,path.join(selected.buildDir,'sketch'));
  assert.equal(plan.paths.outputDir,path.join(selected.buildDir,'build'));
  assert.equal(plan.paths.manifestFile,selected.manifestFile);assert.equal(plan.paths.pinFile,local.paths.pinFile);
  assert.notEqual(plan.paths.pinFile,hive.paths.pinFile);
  for(const [name,value] of Object.entries(plan.paths)){
    if(name==='privateRoot')continue;
    assert.ok(value.toLowerCase().startsWith(local.paths.privateRoot.toLowerCase()+'\\'));
  }
  assert.equal(path.basename(plan.sourceCopies[0].to),path.basename(plan.paths.stagingDir)+'.ino');
  assert.equal(plan.temporaryHeaderCopy.from,path.join(selected.firmwareWorkspace,'mqtt_private.h'));
  assert.equal(plan.temporaryHeaderCopy.to,path.join(plan.paths.stagingDir,'mqtt_private.h'));
  assert.deepEqual(plan.cleanup.alwaysRemoveHeaders,[plan.temporaryHeaderCopy.to,plan.temporaryHeaderCopy.from]);
  assert.equal(plan.pinPolicy.writeInDryRun,false);assert.equal(plan.executionGate.implemented,false);
});

test('preview uses pinned CLI, private cache/temp/config/logs, without shell or secret arguments',()=>{
  const plan=planLocalCompile(id),args=plan.commandPreview.argv;
  assert.equal(plan.toolchain.declaredVersion,'1.3.1');assert.equal(plan.toolchain.liveVerificationPerformed,false);
  assert.equal(args[args.indexOf('--config-file')+1],plan.paths.configFile);
  assert.notEqual(plan.paths.configFile,prepared.config);
  assert.equal(args[args.indexOf('--build-path')+1],plan.paths.outputDir);
  assert.equal(args.at(-1),plan.paths.stagingDir);
  assert.equal(plan.commandPreview.shell,false);
  assert.deepEqual(plan.commandPreview.environmentPolicy.dropPrefixes,['ARDUINO_']);
  assert.equal(plan.commandPreview.environmentPolicy.set.TEMP,plan.paths.tempDir);
  assert.equal(plan.cliConfigPreview.build_cache.path,plan.paths.cacheDir);
  assert.deepEqual(plan.cliConfigPreview.build_cache.extra_paths,[]);
  assert.equal(plan.cliConfigPreview.sketch.always_export_binaries,false);
  assert.ok(!args.some(a=>a==='--export-binaries'||a==='--upload'||a==='--preprocess'||a.startsWith('-D')));
});

test('no dry-run flag, unknown/duplicate args, ID traversal and output overrides are rejected',()=>{
  assert.equal(parseDryRunArgs(['--dry-run','--build-id',id]),id);
  for(const args of [[],['--build-id',id],['--dry-run'],['--dry-run','--build-id'],
    ['--dry-run','--dry-run','--build-id',id],['--dry-run','--build-id',id,'--execute'],
    ['--dry-run','--build-id',id,'--build-id','other'],['--dry-run','--build-id','../escape'],
    ['--dry-run','--build-id',id,'--output-dir',root],['--dry-run','--profile','hivemq','--build-id',id]]){
    assert.throws(()=>parseDryRunArgs(args));
  }
  for(const bad of [undefined,null,'','../escape','C:\\source',{}])assert.throws(()=>planLocalCompile(bad));
  assert.throws(()=>planLocalCompile(id,{password:'test-only-marker'}));
});

test('plan is immutable and does not freeze or mutate cached toolchain metadata',()=>{
  const before=JSON.stringify(prepared),plan=planLocalCompile(id);
  assert.throws(()=>{plan.paths.pinFile='source';},TypeError);
  assert.throws(()=>{plan.commandPreview.argv.push('--upload');},TypeError);
  assert.throws(()=>{plan.toolchain.libraries.push('other');},TypeError);
  assert.equal(JSON.stringify(prepared),before);assert.equal(Object.isFrozen(prepared.requested_libraries),false);
});

test('isolated planner needs only path plus public descriptors; no I/O/executor/credential imports',()=>{
  const {api,imports}=isolated();api.planLocalCompile(id);api.parseDryRunArgs(['--dry-run','--build-id',id]);
  assert.deepEqual(imports,['node:path','./mqtt-profile.cjs','../evidence/toolchain/prepared.json']);
  for(const change of [{cli_version:'other'},{core:'other'},{cli_sha256:'bad'},{cli:'C:\\other.exe'},{requested_libraries:[]}]){
    assert.throws(()=>isolated({...prepared,...change}).api.planLocalCompile(id),/pinned toolchain/);
  }
});

test('actual CLI dry-run creates no Local output/pin; omitted flag cannot execute',()=>{
  const selected=profileApi.resolveLocalFirmwarePaths(id),profile=profileApi.loadMqttProfile('local');
  assert.equal(fs.existsSync(selected.buildDir),false);
  const pinBefore=fs.existsSync(profile.paths.pinFile)?fs.readFileSync(profile.paths.pinFile):null;
  const script=path.join(root,'scripts/compile-local-dry-run.cjs');
  const good=spawnSync(process.execPath,[script,'--dry-run','--build-id',id],{windowsHide:true,encoding:'utf8'});
  assert.equal(good.status,0);assert.equal(good.stderr,'');
  const result=JSON.parse(good.stdout);assert.equal(result.executed,false);assert.deepEqual(result.filesCreated,[]);
  const bad=spawnSync(process.execPath,[script,'--build-id',id],{windowsHide:true,encoding:'utf8'});
  assert.equal(bad.status,1);assert.equal(bad.stdout,'');
  assert.equal(fs.existsSync(selected.buildDir),false);
  if(pinBefore)assert.ok(fs.readFileSync(profile.paths.pinFile).equals(pinBefore));
  else assert.equal(fs.existsSync(profile.paths.pinFile),false);
});
