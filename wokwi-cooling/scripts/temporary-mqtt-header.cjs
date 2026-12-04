'use strict';
const fs=require('node:fs'),path=require('node:path');
const {spawn}=require('node:child_process');
const {loadMqttProfile,resolveLocalFirmwarePaths}=require('./mqtt-profile.cjs');
const {inspectLocalStaging}=require('./local-staging.cjs');
const {withMqttCredential}=require('./mqtt-credentials.cjs');
const prefix=Buffer.from('#pragma once\n#define CNC_MQTT_USERNAME "cnc_esp32"\n#define CNC_MQTT_PASSWORD "');
const suffix=Buffer.from('"\n');
const error=code=>Object.assign(Error('Temporary MQTT header operation failed (details redacted)'),{code});

function headerAbsent(file){
  try {fs.lstatSync(file);return false;}catch(e){if(e.code==='ENOENT')return true;throw e;}
}

function startHelper(){
  const executable=path.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe');
  const child=spawn(executable,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',
    path.join(__dirname,'temporary-mqtt-header.ps1')],{windowsHide:true,stdio:['pipe','pipe','pipe']});
  let resolveReady,rejectReady,resolveClosed,readyAudit,closedAudit,failed=false,pending='',received=0;
  const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
  ready.catch(()=>{}); // A helper can close while DPAPI is still being read.
  const closed=new Promise(resolve=>{resolveClosed=resolve;});
  child.stdout.on('data',chunk=>{
    received+=chunk.length;
    if(received>16384){failed=true;child.stdin.end();rejectReady(error('HEADER_FAILED'));return;}
    pending+=chunk.toString('utf8');
    let newline;
    while((newline=pending.indexOf('\n'))>=0){
      const line=pending.slice(0,newline);pending=pending.slice(newline+1);
      try{
        const report=JSON.parse(line);
        if(report.status==='READY'&&!readyAudit){readyAudit=report;resolveReady(report);}
        else if(report.status==='CLOSED'&&!closedAudit)closedAudit=report;
        else throw error('HEADER_FAILED');
      }catch{failed=true;child.stdin.end();rejectReady(error('HEADER_FAILED'));}
    }
  });
  child.stderr.on('data',chunk=>{failed=true;chunk.fill(0);});
  child.on('error',()=>{failed=true;rejectReady(error('HEADER_FAILED'));});
  child.stdin.on('error',()=>{failed=true;rejectReady(error('HEADER_FAILED'));});
  child.on('close',code=>{
    if(!readyAudit)rejectReady(error('HEADER_FAILED'));
    resolveClosed({code,failed,report:closedAudit});
  });
  return {
    ready,
    async send(metadata,bytes){
      await new Promise((resolve,reject)=>child.stdin.write(JSON.stringify(metadata)+'\n',e=>e?reject(error('HEADER_FAILED')):resolve()));
      await new Promise((resolve,reject)=>child.stdin.write(bytes,e=>e?reject(error('HEADER_FAILED')):resolve()));
    },
    async finish(){child.stdin.end();return closed;}
  };
}

// Header is visible only during consume. Return metadata only; never return a
// consumer's file contents/error or cache credentials. Caller must not log/copy
// the private file; copies it creates are outside this scoped cleanup.
async function withLocalMqttHeader(buildId,consume){
  let helper,headerPath,readyAudit,failed=false,closed;
  try{
    if(typeof consume!=='function')throw error('HEADER_FAILED');
    const profile=loadMqttProfile('local'),selected=resolveLocalFirmwarePaths(buildId);
    inspectLocalStaging(buildId); // Before DPAPI, verify path/owner/DACL.
    headerPath=path.join(selected.firmwareWorkspace,'mqtt_private.h');
    if(!headerAbsent(headerPath))throw error('HEADER_EXISTS');
    helper=startHelper();
    await withMqttCredential('local','esp32',async credential=>{
      if(credential.username!=='cnc_esp32'||!Buffer.isBuffer(credential.password)||credential.password.length!==44)throw error('HEADER_FAILED');
      const bytes=Buffer.concat([prefix,credential.password,suffix]);
      try{await helper.send({schemaVersion:1,buildId,expectedRoot:profile.paths.privateRoot,payloadLength:bytes.length},bytes);}
      finally{bytes.fill(0);}
    }); // Provider buffer is wiped before invoking the consumer.
    readyAudit=await helper.ready;
    if(readyAudit.path!==headerPath||!readyAudit.protected||!readyAudit.roundtrip_verified||readyAudit.rules?.length!==2)throw error('HEADER_FAILED');
    await consume(Object.freeze({buildId,headerPath,workspace:selected.firmwareWorkspace,audit:readyAudit}));
  }catch{failed=true;}
  finally{
    if(helper)closed=await helper.finish(); // EOF asks helper to close/delete in finally.
  }
  if(closed?.report?.created&&(!closed.report.removed||!headerAbsent(headerPath)))throw error('CLEANUP_FAILED');
  if(failed||!closed||closed.code!==0||closed.failed||!closed.report?.created||!closed.report.removed)throw error('HEADER_FAILED');
  return Object.freeze({buildId,headerPath,removed:true,audit:readyAudit});
}

module.exports={withLocalMqttHeader};
