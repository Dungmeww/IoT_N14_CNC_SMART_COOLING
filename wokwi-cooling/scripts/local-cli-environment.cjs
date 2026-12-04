'use strict';
const fs=require('node:fs'),path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');
const {finished}=require('node:stream/promises');
const {isDeepStrictEqual}=require('node:util');
const yaml=require('js-yaml');
const {planLocalCompile}=require('./compile-local-dry-run.cjs');
const {withLocalMqttHeader}=require('./temporary-mqtt-header.cjs');
const {withStagedHeaderCopy}=require('./compile-local-staging.cjs');
const error=code=>Object.assign(Error('Local CLI environment operation failed (details redacted)'),{code});
const allow={PATH:'PATH',PATHEXT:'PATHEXT',SYSTEMROOT:'SystemRoot',WINDIR:'windir',COMSPEC:'ComSpec',SYSTEMDRIVE:'SystemDrive',
  PROCESSOR_ARCHITECTURE:'PROCESSOR_ARCHITECTURE',NUMBER_OF_PROCESSORS:'NUMBER_OF_PROCESSORS',
  HOMEDRIVE:'HOMEDRIVE',HOMEPATH:'HOMEPATH',LOGONSERVER:'LOGONSERVER',USERDOMAIN:'USERDOMAIN',USERNAME:'USERNAME',USERPROFILE:'USERPROFILE'};

function filterLocalCompileEnvironment(buildId,parent=process.env){
  const plan=planLocalCompile(buildId),result={};
  if(!parent||typeof parent!=='object'||Array.isArray(parent))throw error('ENV_REJECTED');
  for(const key of Object.keys(parent)){
    const upper=key.toUpperCase();
    if(upper.startsWith('ARDUINO_')||!Object.hasOwn(allow,upper))continue;
    const canonical=allow[upper];
    if(Object.hasOwn(result,canonical)||typeof parent[key]!=='string'||parent[key].includes('\0'))throw error('ENV_REJECTED');
    result[canonical]=parent[key];
  }
  result.TMP=plan.paths.tempDir;result.TEMP=plan.paths.tempDir;
  // Node propagates coverage even with an env allowlist unless this own key
  // exists. An explicit empty value disables that output side channel.
  result.NODE_V8_COVERAGE='';
  return Object.freeze(result); // Never log values from the parent environment.
}

function initializeLocalCliConfig(buildId,...extra){
  if(extra.length||process.platform!=='win32')throw error('INPUT_REJECTED');
  const plan=planLocalCompile(buildId);
  const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe');
  const r=spawnSync(exe,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'local-cli-config.ps1')],
    {windowsHide:true,stdio:['pipe','pipe','pipe'],timeout:20000,maxBuffer:65536,input:JSON.stringify({schemaVersion:1,buildId,expectedRoot:plan.paths.privateRoot})});
  if(r.error||r.status!==0||r.stderr.length)throw error('CONFIG_FAILED');
  try{
    const report=JSON.parse(r.stdout.toString()),expected=[plan.paths.configFile,plan.paths.compileLog,plan.cliConfigPreview.logging.file];
    if(report.status!=='LOCAL_CONFIG_PREPARED_STUB_ONLY'||report.compilerCalled!==false||report.files.length!==3||
      report.files.some((f,i)=>f.path!==expected[i]||!f.protected||!f.roundtrip_verified))throw error('CONFIG_FAILED');
    const parsed=yaml.load(fs.readFileSync(plan.paths.configFile,'utf8'),{schema:yaml.JSON_SCHEMA,onWarning(){throw error('CONFIG_FAILED');}});
    if(!isDeepStrictEqual(parsed,plan.cliConfigPreview)||!isDeepStrictEqual(report.configPreview,plan.cliConfigPreview))throw error('CONFIG_FAILED');
    return report;
  }catch{throw error('CONFIG_FAILED');}
}

async function runLocalCompileStub(buildId,mode='success',parent=process.env){
  if(!['success','failure'].includes(mode))throw error('INPUT_REJECTED');
  const plan=planLocalCompile(buildId),env=filterLocalCompileEnvironment(buildId,parent);
  const setup=initializeLocalCliConfig(buildId);
  return captureFixedStub(plan,mode,env,setup,false);
}

