// Rebuild and package only the three Wokwi source files and their hashes.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:assert/strict để sử dụng assert.
const {createHash}=require('node:crypto'),{spawnSync}=require('node:child_process'); // Nạp node:crypto để sử dụng createHash; Nạp node:child_process để sử dụng spawnSync.
const {buildFirmware}=require('./build-firmware.cjs'),{buildDashboard}=require('./build-dashboard.cjs'),{buildWokwiFlow}=require('./build-flow.cjs'); // Nạp ./build-firmware.cjs để sử dụng buildFirmware; Nạp ./build-dashboard.cjs để sử dụng buildDashboard; Nạp ./build-flow.cjs để sử dụng buildWokwiFlow.
const cfg=require('../config.json'),root=path.resolve(__dirname,'..'); // Nạp ../config.json để sử dụng cfg.
const source=buildFirmware();buildDashboard(); // Khai báo mã nguồn hoặc nguồn dữ liệu để lưu kết quả ghép firmware theo cấu hình và profile được chọn.
const output=path.join(root,'exports');fs.mkdirSync(output,{recursive:true}); // Khai báo output để lưu kết quả path.join.
fs.writeFileSync(path.join(output,'wokwi-flow.json'),JSON.stringify(buildWokwiFlow(),null,2)); // Ghi dữ liệu vào tệp đã chọn.
const header=fs.readFileSync(path.join(root,'firmware/thermal-model.h'),'utf8'); // Khai báo header MQTT tạm để lưu kết quả fs.readFileSync.
const parameters={initialC:'chipTemperature',ambientC:'ambientTemperature',heatWatts:'heatWatts',capacityJPerC:'capacityJPerC',passiveWPerC:'passiveWPerC',fanWPerC:'fanWPerC'}; // Khai báo parameters để lưu đối tượng dữ liệu.
for(const [key,name] of Object.entries(parameters))assert.equal(Number(header.match(new RegExp(name+'=([0-9.]+)f'))?.[1]),cfg.thermal[key],`Thermal parameter mismatch: ${key}`); // Duyệt từng mục trong kết quả Object.entries để xử lý độc lập.
for(const [name,value] of [['ROOT',cfg.topicRoot],['DEVICE',cfg.deviceId],['BROKER',cfg.broker]])assert.ok(source.includes(`const char* ${name} = ${JSON.stringify(value)};`)); // Duyệt từng mục trong danh sách 3 mục để xử lý độc lập.
const names=['sketch.ino','diagram.json','libraries.txt']; // Khai báo names để lưu danh sách 3 mục.
const files=names.map(name=>({name,sha256:createHash('sha256').update(fs.readFileSync(path.join(root,'firmware',name))).digest('hex')})); // Khai báo danh sách tệp để lưu kết quả names.map.
const manifest=path.join(output,'manifest.json'); // Khai báo bản kê hash để lưu kết quả path.join.
fs.writeFileSync(manifest,JSON.stringify({projectUrl:cfg.projectUrl,broker:cfg.broker,brokerPort:cfg.brokerPort,topicRoot:cfg.topicRoot,deviceId:cfg.deviceId,files},null,2)+'\n'); // Ghi dữ liệu vào tệp đã chọn.
const quote=s=>"'"+s.replace(/'/g,"''")+"'"; // Khai báo quote để lưu hàm xử lý.
const zip=path.join(output,`wokwi-project-${new URL(cfg.projectUrl).pathname.split('/').pop()}-${Date.now()}.zip`); // Khai báo zip để lưu kết quả path.join.
if(fs.existsSync(zip))throw Error(`Refusing to overwrite an existing versioned archive: ${zip}`); // Chỉ xử lý nhánh này khi đường dẫn đã tồn tại.
const paths=[...names.map(n=>path.join(root,'firmware',n)),manifest]; // Khai báo các đường dẫn để lưu danh sách 2 mục.
const command="$ErrorActionPreference='Stop'\nCompress-Archive -LiteralPath @("+paths.map(quote).join(',')+") -DestinationPath "+quote(zip)+" -Force"; // Khai báo command để lưu chuỗi "$ErrorActionPreference='Stop'\nCompr" cộng kết quả .join cộng chuỗi ") -DestinationPath " cộng kết quả quote cộng chuỗi " -Force".
const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{encoding:'utf8',windowsHide:true}); // Khai báo kết quả xử lý để lưu kết quả spawnSync.
if(result.error)throw result.error; // Chỉ xử lý nhánh này khi thông tin lỗi.
if(result.status!==0)throw Error(result.stderr||result.stdout||'Cannot package Wokwi source'); // Chỉ xử lý nhánh này khi kết quả trạng thái khác 0.
console.log(JSON.stringify({archive:zip,files,flow:path.join(output,'wokwi-flow.json'),scope:'Only three Wokwi source files and manifest; no runtime or environment files'},null,2)); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
