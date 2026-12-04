'use strict';
// Plan only. This module has no executor, subprocess, provisioning or file I/O
// dependency beyond loading two public descriptors and the pinned metadata.
const path=require('node:path').win32;
const {loadMqttProfile,resolveLocalFirmwarePaths}=require('./mqtt-profile.cjs');
const prepared=require('../evidence/toolchain/prepared.json');
const root=path.resolve(__dirname,'..');
const libraries=['OneWire@2.3.8','DallasTemperature@4.0.4','PubSubClient@2.8.0','ArduinoJson@7.3.1'];

function freeze(value){
  if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}
  return value;
}
function inside(parent,child){
  const relative=path.relative(parent,child);
  return relative!==''&&!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..\\');
}
function planLocalCompile(buildId,...extra){
  if(extra.length)throw Error('Local dry-run accepts a build ID only');
  const profile=loadMqttProfile('local'),source=resolveLocalFirmwarePaths(buildId);
  const cli=path.join(root,'.tools','arduino-cli-1.3.1','arduino-cli.exe');
  if(prepared.cli_version!=='1.3.1'||prepared.core!=='esp32:esp32@3.0.7'||
      prepared.fqbn!=='esp32:esp32:esp32doit-devkit-v1'||
      typeof prepared.cli!=='string'||path.normalize(prepared.cli).toLowerCase()!==cli.toLowerCase()||
      !/^[a-f0-9]{64}$/i.test(prepared.cli_sha256)||
      JSON.stringify(prepared.requested_libraries)!==JSON.stringify(libraries))throw Error('Unexpected pinned toolchain metadata');
  const sourceDir=source.firmwareWorkspace,stagingDir=path.join(source.buildDir,'sketch');
  const outputDir=path.join(source.buildDir,'build'),cacheDir=path.join(source.buildDir,'cache');
  const tempDir=path.join(source.buildDir,'temp'),logsDir=path.join(source.buildDir,'logs');
  const configFile=path.join(source.buildDir,'arduino-cli.yaml');
  const sourceHeader=path.join(sourceDir,'mqtt_private.h'),stagedHeader=path.join(stagingDir,'mqtt_private.h');
  const manifestFile=source.manifestFile,pinFile=profile.paths.pinFile;
  const downloadsDir=path.join(source.buildDir,'downloads');
  const privatePaths={sourceDir,stagingDir,outputDir,cacheDir,tempDir,logsDir,configFile,sourceHeader,stagedHeader,
    manifestFile,pinFile,downloadsDir,compileLog:path.join(logsDir,'compile.log'),wokwiConfig:source.wokwiConfig};
  if(Object.values(privatePaths).some(p=>!inside(profile.paths.privateRoot,p)))throw Error('Local compile path escaped private profile');
  return freeze({schemaVersion:1,mode:'DRY_RUN_ONLY',status:'PLAN_ONLY_NOT_BUILD_READY',profile:'local',buildId,
    executed:false,filesCreated:[],paths:{privateRoot:profile.paths.privateRoot,buildDir:source.buildDir,...privatePaths},
    toolchain:{cli,declaredVersion:prepared.cli_version,expectedSha256:prepared.cli_sha256,
      core:prepared.core,fqbn:prepared.fqbn,libraries:[...libraries],liveVerificationPerformed:false},
    commandPreview:{executable:cli,argv:['--config-file',configFile,'compile','--fqbn',prepared.fqbn,
      '--jobs','2','--warnings','default','--build-path',outputDir,stagingDir],shell:false,
      environmentPolicy:{dropPrefixes:['ARDUINO_'],set:{TMP:tempDir,TEMP:tempDir}}},
    // Future writer must serialize this as YAML at configFile, not reuse the
    // HiveMQ config. ARDUINO_* env has higher precedence and must be removed.
    cliConfigPreview:{directories:{data:path.join(root,'.tools','arduino-data'),
      user:path.join(root,'.tools','arduino-user'),downloads:downloadsDir},
      build_cache:{path:cacheDir,extra_paths:[]},sketch:{always_export_binaries:false},
      logging:{file:path.join(logsDir,'cli.log'),level:'error'},
      updater:{enable_notification:false},metrics:{enabled:false}},
    sourceCopies:['sketch.ino','diagram.json','libraries.txt'].map(name=>({
      from:path.join(sourceDir,name),to:path.join(stagingDir,name),containsCredential:false})),
    temporaryHeaderCopy:{from:sourceHeader,to:stagedHeader,containsCredential:true,
      requiredPolicy:'CreateNew with private file DACL; compare in RAM; never log/copy to evidence'},
    cleanup:{alwaysRemoveHeaders:[stagedHeader,sourceHeader],order:'Remove staged copy before scoped source-header callback exits',
      privateArtifactsMayContainCredential:true},
    expectedArtifacts:{elf:path.join(outputDir,'sketch.ino.elf'),mergedBin:path.join(outputDir,'sketch.ino.merged.bin')},
    pinPolicy:{manifestFile,pinFile,writeInDryRun:false,onFailure:'preserve previous Local pin; never change HiveMQ pin',
      publishOnlyAfter:['compiler exit0','ELF/BIN verification','source integrity','both temporary headers removed','private manifest persisted']},
    executionGate:{implemented:false,filesystemPreflightPerformed:false,requiredBeforeExecution:[
      'Known-folder/realpath/owner/DACL and exclusive working-directory checks',
      'Verify actual CLI hash, core and libraries against declared pins',
      'Require Local-hook source; reject stale staging/output/manifest without overwriting',
      'Protect working dirs/config/logs/temp/cache/artifacts before credential exposure',
      'Provision/copy scoped header with cleanup on every failure; verify compiler can read it',
      'Capture raw diagnostics privately; emit sanitized metadata only',
      'Honor environment policy; shared installed core/libraries are inputs, never install/update here']}
  });
}

function parseDryRunArgs(args){
  if(!Array.isArray(args)||args.some(a=>typeof a!=='string'))throw Error('Invalid dry-run arguments');
  let dry=false,buildId;
  for(let i=0;i<args.length;i++){
    if(args[i]==='--dry-run'&&!dry)dry=true;
    else if(args[i]==='--build-id'&&buildId===undefined)buildId=args[++i];
    else throw Error('Only explicit dry-run and one build ID are supported');
  }
  if(!dry||buildId===undefined)throw Error('Explicit dry-run and one build ID are required');
  resolveLocalFirmwarePaths(buildId);
  return buildId;
}
if(require.main===module){
  try{process.stdout.write(JSON.stringify(planLocalCompile(parseDryRunArgs(process.argv.slice(2))),null,2)+'\n');}
  catch{process.stderr.write('Local compile dry-run rejected (details omitted)\n');process.exitCode=1;}
}
module.exports={planLocalCompile,parseDryRunArgs};
