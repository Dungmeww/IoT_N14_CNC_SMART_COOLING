const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert; Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:os để sử dụng os.
const {hash,classifyBundle,preparePreview}=require('../scripts/preview-policy.cjs'); // Nạp ../scripts/preview-policy.cjs để sử dụng hash, classifyBundle, preparePreview.
const root=path.resolve(__dirname,'..'),cfg=require('../config.json'),recorded=require('../cloud-final.json'); // Khai báo thư mục gốc để lưu kết quả path.resolve; Nạp ../config.json cho cấu hình; Nạp ../cloud-final.json cho recorded.
const manifest=require('../reference/cloud-baselines/manifest.json'); // Nạp ../reference/cloud-baselines/manifest.json để sử dụng manifest.
const files=['sketch.ino','diagram.json','libraries.txt'].map(name=>({name,content:fs.readFileSync(path.join(root,'reference/cloud-baselines/reviewed-comments-20261127',name),'utf8')})); // Khai báo danh sách tệp để lưu kết quả .map.
const local=files.map(({name})=>({name,content:fs.readFileSync(path.join(root,'firmware',name),'utf8')})); // Khai báo local để lưu kết quả files.map.
const classify=extra=>classifyBundle({projectUrl:cfg.projectUrl,expectedUrl:cfg.projectUrl,files,local,recorded,reviewed:manifest.entries,...extra}); // Khai báo classify để lưu hàm xử lý.
test('actual downloaded Cloud bundle is reviewed and all three hashes are pinned',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 assert.equal(classify(),'reviewed-comments-20261127'); // Xác nhận kết quả classify bằng chuỗi "reviewed-comments-20261127".
 for(const file of files)assert.equal(hash(file.content),manifest.entries[0].files.find(f=>f.name===file.name).sha256); // Duyệt từng mục trong danh sách tệp để xử lý độc lập.
 assert.notEqual(hash(files[0].content),recorded.sourceFiles[0].sha256); // Xác nhận hai giá trị khác nhau.
 assert.equal(classify({files:recorded.sourceFiles}),'recorded-cloud');assert.equal(classify({files:local}),'local-firmware'); // Xác nhận kết quả classify bằng chuỗi "recorded-cloud".
 assert.equal(classify({files:[...files].reverse()}),'reviewed-comments-20261127'); // Xác nhận kết quả classify bằng chuỗi "reviewed-comments-20261127".
}); // Kết thúc bài kiểm thử.
test('unknown code, changed wiring, URL and file inventory fail closed',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const changed=files.map(f=>({...f}));changed[0].content+='\nvoid unreviewedChange(){}';assert.throws(()=>classify({files:changed}),/Unreviewed/); // Khai báo changed để lưu kết quả files.map.
 const mixed=local.map(f=>({...f}));mixed[1].content+=' ';assert.throws(()=>classify({files:mixed}),/Unreviewed/,'matching sketch does not approve changed wiring'); // Khai báo mixed để lưu kết quả local.map.
 assert.throws(()=>classify({projectUrl:'https://wokwi.com/projects/123'}),/URL/); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
 assert.throws(()=>classify({files:files.slice(0,2)}),/inventory/); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
 assert.throws(()=>classify({files:[files[0],files[0],files[2]]}),/inventory/); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
}); // Kết thúc bài kiểm thử.
test('preflight archives Cloud before edits and rejects corrupted reviewed snapshots',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'cnc-preview-')); // Khai báo temp để lưu kết quả fs.mkdtempSync.
 try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  fs.cpSync(path.join(root,'reference/cloud-baselines'),path.join(temp,'reference/cloud-baselines'),{recursive:true}); // Gọi fs.cpSync để tiếp tục bước xử lý.
  fs.cpSync(path.join(root,'firmware'),path.join(temp,'firmware'),{recursive:true}); // Gọi fs.cpSync để tiếp tục bước xử lý.
  for(const name of ['config.json','cloud-final.json'])fs.copyFileSync(path.join(root,name),path.join(temp,name)); // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
  const approve=preparePreview({root:temp,projectUrl:cfg.projectUrl});const p=approve(files); // Khai báo approve để lưu kết quả preparePreview.
  assert.equal(p.approvedBy,'reviewed-comments-20261127');assert.equal(p.savedToCloud,false); // Xác nhận approvedBy bằng chuỗi "reviewed-comments-20261127".
  for(const f of files)assert.equal(fs.readFileSync(path.join(p.backup,f.name),'utf8'),f.content); // Duyệt từng mục trong danh sách tệp để xử lý độc lập.
  fs.appendFileSync(path.join(temp,'reference/cloud-baselines/reviewed-comments-20261127/sketch.ino'),'corrupted'); // Gọi fs.appendFileSync để tiếp tục bước xử lý.
  assert.throws(()=>approve(files),/checksum failed/); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
 }finally{const resolved=path.resolve(temp);assert.equal(path.dirname(resolved),path.resolve(os.tmpdir()));assert.ok(path.basename(resolved).startsWith('cnc-preview-'));fs.rmSync(resolved,{recursive:true,force:true});} // Khai báo resolved để lưu kết quả path.resolve.
}); // Kết thúc bài kiểm thử.
