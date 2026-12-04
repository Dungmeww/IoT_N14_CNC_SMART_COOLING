const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {hash,classifyBundle,preparePreview}=require('../scripts/preview-policy.cjs');
const root=path.resolve(__dirname,'..'),cfg=require('../config.json'),recorded=require('../cloud-final.json');
const manifest=require('../reference/cloud-baselines/manifest.json');
const files=['sketch.ino','diagram.json','libraries.txt'].map(name=>({name,content:fs.readFileSync(path.join(root,'reference/cloud-baselines/reviewed-comments-20261127',name),'utf8')}));
const local=files.map(({name})=>({name,content:fs.readFileSync(path.join(root,'firmware',name),'utf8')}));
const classify=extra=>classifyBundle({projectUrl:cfg.projectUrl,expectedUrl:cfg.projectUrl,files,local,recorded,reviewed:manifest.entries,...extra});
test('actual downloaded Cloud bundle is reviewed and all three hashes are pinned',()=>{
 assert.equal(classify(),'reviewed-comments-20261127');
 for(const file of files)assert.equal(hash(file.content),manifest.entries[0].files.find(f=>f.name===file.name).sha256);
 assert.notEqual(hash(files[0].content),recorded.sourceFiles[0].sha256);
 assert.equal(classify({files:recorded.sourceFiles}),'recorded-cloud');assert.equal(classify({files:local}),'local-firmware');
 assert.equal(classify({files:[...files].reverse()}),'reviewed-comments-20261127');
});
test('unknown code, changed wiring, URL and file inventory fail closed',()=>{
 const changed=files.map(f=>({...f}));changed[0].content+='\nvoid unreviewedChange(){}';assert.throws(()=>classify({files:changed}),/Unreviewed/);
 const mixed=local.map(f=>({...f}));mixed[1].content+=' ';assert.throws(()=>classify({files:mixed}),/Unreviewed/,'matching sketch does not approve changed wiring');
 assert.throws(()=>classify({projectUrl:'https://wokwi.com/projects/123'}),/URL/);
 assert.throws(()=>classify({files:files.slice(0,2)}),/inventory/);
 assert.throws(()=>classify({files:[files[0],files[0],files[2]]}),/inventory/);
});
test('preflight archives Cloud before edits and rejects corrupted reviewed snapshots',()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'cnc-preview-'));
 try{
  fs.cpSync(path.join(root,'reference/cloud-baselines'),path.join(temp,'reference/cloud-baselines'),{recursive:true});
  fs.cpSync(path.join(root,'firmware'),path.join(temp,'firmware'),{recursive:true});
  for(const name of ['config.json','cloud-final.json'])fs.copyFileSync(path.join(root,name),path.join(temp,name));
  const approve=preparePreview({root:temp,projectUrl:cfg.projectUrl});const p=approve(files);
  assert.equal(p.approvedBy,'reviewed-comments-20261127');assert.equal(p.savedToCloud,false);
  for(const f of files)assert.equal(fs.readFileSync(path.join(p.backup,f.name),'utf8'),f.content);
  fs.appendFileSync(path.join(temp,'reference/cloud-baselines/reviewed-comments-20261127/sketch.ino'),'corrupted');
  assert.throws(()=>approve(files),/checksum failed/);
 }finally{const resolved=path.resolve(temp);assert.equal(path.dirname(resolved),path.resolve(os.tmpdir()));assert.ok(path.basename(resolved).startsWith('cnc-preview-'));fs.rmSync(resolved,{recursive:true,force:true});}
});
