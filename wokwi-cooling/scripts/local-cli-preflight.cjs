'use strict';
// Reusable read-only gate. Fixed CLI, config, pins and four commands only.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawn,spawnSync}=require('node:child_process');
const {finished}=require('node:stream/promises');
const {isDeepStrictEqual}=require('node:util'),yaml=require('js-yaml');
const {planLocalCompile}=require('./compile-local-dry-run.cjs');
const {filterLocalCompileEnvironment}=require('./local-cli-environment.cjs');
const error=code=>Object.assign(Error('Local CLI preflight failed (details redacted)'),{code});
const norm=p=>path.resolve(p).toLowerCase();
const equalPath=(a,b)=>typeof a==='string'&&path.isAbsolute(a)&&norm(a)===norm(b);
const version=v=>String(v).replace(/(\.0)+$/,'');
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const codes=new Set(['CLI_INPUT_REJECTED','CLI_PRIVATE_AUDIT_FAILED','CLI_HASH_MISMATCH','CLI_CONFIG_MISMATCH','CLI_VERSION_MISMATCH',
  'CLI_EFFECTIVE_CONFIG_MISMATCH','CLI_CORE_PIN_MISMATCH','CLI_LIBRARY_PIN_MISMATCH','CLI_READ_FAILED','CLI_INPUTS_CHANGED']);

function audit(plan){
  const executable=path.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe');
  const r=spawnSync(executable,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',
    path.join(__dirname,'local-cli-preflight-audit.ps1')],{windowsHide:true,stdio:['pipe','pipe','pipe'],timeout:20000,maxBuffer:65536,
    input:JSON.stringify({schemaVersion:1,buildId:plan.buildId,expectedRoot:plan.paths.privateRoot})});
  if(r.error||r.status!==0||r.stderr.length)throw error('CLI_PRIVATE_AUDIT_FAILED');
  try{
    const result=JSON.parse(r.stdout.toString()),expected=[plan.paths.configFile,plan.paths.compileLog,plan.cliConfigPreview.logging.file];
    if(result.status!=='LOCAL_PREFLIGHT_AUDIT_PASS'||result.files.length!==3||result.files.some((f,i)=>f.path!==expected[i]||!f.protected||!f.permissions_verified))throw error('CLI_PRIVATE_AUDIT_FAILED');
    return result.files;
  }catch{throw error('CLI_PRIVATE_AUDIT_FAILED');}
}
function inputs(plan){
  const rows=[];
  function walk(dir){
    for(const name of fs.readdirSync(dir).sort()){
      const p=path.join(dir,name),s=fs.lstatSync(p,{bigint:true});
      rows.push([p,s.isDirectory()?'dir':s.isSymbolicLink()?'link':'file',String(s.size),String(s.mtimeNs)]);
      if(s.isDirectory()&&!s.isSymbolicLink())walk(p);
    }
  }
  for(const p of [plan.cliConfigPreview.directories.data,plan.cliConfigPreview.directories.user])walk(p);
  const indexes=['inventory.yaml','library_index.json','library_index.json.sig','package_esp32_index.json','package_index.json','package_index.json.sig']
    .map(name=>hash(path.join(plan.cliConfigPreview.directories.data,name)));
  return {entries:rows.length,digest:crypto.createHash('sha256').update(JSON.stringify([rows,indexes])).digest('hex')};
}
async function readCommand(plan,env,args,commands){
  const entry={command:args.join(' '),exitCode:null};commands.push(entry);
  const file=plan.paths.compileLog;
  if(fs.lstatSync(file).isSymbolicLink()||norm(fs.realpathSync.native(file))!==norm(file))throw error('CLI_PRIVATE_AUDIT_FAILED');
  const fd=fs.openSync(file,'r+');
  let log,done,child,timer,failed=false,buffers=[],length=0,data;
  try{
    if(!fs.fstatSync(fd).isFile())throw error('CLI_PRIVATE_AUDIT_FAILED');
    log=fs.createWriteStream(file,{fd,autoClose:false,start:fs.fstatSync(fd).size});
    done=finished(log);done.catch(()=>{});log.on('error',()=>{failed=true;child?.kill();});
    child=spawn(plan.toolchain.cli,['--config-file',plan.paths.configFile,...args],
      {cwd:plan.paths.stagingDir,env,shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});
    child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false});
    child.stdout.on('data',b=>{length+=b.length;if(length>4*1024*1024){failed=true;child.kill();}else buffers.push(Buffer.from(b));});
    timer=setTimeout(()=>{failed=true;child.kill();},30000);
    entry.exitCode=await new Promise(resolve=>{child.on('error',()=>{failed=true;});child.on('close',resolve);});
    if(failed||entry.exitCode!==0)throw error('CLI_READ_FAILED');
    const raw=Buffer.concat(buffers);
    try{data=JSON.parse(raw.toString('utf8'));}finally{raw.fill(0);}
  }catch{failed=true;}
  finally{
    clearTimeout(timer);if(log){log.end();try{await done;}catch{failed=true;}}
    try{fs.fsyncSync(fd);}catch{failed=true;}finally{fs.closeSync(fd);}
    buffers.forEach(b=>b.fill(0));buffers=[];
  }
  if(failed)throw error('CLI_READ_FAILED');return data;
}

