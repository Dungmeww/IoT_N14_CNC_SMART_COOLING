const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'); // Nạp node:test để sử dụng test; Nạp node:assert/strict để sử dụng assert; Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path.
const {parse,compileScript,compileTemplate}=require('@vue/compiler-sfc'); // Nạp @vue/compiler-sfc để sử dụng parse, compileScript, compileTemplate.
const source=fs.readFileSync(path.join(__dirname,'../node-red/dashboard.vue'),'utf8'); // Khai báo mã nguồn hoặc nguồn dữ liệu để lưu kết quả fs.readFileSync.
const parsed=parse(source);if(parsed.errors.length)throw Error(String(parsed.errors)); // Khai báo parsed để lưu kết quả phân tích dữ liệu đầu vào.
const options=new Function(parsed.descriptor.script.content.replace('export default','return'))(); // Khai báo tùy chọn xử lý để lưu kết quả hàm xử lý.
test('connected MQTT does not label offline or invalid device data as waiting',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 const label=(connection,broker=true)=>options.computed.statusText.call({v:{connection,broker}}); // Khai báo label để lưu hàm xử lý.
 assert.equal(label('DEVICE_OFFLINE'),'THIẾT BỊ OFFLINE');assert.equal(label('STALE'),'DỮ LIỆU CŨ'); // Xác nhận kết quả label bằng chuỗi "THIẾT BỊ OFFLINE".
 assert.equal(label('INVALID_DATA'),'DỮ LIỆU KHÔNG HỢP LỆ');assert.equal(label('BROKER_OFFLINE',false),'MQTT OFFLINE'); // Xác nhận kết quả label bằng chuỗi "DỮ LIỆU KHÔNG HỢP LỆ".
 assert.equal(label('WAITING_DATA'),'CHỜ TELEMETRY'); // Xác nhận kết quả label bằng chuỗi "CHỜ TELEMETRY".
 // The last view may still say ONLINE when the browser stops receiving updates.
 assert.equal(label('ONLINE'),'DỮ LIỆU CŨ'); // Xác nhận kết quả label bằng chuỗi "DỮ LIỆU CŨ".
}); // Kết thúc bài kiểm thử.
test('unchanged dashboard layout and updated script/template compile',()=>{ // Khai báo bài kiểm thử và các điều kiện phải đạt.
 compileScript(parsed.descriptor,{id:'cnc-status'}); // Gọi compileScript để tiếp tục bước xử lý.
 const built=compileTemplate({id:'cnc-status',source:parsed.descriptor.template.content,filename:'dashboard.vue'}); // Khai báo built để lưu kết quả compileTemplate.
 assert.deepEqual(built.errors,[]); // Đối chiếu toàn bộ cấu trúc errors với danh sách 0 mục.
 for(const id of ['temperature','pwm-raw','boost','boost60','load-name','heat-watts','control-source-select'])assert.ok(source.includes('data-testid="'+id+'"')); // Kiểm đủ các phần tử số đo và điều khiển của Monitor hiện tại, gồm tên tải và công suất nhiệt.
}); // Kết thúc bài kiểm thử.
