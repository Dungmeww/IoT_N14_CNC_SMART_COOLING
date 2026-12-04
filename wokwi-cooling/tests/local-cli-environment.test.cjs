'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),yaml=require('js-yaml');
const {execFile}=require('node:child_process'),{promisify}=require('node:util'),{randomUUID}=require('node:crypto');
const {planLocalCompile}=require('../scripts/compile-local-dry-run.cjs');
const {buildFirmware}=require('../scripts/build-firmware.cjs');
const {prepareCompileWorkingDirs}=require('../scripts/compile-local-staging.cjs');
const {filterLocalCompileEnvironment,initializeLocalCliConfig,runLocalCompileStub}=require('../scripts/local-cli-environment.cjs');
const live=process.platform==='win32'&&process.env.CNC_CLI_ENV_STUB_TEST==='1';
const owned=new Set(),evidence=[],root=path.resolve(__dirname,'..');
const stdoutMarker='STUB_STDOUT_PRIVATE_ONLY_v1',stderrMarker='STUB_STDERR_PRIVATE_ONLY_v1';
function fresh(){
  const id='cli-env-check-'+randomUUID().replaceAll('-',''),plan=planLocalCompile(id);owned.add(plan.paths.buildDir);
  buildFirmware({profile:'local',buildId:id});prepareCompileWorkingDirs(id);return plan;
}
test.after(()=>{
  for(const directory of owned){
    const plan=planLocalCompile(path.basename(directory));
    assert.equal(path.dirname(directory).toLowerCase(),path.dirname(plan.paths.buildDir).toLowerCase());
    assert.match(path.basename(directory),/^cli-env-check-[0-9a-f]{32}$/);
    assert.equal(fs.realpathSync.native(directory).toLowerCase(),directory.toLowerCase());
    assert.equal(fs.existsSync(plan.paths.sourceHeader),false);assert.equal(fs.existsSync(plan.paths.stagedHeader),false);
    fs.rmSync(directory,{recursive:true});
  }
  if(evidence.length)console.log('CLI_ENV_STUB_EVIDENCE '+JSON.stringify({cases:evidence,own_builds_removed:true,raw_logs_not_exported:true,no_real_compiler:true,no_dpapi:true}));
});

test('filter removes case-insensitive ARDUINO overrides and unknown secrets; fixes TMP/TEMP without mutating input',()=>{
  const id='environment-unit',plan=planLocalCompile(id);
  const parent={Path:'C:\\public tool bin',sYsTeMrOoT:'C:\\Windows',ArDuInO_BUILD_CACHE_PATH:'C:\\forbidden',
    arduino_config_file:'C:\\forbidden.yaml',TMP:'C:\\shared',temp:'C:\\shared2',MQTT_PASSWORD:'synthetic-not-a-credential',
    OPENAI_API_KEY:'synthetic-not-an-api-key',NODE_OPTIONS:'--require unwanted',NODE_V8_COVERAGE:'C:\\forbidden-coverage',EXTRA:'unused'};
  const before=JSON.stringify(parent),filtered=filterLocalCompileEnvironment(id,parent);
  assert.deepEqual(Object.keys(filtered).sort(),['PATH','SystemRoot','TEMP','TMP','NODE_V8_COVERAGE'].sort());
  assert.equal(filtered.NODE_V8_COVERAGE,'');
  assert.equal(filtered.PATH,parent.Path);assert.equal(filtered.TMP,plan.paths.tempDir);assert.equal(filtered.TEMP,plan.paths.tempDir);
  assert.equal(JSON.stringify(parent),before);assert.equal(Object.isFrozen(filtered),true);
});

test('ambiguous Windows keys, NULs and unsupported stub modes are rejected before config writes',async()=>{
  assert.throws(()=>filterLocalCompileEnvironment('unit',{Path:'a',PATH:'b'}),{code:'ENV_REJECTED'});
  assert.throws(()=>filterLocalCompileEnvironment('unit',{PATH:'a\0b'}),{code:'ENV_REJECTED'});
  assert.throws(()=>filterLocalCompileEnvironment('../escape',{}));
  await assert.rejects(runLocalCompileStub('unit','real-compiler'),{code:'INPUT_REJECTED'});
});

