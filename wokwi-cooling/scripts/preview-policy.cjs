// Explicitly reviewed Cloud bundles. Unknown changes still fail closed.
const fs=require('node:fs'),path=require('node:path'),{createHash,randomUUID}=require('node:crypto');
const names=['sketch.ino','diagram.json','libraries.txt'];
const hash=value=>createHash('sha256').update(value).digest('hex');
function signatures(files){
 if(files.length!==names.length||new Set(files.map(f=>f.name)).size!==names.length||files.some(f=>!names.includes(f.name)))throw Error('Unexpected Wokwi source file inventory');
 return Object.fromEntries(names.map(name=>{const file=files.find(f=>f.name===name);const sha=typeof file.content==='string'?hash(file.content):file.sha256;if(!/^[a-f0-9]{64}$/.test(sha||''))throw Error('Invalid source checksum: '+name);return [name,sha];}));
}
function sameBundle(a,b){const x=signatures(a),y=signatures(b);return names.every(n=>x[n]===y[n]);}
function classifyBundle({projectUrl,expectedUrl,files,local,recorded,reviewed=[]}){
 if(projectUrl!==expectedUrl)throw Error('Unexpected Wokwi project URL; refusing preview edits');
 // Every file participates. Matching sketch alone cannot approve changed wiring.
 if(recorded.projectUrl===expectedUrl&&sameBundle(files,recorded.sourceFiles))return 'recorded-cloud';
 if(sameBundle(files,local))return 'local-firmware';
 for(const entry of reviewed)if(entry.projectUrl===expectedUrl&&sameBundle(files,entry.files))return entry.id;
 throw Error('Unreviewed Wokwi Cloud changes; source snapshot saved for diff. Refusing unsaved preview edits.');
}
function preparePreview({root,projectUrl}){
 return files=>{
  const cfg=JSON.parse(fs.readFileSync(path.join(root,'config.json'),'utf8'));
  const id='preview-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,8);
  const backup=path.join(root,'backups',id);fs.mkdirSync(backup,{recursive:true});
  const actual=signatures(files);
  for(const name of names){const f=files.find(f=>f.name===name);if(typeof f.content!=='string')throw Error('Cloud content required for backup');fs.writeFileSync(path.join(backup,name),f.content);}
  const local=names.map(name=>({name,sha256:hash(fs.readFileSync(path.join(root,'firmware',name)))}));
  const report={at:new Date().toISOString(),projectUrl,backup,cloud:actual,local:signatures(local),savedToCloud:false};
  try{
   const recorded=JSON.parse(fs.readFileSync(path.join(root,'cloud-final.json'),'utf8'));
   const manifest=JSON.parse(fs.readFileSync(path.join(root,'reference/cloud-baselines/manifest.json'),'utf8'));
   const reviewed=manifest.entries.map(entry=>{
    if(!/^[a-z0-9-]+$/.test(entry.id))throw Error('Invalid reviewed snapshot ID');
    const snapshot=names.map(name=>({name,sha256:hash(fs.readFileSync(path.join(root,'reference/cloud-baselines',entry.id,name)))}));
    if(!sameBundle(snapshot,entry.files))throw Error('Reviewed snapshot checksum failed: '+entry.id);
    return entry;
   });
   report.approvedBy=classifyBundle({projectUrl,expectedUrl:cfg.projectUrl,files,local,recorded,reviewed});report.result='APPROVED_UNSAVED_LOCAL_PREVIEW';
  }catch(e){report.result='REJECTED';report.error=e.message;fs.writeFileSync(path.join(backup,'preflight.json'),JSON.stringify(report,null,2));throw Error(e.message+' Backup: '+backup);}
  fs.writeFileSync(path.join(backup,'preflight.json'),JSON.stringify(report,null,2));
  return report;
 };
}
module.exports={hash,signatures,sameBundle,classifyBundle,preparePreview};
