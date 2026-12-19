// Record a Cloud URL only after the independent, no-injection acceptance passed.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:assert/strict để sử dụng assert; Nạp node:crypto để sử dụng createHash.
const root=path.resolve(__dirname,'..'),workspace=path.dirname(root); // Khai báo thư mục gốc để lưu kết quả path.resolve; Khai báo workspace để lưu kết quả path.dirname.
const receipt=JSON.parse(fs.readFileSync(path.join(root,'cloud-final.json'),'utf8')); // Khai báo receipt để lưu kết quả JSON.parse.
const test=JSON.parse(fs.readFileSync(path.join(root,'evidence/latest-cloud-final.json'),'utf8')); // Khai báo test để lưu kết quả JSON.parse.
const cfg=JSON.parse(fs.readFileSync(path.join(root,'config.json'),'utf8')); // Khai báo cấu hình để lưu kết quả JSON.parse.
assert.equal(test.result,'PASS');assert.equal(test.projectUrl,receipt.projectUrl);assert.equal(receipt.projectUrl,cfg.finalProjectUrl); // Xác nhận kết quả xử lý bằng chuỗi "PASS".
const normalized=files=>files.map(({name,sha256})=>({name,sha256})); // Khai báo normalized để lưu hàm xử lý.
assert.deepEqual(normalized(test.firstCloudRead),normalized(receipt.sourceFiles)); // Đối chiếu toàn bộ cấu trúc kết quả normalized với kết quả normalized.
assert.deepEqual(normalized(test.reopenedCloudRead),normalized(receipt.sourceFiles)); // Đối chiếu toàn bộ cấu trúc kết quả normalized với kết quả normalized.
for(const file of receipt.sourceFiles)assert.equal(createHash('sha256').update(fs.readFileSync(path.join(root,'firmware',file.name))).digest('hex'),file.sha256); // Duyệt từng mục trong sourceFiles để xử lý độc lập.
const backup=path.join(root,receipt.backup);assert.ok(fs.existsSync(backup)); // Khai báo backup để lưu kết quả path.join.
const final={...receipt,verification:'PASS',closedAndReopenedFromCloud:true,independentBrowser:true,verifiedAt:test.ended,cloudTest:{checks:test.checks.length,mqttMessages:test.messages.length,evidence:'evidence/latest-cloud-final.json',directory:test.directory},backupSha256:createHash('sha256').update(fs.readFileSync(backup)).digest('hex')}; // Khai báo final để lưu đối tượng dữ liệu.
fs.writeFileSync(path.join(root,'cloud-final.json'),JSON.stringify(final,null,2)+'\n'); // Ghi dữ liệu vào tệp đã chọn.
cfg.finalProjectUrl=final.projectUrl;fs.writeFileSync(path.join(root,'config.json'),JSON.stringify(cfg,null,2)+'\n'); // Cập nhật finalProjectUrl bằng projectUrl.
function banner(file,prefix){ // Hàm banner: xử lý banner trong mô-đun hiện tại.
 if(!fs.existsSync(file))return; // Bỏ qua cập nhật tài liệu khi bản tải từ Git không có README.
 let text=fs.readFileSync(file,'utf8'); // Khai báo nội dung văn bản để lưu kết quả fs.readFileSync.
 const block=`<!-- WOKWI_FINAL -->\n**Wokwi FINAL đã lưu và kiểm tra từ Cloud:** [${final.title}](${final.projectUrl}). Mở trực tiếp và nhấn Start; không cần launcher nạp source. Ba file khớp SHA256 với firmware đã PASS, Cloud test ${test.checks.length}/${test.checks.length} PASS với ${test.messages.length} MQTT messages. [Bằng chứng](${prefix}evidence/latest-cloud-final.json) · [ZIP sao lưu](${prefix}${receipt.backup}) · [Thông tin phiên bản](${prefix}cloud-final.json).\n<!-- /WOKWI_FINAL -->`; // Khai báo block để lưu chuỗi có ghép dữ liệu.
 if(text.includes('<!-- WOKWI_FINAL -->'))text=text.replace(/<!-- WOKWI_FINAL -->[\s\S]*?<!-- \/WOKWI_FINAL -->/,block); // Chỉ xử lý nhánh này khi danh sách có chuỗi "<!-- WOKWI_FINAL -->".
 else {const at=text.indexOf('\n');text=text.slice(0,at+1)+'\n'+block+'\n'+text.slice(at+1);} // Khai báo at để lưu kết quả text.indexOf.
 fs.writeFileSync(file,text,'utf8'); // Ghi dữ liệu vào tệp đã chọn.
} // Kết thúc hàm banner.
banner(path.join(workspace,'README.md'),'wokwi-cooling/');banner(path.join(root,'README.md'),''); // Gọi banner để tiếp tục bước xử lý.
console.log(JSON.stringify(final,null,2)); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