test('actual config parses to the plan and config plus both logs have private protected DACL',{skip:!live},()=>{
  const plan=fresh(),report=initializeLocalCliConfig(plan.buildId);
  assert.equal(report.compilerCalled,false);assert.equal(report.files.length,3);
  assert.deepEqual(yaml.load(fs.readFileSync(plan.paths.configFile,'utf8'),{schema:yaml.JSON_SCHEMA}),plan.cliConfigPreview);
  for(const f of report.files){
    assert.ok(f.protected&&f.roundtrip_verified&&f.rules.length===2);
    assert.deepEqual(f.rules.map(r=>r.sid).sort(),[f.owner,'S-1-5-18'].sort());
    assert.ok(f.rules.every(r=>r.type==='Allow'&&r.rights==='FullControl'&&!r.inherited));
  }
  assert.equal(fs.statSync(plan.paths.compileLog).size,0);
  assert.equal(fs.statSync(plan.cliConfigPreview.logging.file).size,0);
  assert.equal(fs.existsSync(plan.paths.manifestFile),false);assert.equal(fs.existsSync(plan.paths.pinFile),false);
  evidence.push({case:'config_private',buildId:plan.buildId,files:report.files,parsed_matches_plan:true});
});

test('existing config/logs are refused without overwriting',{skip:!live},()=>{
  const plan=fresh();initializeLocalCliConfig(plan.buildId);
  const before=fs.readFileSync(plan.paths.configFile);
  assert.throws(()=>initializeLocalCliConfig(plan.buildId),{code:'CONFIG_FAILED'});
  assert.ok(fs.readFileSync(plan.paths.configFile).equals(before));assert.equal(fs.statSync(plan.paths.compileLog).size,0);
  evidence.push({case:'existing_config',preserved:true,no_overwrite:true});
});

for(const mode of ['success','failure'])test('stub '+mode+' receives filtered env and raw stdout/stderr stay in private log',{skip:!live},async()=>{
  const plan=fresh();
  const code="require('./scripts/local-cli-environment.cjs').runLocalCompileStub(process.argv[1],process.argv[2],process.env).then(r=>process.stdout.write(JSON.stringify(r))).catch(e=>{const allowed=['CONFIG_FAILED','LOG_REJECTED','STUB_IO_FAILED','STUB_REJECTED','ENV_REJECTED','EBADF'];process.stderr.write('Stub harness failed: '+(allowed.includes(e.code)?e.code:'REDACTED'));process.exitCode=1})";
  let child;
  try{child=await promisify(execFile)(process.execPath,['-e',code,plan.buildId,mode],{cwd:root,windowsHide:true,timeout:30000,
    env:{...process.env,ArDuInO_BUILD_CACHE_PATH:'C:\\outside-profile',ARDUINO_CONFIG_FILE:'C:\\outside.yaml',
      MQTT_PASSWORD:'synthetic-not-a-credential',NODE_OPTIONS:''}});}
  catch(e){
    const raw=fs.existsSync(plan.paths.compileLog)?fs.readFileSync(plan.paths.compileLog,'utf8'):'';
    console.log('STUB_FAILURE_METADATA '+JSON.stringify({mode,logExists:fs.existsSync(plan.paths.compileLog),bytes:Buffer.byteLength(raw),
      stdoutMarkerPresent:raw.includes(stdoutMarker),stderrMarkerPresent:raw.includes(stderrMarker),
      stubRejected:raw.includes('STUB_CONFIGURATION_REJECTED_PRIVATE_ONLY'),
      envCheck:(()=>{const line=raw.split(/\r?\n/).find(l=>l.startsWith('STUB_ENV_CHECK '));return line?JSON.parse(line.slice('STUB_ENV_CHECK '.length)):null;})(),
      phase:(raw.match(/STUB_REJECT_PHASE (arguments|environment|configuration|header_guard)/)||[])[1]||'unknown'}));
    throw e;
  }
  assert.equal(child.stderr,'');
  assert.ok(!child.stdout.includes(stdoutMarker)&&!child.stdout.includes(stderrMarker)&&!child.stdout.includes('synthetic-not-a-credential'));
  const report=JSON.parse(child.stdout);
  assert.equal(report.status,'STUB_ONLY_NOT_A_FIRMWARE_BUILD');assert.equal(report.compilerCalled,false);assert.equal(report.rawOutputForwarded,false);
  assert.equal(report.stubExitCode,mode==='failure'?7:0);
  const raw=fs.readFileSync(plan.paths.compileLog,'utf8'); // Synthetic output only.
  assert.ok(raw.includes(stdoutMarker)&&raw.includes(stderrMarker));
  const checks=raw.split(/\r?\n/).find(line=>line.startsWith('STUB_CHECKS '));
  const parsed=JSON.parse(checks.slice('STUB_CHECKS '.length));
  assert.ok(parsed.envOk&&parsed.configOk&&parsed.headersAbsent&&parsed.compilerCalled===false);
  assert.equal(fs.existsSync(plan.expectedArtifacts.elf),false);assert.equal(fs.existsSync(plan.paths.manifestFile),false);
  assert.equal(fs.existsSync(plan.paths.pinFile),false);
  evidence.push({case:'stub_'+mode,stubExitCode:report.stubExitCode,raw_stdout_stderr_captured:true,
    raw_not_in_parent_output:true,checks:parsed,private_file_audits:report.configAudit});
});
