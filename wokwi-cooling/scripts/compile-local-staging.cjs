'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawn,spawnSync}=require('node:child_process');
const {planLocalCompile}=require('./compile-local-dry-run.cjs');
const executable=()=>path.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe');
const args=()=>['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'compile-local-staging.ps1')];
const failure=code=>Object.assign(Error('Local compile staging failed (details redacted)'),{code});
const request=(plan,operation)=>({schemaVersion:1,operation,buildId:plan.buildId,expectedRoot:plan.paths.privateRoot});

function prepareCompileWorkingDirs(buildId,...extra){
  if(extra.length||process.platform!=='win32')throw failure('INPUT_REJECTED');
  const plan=planLocalCompile(buildId);
  const result=spawnSync(executable(),args(),{windowsHide:true,stdio:['pipe','pipe','pipe'],timeout:20000,maxBuffer:65536,
    input:JSON.stringify(request(plan,'prepare'))+'\n'});
  if(result.error||result.status!==0||result.stderr.length)throw failure('PREPARE_FAILED');
  let report;
  try{
    report=JSON.parse(result.stdout.toString());
    const expected=[plan.paths.stagingDir,plan.paths.outputDir,plan.paths.cacheDir,plan.paths.tempDir,plan.paths.logsDir,plan.paths.downloadsDir];
    if(report.status!=='WORKING_DIRS_PREPARED_NOT_BUILD_READY'||report.compilerCalled!==false||report.configWritten!==false||
      report.directories.length!==6||report.sourceFiles.length!==3||report.directories.some((d,i)=>d.path!==expected[i]||!d.verified))throw failure('PREPARE_FAILED');
    for(let i=0;i<3;i++)if(report.sourceFiles[i].path!==plan.sourceCopies[i].to||!report.sourceFiles[i].protected||!report.sourceFiles[i].roundtrip_verified)throw failure('PREPARE_FAILED');
  }catch{throw failure('PREPARE_FAILED');}
  return report; // metadata only; no config/manifest/pin writes, no compiler
}

async function withStagedHeaderCopy(buildId,consume,...extra){
  if(extra.length||typeof consume!=='function'||process.platform!=='win32')throw failure('INPUT_REJECTED');
  const plan=planLocalCompile(buildId),child=spawn(executable(),args(),{windowsHide:true,stdio:['pipe','pipe','pipe']});
  let resolveReady,rejectReady,resolveClosed,readyAudit,closedAudit,failed=false,cleanupFailed=false,pending='',received=0;
  const errorChunks=[];let errorLength=0;
  const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});ready.catch(()=>{});
  const closed=new Promise(resolve=>{resolveClosed=resolve;});
  child.stdout.on('data',chunk=>{
    received+=chunk.length;
    if(received>16384){failed=true;rejectReady(failure('COPY_FAILED'));child.stdin.end();return;}
    pending+=chunk.toString();let newline;
    while((newline=pending.indexOf('\n'))>=0){
      const line=pending.slice(0,newline);pending=pending.slice(newline+1);
      try{
        const r=JSON.parse(line);
        if(r.status==='READY'&&!readyAudit){readyAudit=r.audit;resolveReady(r.audit);}
        else if(r.status==='CLOSED'&&!closedAudit)closedAudit=r;
        else throw failure('COPY_FAILED');
      }catch{failed=true;rejectReady(failure('COPY_FAILED'));child.stdin.end();}
    }
  });
  child.stderr.on('data',chunk=>{failed=true;errorLength+=chunk.length;if(errorLength<=128)errorChunks.push(chunk);else chunk.fill(0);});
  child.on('error',()=>{failed=true;rejectReady(failure('COPY_FAILED'));});
  child.stdin.on('error',()=>{failed=true;rejectReady(failure('COPY_FAILED'));});
  child.on('close',code=>{
    const diagnostic=Buffer.concat(errorChunks);
    cleanupFailed=diagnostic.equals(Buffer.from('CNC_COMPILE_STAGING_ERROR:CLEANUP_FAILED'));
    diagnostic.fill(0);errorChunks.forEach(chunk=>chunk.fill(0));
    if(!readyAudit)rejectReady(failure('COPY_FAILED'));resolveClosed({code,report:closedAudit});
  });
  let consumerFailed=false,done;
  try{
    child.stdin.write(JSON.stringify(request(plan,'copy-header'))+'\n');
    const audit=await ready;
    if(audit.path!==plan.paths.stagedHeader||!audit.protected||!audit.roundtrip_verified)throw failure('COPY_FAILED');
    await consume(Object.freeze({buildId,headerPath:plan.paths.stagedHeader,audit}));
  }catch{consumerFailed=true;}
  finally{child.stdin.end();done=await closed;}
  if(cleanupFailed||(done.report?.created&&(!done.report.removed||fs.existsSync(plan.paths.stagedHeader))))throw failure('CLEANUP_FAILED');
  if(consumerFailed||failed||done.code!==0||!done.report?.created||!done.report.removed)throw failure('COPY_FAILED');
  return {buildId,removed:true,audit:readyAudit};
}
module.exports={prepareCompileWorkingDirs,withStagedHeaderCopy};
