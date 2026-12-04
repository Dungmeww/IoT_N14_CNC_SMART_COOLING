'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream'),{randomUUID}=require('node:crypto');
const {buildFirmware}=require('../scripts/build-firmware.cjs');
const {prepareCompileWorkingDirs}=require('../scripts/compile-local-staging.cjs');
const {planLocalCompile}=require('../scripts/compile-local-dry-run.cjs');
const environment=require('../scripts/local-cli-environment.cjs');
const {preflightLocalCli}=require('../scripts/local-cli-preflight.cjs');
const root=path.resolve(__dirname,'..'),live=process.platform==='win32'&&process.env.CNC_PREFLIGHT_HELPER_TEST==='1';
const owned=[],evidence=[];let shared;
function fresh(){
  const p=planLocalCompile('gate-check-'+randomUUID().replaceAll('-',''));owned.push(p);
  buildFirmware({profile:'local',buildId:p.buildId});prepareCompileWorkingDirs(p.buildId);return p;
}
function prepared(){if(!shared){shared=fresh();environment.initializeLocalCliConfig(shared.buildId);}return shared;}
function mockedGate(plan,fault){
  const module={exports:{}},calls=[];
  const fakeFs=Object.create(fs);
  // Small deterministic input inventory for negative tests; the real helper
  // and real CLI test below check the installed toolchain without these seams.
  fakeFs.readdirSync=p=>[plan.cliConfigPreview.directories.data,plan.cliConfigPreview.directories.user].includes(p)?[]:fs.readdirSync(p);
  fakeFs.readFileSync=(p,...args)=>{
    if(path.dirname(p)===plan.cliConfigPreview.directories.data)return Buffer.from('test index');
    return fs.readFileSync(p,...args);
  };
  const altered=()=>fault==='hash'?{...plan,toolchain:{...plan.toolchain,expectedSha256:'0'.repeat(64)}}:plan;
  vm.runInNewContext(fs.readFileSync(path.join(root,'scripts/local-cli-preflight.cjs'),'utf8'),{
    module,Buffer,process,JSON,setTimeout,clearTimeout,__dirname:path.join(root,'scripts'),require(id){
      if(id==='node:fs')return fakeFs;
      if(id==='./compile-local-dry-run.cjs')return {planLocalCompile:altered};
      if(id==='./local-cli-environment.cjs')return environment;
      if(id==='node:child_process')return {...cp,spawn(exe,argv,opts){
        assert.equal(exe,plan.toolchain.cli);assert.equal(opts.shell,false);assert.equal(opts.cwd,plan.paths.stagingDir);
        assert.equal(argv[0],'--config-file');assert.equal(argv[1],plan.paths.configFile);
        assert.equal(Object.keys(opts.env).some(k=>/^ARDUINO_|PASSWORD|NODE_OPTIONS/i.test(k)),false);
        const command=argv.slice(2).join(' ');calls.push(command);
        const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{};
        let output;
        if(command==='version --format json')output={VersionString:fault==='version'?'wrong-private-value':plan.toolchain.declaredVersion};
        else if(command==='config dump --format json'){
          output={config:structuredClone(plan.cliConfigPreview)};
          if(fault==='effective')output.config.directories.downloads='C:\\wrong-private-value';
        }else if(command==='core list --format json')output={platforms:[{id:'esp32:esp32',installed_version:fault==='core'?'0.0.1':'3.0.7'}]};
        else if(command==='lib list --format json'){
          output={installed_libraries:plan.toolchain.libraries.map(pin=>{const [name,version]=pin.split('@');return {library:{name,version,install_dir:path.join(plan.cliConfigPreview.directories.user,'libraries',name)}};})};
          if(fault==='library_version')output.installed_libraries[0].library.version='0.0.1';
          if(fault==='library_path')output.installed_libraries[0].library.install_dir='C:\\wrong-private-value';
        }else assert.fail('Non-read command attempted');
        setImmediate(()=>{
          child.stdout.end(fault==='json'?'not-json-private-diagnostic':JSON.stringify(output));child.stderr.end();child.emit('close',0);
        });return child;
      }};
      if(['node:path','node:crypto','node:stream/promises','node:util','js-yaml'].includes(id))return require(id);
      throw Error('Unexpected import');
    }
  });return {run:module.exports.preflightLocalCli,calls};
}
test.after(()=>{
  for(const p of owned){
    for(const f of [p.paths.sourceHeader,p.paths.stagedHeader,p.paths.manifestFile,p.expectedArtifacts.elf,p.expectedArtifacts.mergedBin])assert.equal(fs.existsSync(f),false);
    assert.equal(path.dirname(p.paths.buildDir),path.join(p.paths.privateRoot,'builds'));
    assert.match(path.basename(p.paths.buildDir),/^gate-check-[a-f0-9]{32}$/);
    assert.equal(fs.realpathSync.native(p.paths.buildDir).toLowerCase(),p.paths.buildDir.toLowerCase());
    fs.rmSync(p.paths.buildDir,{recursive:true});
  }
  if(evidence.length)console.log('LOCAL_PREFLIGHT_GATE_EVIDENCE '+JSON.stringify({cases:evidence,own_builds_removed:true,raw_logs_not_exported:true,no_real_compiler:true,no_runtime:true}));
});
test('invalid IDs/extra overrides fail without executing CLI',async()=>{
  await assert.rejects(preflightLocalCli('../escape'));
  await assert.rejects(preflightLocalCli('unit',{},'override.exe'),{code:'CLI_INPUT_REJECTED'});
});
for(const [fault,code,expectedCommands] of [
  ['hash','CLI_HASH_MISMATCH',0],['yaml','CLI_CONFIG_MISMATCH',0],['version','CLI_VERSION_MISMATCH',1],
  ['effective','CLI_EFFECTIVE_CONFIG_MISMATCH',2],['core','CLI_CORE_PIN_MISMATCH',3],
  ['library_version','CLI_LIBRARY_PIN_MISMATCH',4],['library_path','CLI_LIBRARY_PIN_MISMATCH',4],['json','CLI_READ_FAILED',1]
])test('reject '+fault+' mismatch with sanitized failure',{skip:!live},async()=>{
  const p=prepared(),h=mockedGate(p,fault),original=fault==='yaml'?fs.readFileSync(p.paths.configFile):null;
  try{
    if(original)fs.appendFileSync(p.paths.configFile,'unexpected: true\n');
    await assert.rejects(h.run(p.buildId,{...process.env,ARDUINO_CONFIG_FILE:'C:\\bad',MQTT_PASSWORD:'filtered-test-marker'}),e=>{
      assert.equal(e.code,code);assert.equal(e.message,'Local CLI preflight failed (details redacted)');
      assert.equal(JSON.stringify(e).includes('wrong-private-value'),false);return true;
    });
    assert.equal(h.calls.length,expectedCommands);
    assert.equal(fs.existsSync(p.paths.sourceHeader),false);assert.equal(fs.existsSync(p.paths.stagedHeader),false);
    evidence.push({case:fault,code,commands:h.calls.length,headersAbsent:true,syntheticCliOutput:true});
  }finally{if(original){fs.writeFileSync(p.paths.configFile,original);original.fill(0);}}
});

