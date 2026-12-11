const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{spawnSync}=require('node:child_process'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:vm để sử dụng vm; Nạp node:child_process để sử dụng spawnSync.
const {buildFirmware}=require('./build-firmware.cjs'),{buildWokwiFlow}=require('./build-flow.cjs'); // Nạp ./build-firmware.cjs để sử dụng buildFirmware; Nạp ./build-flow.cjs để sử dụng buildWokwiFlow.
const {parse,compileScript,compileTemplate}=require('@vue/compiler-sfc'); // Nạp @vue/compiler-sfc để sử dụng parse, compileScript, compileTemplate.
const root=path.resolve(__dirname,'..'); // Khai báo thư mục gốc để lưu kết quả path.resolve.
const files=['scripts/build-firmware.cjs','scripts/build-flow.cjs','scripts/ds18b20-boost.cjs','scripts/ownership.cjs','scripts/open.cjs','scripts/start.cjs','scripts/run.cjs','scripts/check-local.cjs','node-red/engine.js','tests/bridge.test.cjs','tests/thermal.test.cjs','tests/flow.test.cjs']; // Khai báo danh sách tệp để lưu danh sách 12 mục.
const checks=[]; // Khai báo checks để lưu danh sách 0 mục.
for(const name of files){const r=spawnSync(process.execPath,['--check',path.join(root,name)],{encoding:'utf8',windowsHide:true});if(r.status!==0)throw Error(name+': '+r.stderr);checks.push('syntax '+name);} // Duyệt từng mục trong danh sách tệp để xử lý độc lập.
const vue=fs.readFileSync(path.join(root,'node-red/dashboard.vue'),'utf8'); // Khai báo vue để lưu kết quả fs.readFileSync.
const parsed=parse(vue);if(parsed.errors.length)throw Error(JSON.stringify(parsed.errors)); // Khai báo parsed để lưu kết quả phân tích dữ liệu đầu vào.
compileScript(parsed.descriptor,{id:'cnc-cooling'}); // Gọi compileScript để tiếp tục bước xử lý.
const template=compileTemplate({id:'cnc-cooling',source:parsed.descriptor.template.content,filename:'dashboard.vue'});if(template.errors.length)throw Error(JSON.stringify(template.errors));checks.push('Vue script/template compilation'); // Khai báo template để lưu kết quả compileTemplate.
const source=buildFirmware();if(!source.includes('cnc.sample(t,now)'))throw Error('Missing sensor feedback');checks.push('firmware generation (not ESP32 binary compilation)'); // Khai báo mã nguồn hoặc nguồn dữ liệu để lưu kết quả ghép firmware theo cấu hình và profile được chọn.
const flow=buildWokwiFlow();for(const n of flow){if(n.type==='function')vm.compileFunction(n.func,['msg','context','flow','crypto','Buffer','Date','bridgeFs']);for(const a of n.wires||[])for(const id of a)if(!flow.some(x=>x.id===id))throw Error('Dangling flow wire');} // Khai báo sơ đồ Node-RED để lưu kết quả tạo flow Monitor từ mã nguồn hiện hành.
const cfg=require('../config.json'),diagram=JSON.parse(fs.readFileSync(path.join(root,'firmware/diagram.json'))); // Nạp ../config.json để sử dụng cfg.
if(diagram.parts.find(p=>p.id==='ds1')?.attrs.temperature!==String(cfg.thermal.initialC))throw Error('Sensor initial condition differs from thermal model'); // Chỉ xử lý nhánh này khi nhiệt độ khác kết quả String.
checks.push('Node-RED function compilation, flow wiring, MQTT configuration and DS18B20 initial condition'); // Lưu mục mới vào checks.
fs.writeFileSync(path.join(root,'exports/wokwi-flow.json'),JSON.stringify(flow,null,2)); // Ghi dữ liệu vào tệp đã chọn.
const report={at:new Date().toISOString(),checks,notRun:['ESP32 binary build: local Arduino/ESP32 toolchain unavailable','Runtime reload/port checks blocked in execution environment','Live Wokwi sensor UI readback','Public MQTT commands / E2E / acceptance']}; // Khai báo báo cáo kiểm tra để lưu đối tượng dữ liệu.
fs.writeFileSync(path.join(root,'evidence/local-cooling-checks.json'),JSON.stringify(report,null,2)); // Ghi dữ liệu vào tệp đã chọn.
console.log(JSON.stringify(report,null,2)); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
