// Record a Cloud URL only after the independent, no-injection acceptance passed.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),workspace=path.dirname(root);
const receipt=JSON.parse(fs.readFileSync(path.join(root,'cloud-final.json'),'utf8'));
const test=JSON.parse(fs.readFileSync(path.join(root,'evidence/latest-cloud-final.json'),'utf8'));
const cfg=JSON.parse(fs.readFileSync(path.join(root,'config.json'),'utf8'));
assert.equal(test.result,'PASS');assert.equal(test.projectUrl,receipt.projectUrl);assert.equal(receipt.projectUrl,cfg.finalProjectUrl);
const normalized=files=>files.map(({name,sha256})=>({name,sha256}));
assert.deepEqual(normalized(test.firstCloudRead),normalized(receipt.sourceFiles));
assert.deepEqual(normalized(test.reopenedCloudRead),normalized(receipt.sourceFiles));
for(const file of receipt.sourceFiles)assert.equal(createHash('sha256').update(fs.readFileSync(path.join(root,'firmware',file.name))).digest('hex'),file.sha256);
const backup=path.join(root,receipt.backup);assert.ok(fs.existsSync(backup));
const final={...receipt,verification:'PASS',closedAndReopenedFromCloud:true,independentBrowser:true,verifiedAt:test.ended,cloudTest:{checks:test.checks.length,mqttMessages:test.messages.length,evidence:'evidence/latest-cloud-final.json',directory:test.directory},backupSha256:createHash('sha256').update(fs.readFileSync(backup)).digest('hex')};
fs.writeFileSync(path.join(root,'cloud-final.json'),JSON.stringify(final,null,2)+'\n');
cfg.finalProjectUrl=final.projectUrl;fs.writeFileSync(path.join(root,'config.json'),JSON.stringify(cfg,null,2)+'\n');
function banner(file,prefix){
 let text=fs.readFileSync(file,'utf8');
 const block=`<!-- WOKWI_FINAL -->\n**Wokwi FINAL đã lưu và kiểm tra từ Cloud:** [${final.title}](${final.projectUrl}). Mở trực tiếp và nhấn Start; không cần launcher nạp source. Ba file khớp SHA256 với firmware đã PASS, Cloud test ${test.checks.length}/${test.checks.length} PASS với ${test.messages.length} MQTT messages. [Bằng chứng](${prefix}evidence/latest-cloud-final.json) · [ZIP sao lưu](${prefix}${receipt.backup}) · [Thông tin phiên bản](${prefix}cloud-final.json).\n<!-- /WOKWI_FINAL -->`;
 if(text.includes('<!-- WOKWI_FINAL -->'))text=text.replace(/<!-- WOKWI_FINAL -->[\s\S]*?<!-- \/WOKWI_FINAL -->/,block);
 else {const at=text.indexOf('\n');text=text.slice(0,at+1)+'\n'+block+'\n'+text.slice(at+1);}
 fs.writeFileSync(file,text,'utf8');
}
banner(path.join(workspace,'README.md'),'wokwi-cooling/');banner(path.join(root,'README.md'),'');
console.log(JSON.stringify(final,null,2));