async function preflightLocalCli(buildId,parent=process.env,...extra){
  let before,plan,result,failure;
  try{
    if(extra.length||process.platform!=='win32')throw error('CLI_INPUT_REJECTED');
    plan=planLocalCompile(buildId);
    const env=filterLocalCompileEnvironment(buildId,parent),files=audit(plan);
    if(hash(plan.toolchain.cli)!==plan.toolchain.expectedSha256)throw error('CLI_HASH_MISMATCH');
    let cfg;
    try{cfg=yaml.load(fs.readFileSync(plan.paths.configFile,'utf8'),{schema:yaml.JSON_SCHEMA,onWarning(){throw error('CLI_CONFIG_MISMATCH');}});}
    catch{throw error('CLI_CONFIG_MISMATCH');}
    if(!isDeepStrictEqual(cfg,plan.cliConfigPreview))throw error('CLI_CONFIG_MISMATCH');
    // Existing indexes are required: never fall into CLI first-run index setup.
    before=inputs(plan);const commands=[];
    const v=await readCommand(plan,env,['version','--format','json'],commands);
    if(v.VersionString!==plan.toolchain.declaredVersion)throw error('CLI_VERSION_MISMATCH');
    const dump=await readCommand(plan,env,['config','dump','--format','json'],commands),c=dump.config,e=plan.cliConfigPreview;
    const fields={};
    for(const key of ['data','user','downloads'])fields['directories.'+key]=equalPath(c?.directories?.[key],e.directories[key]);
    fields['build_cache.path']=equalPath(c?.build_cache?.path,e.build_cache.path);
    fields['build_cache.extra_paths']=!!c?.build_cache&&Object.hasOwn(c.build_cache,'extra_paths')&&(c.build_cache.extra_paths===null||Array.isArray(c.build_cache.extra_paths)&&c.build_cache.extra_paths.length===0);
    fields['sketch.always_export_binaries']=c?.sketch?.always_export_binaries===false;
    fields['logging.file']=equalPath(c?.logging?.file,e.logging.file);fields['logging.level']=c?.logging?.level==='error';
    fields['updater.enable_notification']=c?.updater?.enable_notification===false;fields['metrics.enabled']=c?.metrics?.enabled===false;
    if(!Object.values(fields).every(Boolean))throw error('CLI_EFFECTIVE_CONFIG_MISMATCH');
    const core=await readCommand(plan,env,['core','list','--format','json'],commands);
    const platforms=Array.isArray(core.platforms)?core.platforms.filter(p=>p?.id==='esp32:esp32'):[];
    if(platforms.length!==1||platforms[0].installed_version!==plan.toolchain.core.split('@')[1])throw error('CLI_CORE_PIN_MISMATCH');
    const lib=await readCommand(plan,env,['lib','list','--format','json'],commands);
    const libraries=plan.toolchain.libraries.map(pin=>{
      const [name,wanted]=pin.split('@'),matches=Array.isArray(lib.installed_libraries)?lib.installed_libraries.filter(p=>p?.library?.name===name):[];
      return {pin,versionMatches:matches.length===1&&version(matches[0].library.version)===version(wanted),
        pathMatches:matches.length===1&&equalPath(matches[0].library.install_dir,path.join(e.directories.user,'libraries',name))};
    });
    if(!libraries.every(l=>l.versionMatches&&l.pathMatches))throw error('CLI_LIBRARY_PIN_MISMATCH');
    result={status:'LOCAL_CLI_PREFLIGHT_PASS',buildId,cliSha256:plan.toolchain.expectedSha256,cliVersion:plan.toolchain.declaredVersion,
      core:plan.toolchain.core,libraries,configFields:fields,privateFileAudit:files,commands,rawOutputForwarded:false,compilerCalled:false};
  }catch(e){failure=error(codes.has(e.code)?e.code:'CLI_READ_FAILED');}
  finally{
    if(before){
      try{const after=inputs(plan);if(before.digest!==after.digest)failure=error('CLI_INPUTS_CHANGED');else if(result)result.sharedInputs={entries:before.entries,unchanged:true,digest:before.digest};}
      catch{failure=error('CLI_INPUTS_CHANGED');}
    }
  }
  if(failure)throw failure;return Object.freeze(result);
}
module.exports={preflightLocalCli};
