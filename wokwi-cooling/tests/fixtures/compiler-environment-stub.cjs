'use strict';
// Fixed process fixture, never Arduino CLI. Optional header check stays in RAM.
const fs=require('node:fs'),path=require('node:path'),yaml=require('js-yaml');
const {isDeepStrictEqual}=require('node:util');
let phase='arguments';
try{
  const args=process.argv.slice(2),mode=args[1],headerRequired=args[2]==='--stub-header'&&args[3]==='required',cliArgs=args.slice(headerRequired?4:2);
  if(args[0]!=='--stub-mode'||!['success','failure'].includes(mode))throw Error();
  const stage=cliArgs.at(-1),build=path.dirname(stage),buildId=path.basename(build),project=path.resolve(__dirname,'../..');
  if(path.basename(stage)!=='sketch'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(buildId))throw Error();
  const expectedArgs=['--config-file',path.join(build,'arduino-cli.yaml'),'compile','--fqbn','esp32:esp32:esp32doit-devkit-v1',
    '--jobs','2','--warnings','default','--build-path',path.join(build,'build'),stage];
  if(!isDeepStrictEqual(cliArgs,expectedArgs))throw Error();
  phase='environment';
  const allow=['PATH','PATHEXT','SYSTEMROOT','WINDIR','COMSPEC','SYSTEMDRIVE','PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS',
    'HOMEDRIVE','HOMEPATH','LOGONSERVER','USERDOMAIN','USERNAME','USERPROFILE','TMP','TEMP','NODE_V8_COVERAGE'];
  const unexpectedKeys=Object.keys(process.env).filter(k=>!allow.includes(k.toUpperCase()));
  const envCheck={onlyAllowed:unexpectedKeys.length===0,tmpMatches:process.env.TMP===path.join(build,'temp'),tempMatches:process.env.TEMP===path.join(build,'temp'),coverageDisabled:process.env.NODE_V8_COVERAGE===''};
  const envOk=Object.values(envCheck).every(Boolean);
  if(!envOk){process.stderr.write('STUB_ENV_CHECK '+JSON.stringify({...envCheck,unexpectedKeys})+'\n');throw Error();}
  phase='configuration';
  const expectedConfig={directories:{data:path.join(project,'.tools/arduino-data'),user:path.join(project,'.tools/arduino-user'),downloads:path.join(build,'downloads')},
    build_cache:{path:path.join(build,'cache'),extra_paths:[]},sketch:{always_export_binaries:false},
    logging:{file:path.join(build,'logs/cli.log'),level:'error'},updater:{enable_notification:false},metrics:{enabled:false}};
  const cfg=yaml.load(fs.readFileSync(path.join(build,'arduino-cli.yaml'),'utf8'),{schema:yaml.JSON_SCHEMA});
  const configOk=isDeepStrictEqual(cfg,expectedConfig);
  if(!configOk)throw Error();
  phase='header_guard';
  let headersMatch=false;
  if(headerRequired){
    let source,staged;
    try{
      source=fs.readFileSync(path.join(build,'firmware/mqtt_private.h'));
      staged=fs.readFileSync(path.join(stage,'mqtt_private.h'));
      const prefix=Buffer.from('#pragma once\n#define CNC_MQTT_USERNAME "cnc_esp32"\n#define CNC_MQTT_PASSWORD "'),suffix=Buffer.from('"\n');
      headersMatch=source.length===prefix.length+44+suffix.length&&source.equals(staged)&&
        source.subarray(0,prefix.length).equals(prefix)&&source.subarray(-suffix.length).equals(suffix)&&
        source[prefix.length+43]===61&&source.subarray(prefix.length,prefix.length+43).every(b=>b>=65&&b<=90||b>=97&&b<=122||b>=48&&b<=57||b===43||b===47);
      if(!headersMatch)throw Error();
    }finally{source?.fill(0);staged?.fill(0);}
  }else if(fs.existsSync(path.join(build,'firmware/mqtt_private.h'))||fs.existsSync(path.join(stage,'mqtt_private.h')))throw Error();
  process.stdout.write('STUB_STDOUT_PRIVATE_ONLY_v1\n');
  process.stderr.write('STUB_STDERR_PRIVATE_ONLY_v1\n');
  process.stdout.write('STUB_CHECKS '+JSON.stringify({envOk,configOk,headersAbsent:!headerRequired,headersMatch,headerBuffersWiped:headerRequired,compilerCalled:false})+'\n');
  process.exitCode=mode==='failure'?7:0;
}catch{
  process.stderr.write('STUB_CONFIGURATION_REJECTED_PRIVATE_ONLY\nSTUB_REJECT_PHASE '+phase+'\n');process.exitCode=90;
}
