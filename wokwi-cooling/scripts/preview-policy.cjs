// Explicitly reviewed Cloud bundles. Unknown changes still fail closed.
const fs=require('node:fs'),path=require('node:path'),{createHash,randomUUID}=require('node:crypto'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:crypto để sử dụng createHash, randomUUID.
const names=['sketch.ino','diagram.json','libraries.txt']; // Khai báo names để lưu danh sách 3 mục.
const hash=value=>createHash('sha256').update(value).digest('hex'); // Hàm hash: tính SHA-256 của tệp để đối chiếu tính toàn vẹn.
function signatures(files){ // Hàm signatures: xử lý signatures trong mô-đun hiện tại.
 if(files.length!==names.length||new Set(files.map(f=>f.name)).size!==names.length||files.some(f=>!names.includes(f.name)))throw Error('Unexpected Wokwi source file inventory'); // Chỉ xử lý nhánh này khi độ dài dữ liệu khác độ dài dữ liệu hoặc size khác độ dài dữ liệu hoặc kết quả files.some.
 return Object.fromEntries(names.map(name=>{const file=files.find(f=>f.name===name);const sha=typeof file.content==='string'?hash(file.content):file.sha256;if(!/^[a-f0-9]{64}$/.test(sha||''))throw Error('Invalid source checksum: '+name);return [name,sha];})); // Trả về kết quả Object.fromEntries cho nơi gọi.
} // Kết thúc hàm signatures.
function sameBundle(a,b){const x=signatures(a),y=signatures(b);return names.every(n=>x[n]===y[n]);} // Hàm sameBundle: xử lý sameBundle trong mô-đun hiện tại.
function classifyBundle({projectUrl,expectedUrl,files,local,recorded,reviewed=[]}){ // Hàm classifyBundle: xử lý classifyBundle trong mô-đun hiện tại.
 if(projectUrl!==expectedUrl)throw Error('Unexpected Wokwi project URL; refusing preview edits'); // Chỉ xử lý nhánh này khi projectUrl khác expectedUrl.
 // Every file participates. Matching sketch alone cannot approve changed wiring.
 if(recorded.projectUrl===expectedUrl&&sameBundle(files,recorded.sourceFiles))return 'recorded-cloud'; // Chỉ xử lý nhánh này khi projectUrl bằng expectedUrl và kết quả sameBundle.
 if(sameBundle(files,local))return 'local-firmware'; // Chỉ xử lý nhánh này khi kết quả sameBundle.
 for(const entry of reviewed)if(entry.projectUrl===expectedUrl&&sameBundle(files,entry.files))return entry.id; // Duyệt từng mục trong reviewed để xử lý độc lập.
 throw Error('Unreviewed Wokwi Cloud changes; source snapshot saved for diff. Refusing unsaved preview edits.'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
} // Kết thúc hàm classifyBundle.
function preparePreview({root,projectUrl}){ // Hàm preparePreview: xử lý preparePreview trong mô-đun hiện tại.
 return files=>{ // Trả về hàm xử lý cho nơi gọi.
  const cfg=JSON.parse(fs.readFileSync(path.join(root,'config.json'),'utf8')); // Khai báo cấu hình để lưu kết quả JSON.parse.
  const id='preview-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,8); // Khai báo mã nhận diện để lưu chuỗi "preview-" cộng kết quả .replace cộng chuỗi "-" cộng kết quả .slice.
  const backup=path.join(root,'backups',id);fs.mkdirSync(backup,{recursive:true}); // Khai báo backup để lưu kết quả path.join.
  const actual=signatures(files); // Khai báo kết quả thực nhận để lưu kết quả signatures.
  for(const name of names){const f=files.find(f=>f.name===name);if(typeof f.content!=='string')throw Error('Cloud content required for backup');fs.writeFileSync(path.join(backup,name),f.content);} // Duyệt từng mục trong names để xử lý độc lập.
  const local=names.map(name=>({name,sha256:hash(fs.readFileSync(path.join(root,'firmware',name)))})); // Khai báo local để lưu kết quả names.map.
  const report={at:new Date().toISOString(),projectUrl,backup,cloud:actual,local:signatures(local),savedToCloud:false}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
  try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
   const recorded=JSON.parse(fs.readFileSync(path.join(root,'cloud-final.json'),'utf8')); // Khai báo recorded để lưu kết quả JSON.parse.
   const manifest=JSON.parse(fs.readFileSync(path.join(root,'reference/cloud-baselines/manifest.json'),'utf8')); // Khai báo bản kê hash để lưu kết quả JSON.parse.
   const reviewed=manifest.entries.map(entry=>{ // Khai báo reviewed để lưu kết quả manifest.entries.map.
    if(!/^[a-z0-9-]+$/.test(entry.id))throw Error('Invalid reviewed snapshot ID'); // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả /^[a-z0-9-]+$/.test.
    const snapshot=names.map(name=>({name,sha256:hash(fs.readFileSync(path.join(root,'reference/cloud-baselines',entry.id,name)))})); // Khai báo snapshot để lưu kết quả names.map.
    if(!sameBundle(snapshot,entry.files))throw Error('Reviewed snapshot checksum failed: '+entry.id); // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả sameBundle.
    return entry; // Trả về entry cho nơi gọi.
   }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
   report.approvedBy=classifyBundle({projectUrl,expectedUrl:cfg.projectUrl,files,local,recorded,reviewed});report.result='APPROVED_UNSAVED_LOCAL_PREVIEW'; // Cập nhật approvedBy bằng kết quả classifyBundle.
  }catch(e){report.result='REJECTED';report.error=e.message;fs.writeFileSync(path.join(backup,'preflight.json'),JSON.stringify(report,null,2));throw Error(e.message+' Backup: '+backup);} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  fs.writeFileSync(path.join(backup,'preflight.json'),JSON.stringify(report,null,2)); // Ghi dữ liệu vào tệp đã chọn.
  return report; // Trả về báo cáo kiểm tra cho nơi gọi.
 }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc hàm preparePreview.
module.exports={hash,signatures,sameBundle,classifyBundle,preparePreview}; // Cập nhật exports bằng đối tượng dữ liệu.