// Private executor: always the fixed Node fixture, never an executable supplied
// by a caller. Setup must precede either header scope.
async function captureFixedStub(plan,mode,env,setup,headerRequired){
  const logPath=plan.paths.compileLog;
  if(fs.lstatSync(logPath).isSymbolicLink()||fs.realpathSync.native(logPath).toLowerCase()!==logPath.toLowerCase())throw error('LOG_REJECTED');
  const fd=fs.openSync(logPath,'r+');
  let log,done,child,timer,exitCode,ioFailed=false;
  try{
    if(!fs.fstatSync(fd).isFile()||(!headerRequired&&fs.fstatSync(fd).size!==0))throw error('LOG_REJECTED');
    log=fs.createWriteStream(logPath,{fd,autoClose:false,start:fs.fstatSync(fd).size});done=finished(log);done.catch(()=>{});
    log.on('error',()=>{ioFailed=true;child?.kill();});
    // Deliberately no real compiler path or executable override in this API.
    const fixture=path.resolve(__dirname,'../tests/fixtures/compiler-environment-stub.cjs');
    child=spawn(process.execPath,[fixture,'--stub-mode',mode,...(headerRequired?['--stub-header','required']:[]),...plan.commandPreview.argv],
      {cwd:plan.paths.stagingDir,env,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
    child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false});
    timer=setTimeout(()=>{ioFailed=true;child.kill();},15000);
    exitCode=await new Promise(resolve=>{
      child.on('error',()=>{ioFailed=true;});child.on('close',resolve);
    });
  }catch{ioFailed=true;}
  finally{
    clearTimeout(timer);
    if(log){log.end();try{await done;}catch{ioFailed=true;}}
    try{fs.fsyncSync(fd);}catch{ioFailed=true;}finally{fs.closeSync(fd);}
  }
  if(ioFailed)throw error('STUB_IO_FAILED');
  if(exitCode!==(mode==='failure'?7:0))throw error('STUB_REJECTED');
  return Object.freeze({status:'STUB_ONLY_NOT_A_FIRMWARE_BUILD',buildId:plan.buildId,stubExitCode:exitCode,compilerCalled:false,
    rawOutputForwarded:false,privateLog:logPath,configAudit:setup.files,
    environmentPolicy:{systemAllowlist:Object.values(allow),arduinoOverridesDropped:true,otherVariablesDropped:true,privateTemp:true}});
}

function absent(file){
  try{fs.lstatSync(file);return false;}catch(e){if(e.code==='ENOENT')return true;throw e;}
}

// Integration gate only; does not generate sources, compile, or publish pins.
// No consumer/executable override and no credential/error contents in results.
async function runLocalHeaderCompileStub(buildId,mode='success',parent=process.env,...extra){
  if(extra.length||!['success','failure'].includes(mode))throw error('INPUT_REJECTED');
  const plan=planLocalCompile(buildId),env=filterLocalCompileEnvironment(buildId,parent);
  const setup=initializeLocalCliConfig(buildId); // refuses stale headers before DPAPI
  // Lazy import avoids a cycle with the shared environment filter. No header
  // provider is reached until this fresh, fixed-command gate has passed.
  const preflight=await require('./local-cli-preflight.cjs').preflightLocalCli(buildId,parent);
  let sourceAudit,stagedAudit,stub,copyRemovedBeforeSource=false,failed=false,cleanupFailed=false;
  let phase='source_header';
  try{
    await withLocalMqttHeader(buildId,async source=>{
      sourceAudit=source.audit;phase='staged_header';
      try{
        await withStagedHeaderCopy(buildId,async staged=>{
          stagedAudit=staged.audit;phase='stub';
          stub=await captureFixedStub(plan,mode,env,setup,true);
          if(stub.stubExitCode!==0)throw error('STUB_EXIT_FAILED');
        });
      }finally{
        copyRemovedBeforeSource=absent(plan.paths.stagedHeader)&&!absent(plan.paths.sourceHeader);
      }
    });
  }catch(e){failed=true;cleanupFailed=e.code==='CLEANUP_FAILED';}
  const sourceRemoved=absent(plan.paths.sourceHeader),stagedRemoved=absent(plan.paths.stagedHeader);
  if(cleanupFailed||!sourceRemoved||!stagedRemoved)throw error('CLEANUP_FAILED');
  if(failed||!stub||!copyRemovedBeforeSource){
    const e=error('HEADER_STUB_FAILED');
    // Only locally constructed metadata, never the nested exception or output.
    e.phase=phase;e.stubExitCode=stub?.stubExitCode??null;
    e.cleanup=Object.freeze({sourceRemoved,stagedRemoved,copyRemovedBeforeSource});
    throw e;
  }
  return Object.freeze({...stub,status:'HEADER_LIFECYCLE_STUB_ONLY_NOT_A_FIRMWARE_BUILD',
    preflight,sourceAudit,stagedAudit,cleanup:Object.freeze({sourceRemoved,stagedRemoved,copyRemovedBeforeSource})});
}
module.exports={filterLocalCompileEnvironment,initializeLocalCliConfig,runLocalCompileStub,runLocalHeaderCompileStub};