test('real CLI read-only helper verifies pins and private effective config',{skip:!live},async()=>{
  const p=fresh();environment.initializeLocalCliConfig(p.buildId);
  const report=await preflightLocalCli(p.buildId,{...process.env,ARDUINO_CONFIG_FILE:'C:\\bad',MQTT_PASSWORD:'filtered-test-marker'});
  assert.equal(report.status,'LOCAL_CLI_PREFLIGHT_PASS');assert.equal(report.commands.length,4);
  assert.ok(report.commands.every(c=>c.exitCode===0));assert.ok(report.sharedInputs.unchanged);
  assert.equal(report.rawOutputForwarded,false);assert.equal(report.compilerCalled,false);
  assert.ok(Object.values(report.configFields).every(Boolean));assert.ok(report.libraries.every(l=>l.versionMatches&&l.pathMatches));
  assert.equal(fs.existsSync(p.paths.sourceHeader),false);assert.equal(fs.existsSync(p.paths.stagedHeader),false);
  evidence.push({case:'real_cli',report,headersAbsent:true});
});

test('header entry point rejects wrong hash/config before provider/copy/stub',{skip:!live},async()=>{
  for(const fault of ['hash','yaml']){
    const p=fresh(),gate=mockedGate(p,fault),module={exports:{}},counts={provider:0,copy:0,stub:0,gate:0};
    vm.runInNewContext(fs.readFileSync(path.join(root,'scripts/local-cli-environment.cjs'),'utf8'),{
      module,Buffer,process,JSON,setTimeout,clearTimeout,__dirname:path.join(root,'scripts'),require(id){
        if(id==='./compile-local-dry-run.cjs')return {planLocalCompile};
        if(id==='./local-cli-preflight.cjs')return {preflightLocalCli:async(...args)=>{
          counts.gate++;if(fault==='yaml')fs.appendFileSync(p.paths.configFile,'unexpected: true\n');return gate.run(...args);
        }};
        if(id==='./temporary-mqtt-header.cjs')return {withLocalMqttHeader(){counts.provider++;throw Error('must not reach provider');}};
        if(id==='./compile-local-staging.cjs')return {withStagedHeaderCopy(){counts.copy++;throw Error('must not copy');}};
        if(id==='node:child_process')return {...cp,spawn(){counts.stub++;throw Error('must not launch stub');}};
        if(['node:fs','node:path','node:stream/promises','node:util','js-yaml'].includes(id))return require(id);
        throw Error('Unexpected import');
      }
    });
    await assert.rejects(module.exports.runLocalHeaderCompileStub(p.buildId),{code:fault==='hash'?'CLI_HASH_MISMATCH':'CLI_CONFIG_MISMATCH'});
    assert.deepEqual(counts,{provider:0,copy:0,stub:0,gate:1});assert.equal(gate.calls.length,0);
    assert.equal(fs.existsSync(p.paths.sourceHeader),false);assert.equal(fs.existsSync(p.paths.stagedHeader),false);
    evidence.push({case:'entry_gate_'+fault,counts,cliCommands:0,headersAbsent:true});
  }
});
