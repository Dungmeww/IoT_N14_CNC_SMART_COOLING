'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const test = require('node:test'); // Nạp node:test để sử dụng test.
const assert = require('node:assert/strict'); // Nạp node:assert/strict để sử dụng assert.
const fs = require('node:fs'); // Nạp node:fs để sử dụng fs.
const path = require('node:path'); // Nạp node:path để sử dụng path.
const vm = require('node:vm'); // Nạp node:vm để sử dụng vm.
const {createHash, randomUUID} = require('node:crypto'); // Nạp node:crypto để sử dụng createHash, randomUUID.
const {execFile} = require('node:child_process'); // Nạp node:child_process để sử dụng execFile.
const {promisify} = require('node:util'); // Nạp node:util để sử dụng promisify.
const {buildFirmware} = require('../scripts/build-firmware.cjs'); // Nạp ../scripts/build-firmware.cjs để sử dụng buildFirmware.
const {resolveFirmwareOutput, prepareFirmwareDirectory} = require('../scripts/firmware-output.cjs'); // Nạp ../scripts/firmware-output.cjs để sử dụng resolveFirmwareOutput, prepareFirmwareDirectory.
const {loadMqttProfile, resolveLocalFirmwarePaths} = require('../scripts/mqtt-profile.cjs'); // Nạp ../scripts/mqtt-profile.cjs để sử dụng loadMqttProfile, resolveLocalFirmwarePaths.
const {inspectLocalStaging} = require('../scripts/local-staging.cjs'); // Nạp ../scripts/local-staging.cjs để sử dụng inspectLocalStaging.
const root = path.resolve(__dirname, '..'); // Khai báo thư mục gốc để lưu kết quả path.resolve.
const outputNames = ['diagram.json', 'libraries.txt', 'sketch.ino']; // Khai báo outputNames để lưu danh sách 3 mục.
const hash = data => createHash('sha256').update(data).digest('hex'); // Hàm hash: tính SHA-256 của tệp để đối chiếu tính toàn vẹn.
const owned = new Set(); // Khai báo các tài nguyên do lượt kiểm thử tạo để lưu kết quả Set.
const evidence = []; // Khai báo bằng chứng kiểm thử để lưu danh sách 0 mục.
const local = process.platform === 'win32' ? loadMqttProfile('local') : null; // Khai báo local để lưu giá trị tùy điều kiện.
const newParents = local ? [path.dirname(local.paths.privateRoot), local.paths.privateRoot, local.paths.buildsDir].filter(p => !fs.existsSync(p)) : []; // Khai báo newParents để lưu giá trị tùy điều kiện.

function normalizeLocalSource(source){ // Hàm normalizeLocalSource: xử lý normalizeLocalSource trong mô-đun hiện tại.
  const header=source.match(/\n\/\/ BEGIN LOCAL MQTT PRIVATE HEADER[\s\S]*?\/\/ END LOCAL MQTT PRIVATE HEADER/g); // Khai báo header MQTT tạm để lưu kết quả source.match.
  assert.equal(header?.length,1); // Xác nhận độ dài dữ liệu bằng 1.
  assert.ok(header[0].includes('#include "mqtt_private.h"')); // Yêu cầu danh sách có chuỗi "#include \"mqtt_private.h\"".
  for(const name of ['CNC_MQTT_USERNAME','CNC_MQTT_PASSWORD']){ // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
    assert.ok(header[0].includes('#ifndef '+name)); // Yêu cầu danh sách có chuỗi "#ifndef " cộng tên mục.
    assert.ok(header[0].includes('static_assert(sizeof('+name+') > 1')); // Yêu cầu danh sách có chuỗi "static_assert(sizeof(" cộng tên mục cộng chuỗi ") > 1".
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  assert.equal((source.match(/mqtt\.connect\(/g)||[]).length,1); // Xác nhận độ dài dữ liệu bằng 1.
  const authenticated='mqtt.connect(clientId.c_str(),CNC_MQTT_USERNAME,CNC_MQTT_PASSWORD,tStatus,1,true,offline)'; // Khai báo authenticated để lưu chuỗi "mqtt.connect(clientId.c_str(),CNC_M".
  assert.ok(source.includes(authenticated)); // Yêu cầu danh sách có authenticated.
  const cfg=require('../config.json'); // Nạp ../config.json để sử dụng cfg.
  assert.ok(source.includes('const char* BROKER = "host.wokwi.internal";')); // Yêu cầu danh sách có chuỗi "const char* BROKER = \"host.wokwi.in".
  assert.ok(source.includes('mqtt.setServer(BROKER,1883)')); // Yêu cầu danh sách có chuỗi "mqtt.setServer(BROKER,1883)".
  return source.replace(header[0],'') // Trả về kết quả .replace cho nơi gọi.
    .replace('const char* BROKER = "host.wokwi.internal";',`const char* BROKER = ${JSON.stringify(cfg.broker)};`) // Sử dụng replace cho biểu thức đang xử lý.
    .replace('mqtt.setServer(BROKER,1883)',`mqtt.setServer(BROKER,${cfg.brokerPort})`) // Sử dụng replace cho biểu thức đang xử lý.
    .replace(authenticated,'mqtt.connect(clientId.c_str(),tStatus,1,true,offline)'); // Sử dụng replace cho biểu thức đang xử lý.
} // Kết thúc hàm normalizeLocalSource.

function fresh() { // Hàm fresh: chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  const buildId = 'output-check-' + randomUUID().replaceAll('-', ''); // Khai báo mã build để lưu chuỗi "output-check-" cộng kết quả .replaceAll.
  const selected = resolveLocalFirmwarePaths(buildId); // Khai báo lựa chọn build để lưu kết quả tính các đường dẫn build Local từ mã build đã kiểm tra.
  owned.add(selected.buildDir); // Lưu mục mới vào các tài nguyên do lượt kiểm thử tạo.
  return {buildId, ...selected}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm fresh.

test.after(() => { // Đăng ký bước dọn tài nguyên sau kiểm thử.
  for (const directory of owned) { // Duyệt từng mục trong các tài nguyên do lượt kiểm thử tạo để xử lý độc lập.
    // Only unique IDs created by this test; never recursively remove a shared
    // profile/builds directory or a resolved junction target.
    const target = path.resolve(directory); // Khai báo target để lưu kết quả path.resolve.
    assert.equal(path.dirname(target).toLowerCase(), local.paths.buildsDir.toLowerCase()); // Xác nhận kết quả .toLowerCase bằng kết quả local.paths.buildsDir.toLowerCase.
    assert.match(path.basename(target), /^output-check-[0-9a-f]{32}$/); // Kiểm tra kết quả path.basename đúng mẫu quy định.
    if (!fs.existsSync(target)) continue; // Chỉ xử lý nhánh này khi không có hoặc không đúng đường dẫn đã tồn tại.
    const stat = fs.lstatSync(target); // Khai báo stat để lưu kết quả fs.lstatSync.
    if (stat.isSymbolicLink()) fs.unlinkSync(target); // Chỉ xử lý nhánh này khi kết quả stat.isSymbolicLink.
    else { // Tiếp tục: Chỉ xử lý nhánh này khi kết quả stat.isSymbolicLink.
      assert.equal(fs.realpathSync.native(target).toLowerCase(), target.toLowerCase()); // Xác nhận kết quả .toLowerCase bằng kết quả target.toLowerCase.
      fs.rmSync(target, {recursive: true}); // Dọn tệp hoặc thư mục đã xác minh thuộc phạm vi xử lý.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  for (const directory of newParents.reverse()) { // Duyệt từng mục trong kết quả newParents.reverse để xử lý độc lập.
    // Non-recursive: preserve anything another actor may have added.
    if (fs.existsSync(directory) && fs.readdirSync(directory).length === 0) fs.rmdirSync(directory); // Chỉ xử lý nhánh này khi đường dẫn đã tồn tại và độ dài dữ liệu bằng 0.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if (evidence.length) console.log('LOCAL_OUTPUT_EVIDENCE ' + JSON.stringify({outputs: evidence, own_build_directories_removed: true})); // Chỉ xử lý nhánh này khi độ dài dữ liệu.
}); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

test('default and explicit HiveMQ still generate the same three pinned files without touching disk', () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const writes = []; // Khai báo các lượt ghi tệp để lưu danh sách 0 mục.
  const fakeFs = Object.create(fs); // Khai báo API tệp giả lập dùng trong kiểm thử để lưu kết quả Object.create.
  fakeFs.writeFileSync = (file, data) => writes.push({file, bytes: Buffer.from(data)}); // Cập nhật writeFileSync bằng hàm xử lý.
  fakeFs.copyFileSync = (from, file) => writes.push({file, bytes: fs.readFileSync(from)}); // Cập nhật copyFileSync bằng hàm xử lý.
  const module = {exports: {}}; // Khai báo mô-đun để lưu đối tượng dữ liệu.
  const allowed = { // Khai báo danh sách giá trị cho phép để lưu đối tượng dữ liệu.
    'node:fs': fakeFs, 'node:path': path, '../config.json': require('../config.json'), // Đặt trường node:fs của đối tượng dữ liệu hoặc cấu hình.
    './chu-thich-firmware.cjs':require('../scripts/chu-thich-firmware.cjs'), // Đặt trường ./chu-thich-firmware.cjs của đối tượng dữ liệu hoặc cấu hình.
    './serial-instrumentation.cjs': require('../scripts/serial-instrumentation.cjs'), // Đặt trường ./serial-instrumentation.cjs của đối tượng dữ liệu hoặc cấu hình.
    './firmware-output.cjs': {resolveFirmwareOutput, prepareFirmwareDirectory} // Đặt trường ./firmware-output.cjs của đối tượng dữ liệu hoặc cấu hình.
  }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  vm.runInNewContext(fs.readFileSync(path.join(root, 'scripts/build-firmware.cjs'), 'utf8'), { // Gọi vm.runInNewContext để tiếp tục bước xử lý.
    module, __dirname: path.join(root, 'scripts'), require(id) { // Đặt trường mô-đun của đối tượng dữ liệu hoặc cấu hình.
      if (!Object.hasOwn(allowed, id)) throw Error('Unexpected generator dependency'); // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả Object.hasOwn.
      return allowed[id]; // Trả về [id] cho nơi gọi.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  for (const options of [undefined, {profile: 'hivemq'}]) { // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
    writes.length = 0; // Cập nhật độ dài dữ liệu bằng 0.
    module.exports.buildFirmware(options); // Gọi module.exports.buildFirmware để tiếp tục bước xử lý.
    assert.equal(writes.length, 3); // Xác nhận độ dài dữ liệu bằng 3.
    for (const {file, bytes} of writes) { // Duyệt từng mục trong các lượt ghi tệp để xử lý độc lập.
      assert.equal(path.dirname(file), path.join(root, 'firmware')); // Xác nhận kết quả path.dirname bằng kết quả path.join.
      assert.ok(outputNames.includes(path.basename(file))); // Yêu cầu danh sách có kết quả path.basename.
      assert.equal(hash(bytes), hash(fs.readFileSync(file))); // Xác nhận kết quả tính SHA-256 để phát hiện thay đổi tệp bằng kết quả tính SHA-256 để phát hiện thay đổi tệp.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
}); // Kết thúc bài kiểm thử.

test('unknown profile, secret fields, invalid build ID and output redirection are rejected', {skip: process.platform !== 'win32'}, () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const selected = fresh(); // Khai báo lựa chọn build để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  for (const options of [null, {profile: ''}, {profile: 'other'}, {profile: 'local'}, // Duyệt từng mục trong danh sách 10 mục để xử lý độc lập.
    {profile: 'local', buildId: '../escape'}, {profile: 'local', buildId: selected.buildId, password: 'test-only-marker'}, // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
    {profile: 'hivemq', outputDir: selected.firmwareWorkspace}, // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
    {profile: 'local', buildId: selected.buildId, outputDir: path.join(root, 'firmware')}, // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
    {profile: 'local', buildId: selected.buildId, outputDir: path.join(root, 'evidence/firmware-build')}, // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
    {profile: 'local', buildId: selected.buildId, outputDir: path.join(local.paths.buildsDir, 'other/firmware')}]) { // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
    assert.throws(() => buildFirmware(options)); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  assert.equal(fs.existsSync(selected.buildDir), false); // Xác nhận đường dẫn đã tồn tại bằng sai.
}); // Kết thúc bài kiểm thử.

test('real Local generation adds only the private header host CONNECT hook and touches no pin', {skip: process.platform !== 'win32'}, () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const selected = fresh(); // Khai báo lựa chọn build để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  const pin = path.join(root, 'evidence/firmware-build/latest.json'); // Khai báo pin để lưu kết quả path.join.
  const before = hash(fs.readFileSync(pin)); // Khai báo dữ liệu trước thao tác để lưu kết quả tính SHA-256 để phát hiện thay đổi tệp.
  const source = buildFirmware({profile: 'local', buildId: selected.buildId, outputDir: selected.firmwareWorkspace}); // Khai báo mã nguồn hoặc nguồn dữ liệu để lưu kết quả ghép firmware theo cấu hình và profile được chọn.
  assert.equal(path.basename(selected.firmwareWorkspace), 'firmware'); // Xác nhận kết quả path.basename bằng chuỗi "firmware".
  assert.equal(path.relative(root, selected.firmwareWorkspace).startsWith('..' + path.sep), true); // Xác nhận kết quả .startsWith bằng đúng.
  assert.deepEqual(fs.readdirSync(selected.firmwareWorkspace).sort(), outputNames); // Đối chiếu toàn bộ cấu trúc kết quả .sort với outputNames.
  const files = {}; // Khai báo danh sách tệp để lưu đối tượng dữ liệu.
  for (const name of outputNames) { // Duyệt từng mục trong outputNames để xử lý độc lập.
    const bytes = fs.readFileSync(path.join(selected.firmwareWorkspace, name)); // Khai báo dữ liệu byte để lưu kết quả fs.readFileSync.
    files[name] = hash(bytes); // Cập nhật [name] bằng kết quả tính SHA-256 để phát hiện thay đổi tệp.
    const comparable=name==='sketch.ino'?Buffer.from(normalizeLocalSource(bytes.toString('utf8'))):bytes; // Khai báo comparable để lưu giá trị tùy điều kiện.
    assert.equal(hash(comparable), hash(fs.readFileSync(path.join(root, 'firmware', name)))); // Xác nhận kết quả tính SHA-256 để phát hiện thay đổi tệp bằng kết quả tính SHA-256 để phát hiện thay đổi tệp.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  assert.equal(hash(Buffer.from(source)), files['sketch.ino']); // Xác nhận kết quả tính SHA-256 để phát hiện thay đổi tệp bằng ino.
  assert.equal(hash(fs.readFileSync(pin)), before); // Xác nhận kết quả tính SHA-256 để phát hiện thay đổi tệp bằng dữ liệu trước thao tác.
  assert.equal(fs.existsSync(local.paths.pinFile), false); // Xác nhận đường dẫn đã tồn tại bằng sai.
  assert.equal(fs.existsSync(selected.manifestFile), false); // Xác nhận đường dẫn đã tồn tại bằng sai.
  assert.equal(fs.existsSync(selected.wokwiConfig), false); // Xác nhận đường dẫn đã tồn tại bằng sai.
  assert.equal(fs.existsSync(path.join(selected.firmwareWorkspace,'mqtt_private.h')),false); // Xác nhận đường dẫn đã tồn tại bằng sai.
  assert.ok(!source.includes('broker.hivemq.com')); // Yêu cầu không có hoặc không đúng danh sách có chuỗi "broker.hivemq.com".
  const acl = inspectLocalStaging(selected.buildId); // Khai báo acl để lưu kết quả inspectLocalStaging.
  assert.equal(acl.directories.length,4); // Xác nhận độ dài dữ liệu bằng 4.
  assert.ok(acl.directories.every(directory => directory.verified && directory.protected && directory.rules.length === 2)); // Yêu cầu kết quả acl.directories.every.
  evidence.push({buildId: selected.buildId, workspace: selected.firmwareWorkspace, files, // Lưu mục mới vào bằng chứng kiểm thử.
    normalized_sketch_sha256:hash(Buffer.from(normalizeLocalSource(source))),dacl:acl.directories, // Đặt trường normalized_sketch_sha256 của đối tượng dữ liệu hoặc cấu hình.
    content:'Local host and mandatory external-header CONNECT hook only; no header or credentials provisioned; NOT compiled/tested Local firmware'}); // Đặt trường content của đối tượng dữ liệu hoặc cấu hình.
}); // Kết thúc bài kiểm thử.

function hookHarness(selected, mutate=source=>source){ // Hàm hookHarness: xử lý hookHarness trong mô-đun hiện tại.
  const writes=[],imports=[]; let prepares=0; // Khai báo các lượt ghi tệp để lưu danh sách 0 mục; Khai báo các mô-đun được nạp để lưu danh sách 0 mục.
  const fakeFs=Object.create(fs); // Khai báo API tệp giả lập dùng trong kiểm thử để lưu kết quả Object.create.
  fakeFs.readFileSync=(file,...args)=>{ // Cập nhật readFileSync bằng hàm xử lý.
    const data=fs.readFileSync(file,...args); // Khai báo dữ liệu để lưu kết quả fs.readFileSync.
    return path.resolve(file)===path.join(root,'reference/sketch.ino')?mutate(data):data; // Trả về giá trị tùy điều kiện cho nơi gọi.
  }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  fakeFs.writeFileSync=(file,data,options)=>writes.push({file,bytes:Buffer.from(data),options}); // Cập nhật writeFileSync bằng hàm xử lý.
  fakeFs.copyFileSync=(from,file,flags)=>writes.push({file,bytes:fs.readFileSync(from),flags}); // Cập nhật copyFileSync bằng hàm xử lý.
  const module={exports:{}}; // Khai báo mô-đun để lưu đối tượng dữ liệu.
  const allowed={ // Khai báo danh sách giá trị cho phép để lưu đối tượng dữ liệu.
    'node:fs':fakeFs,'node:path':path,'../config.json':require('../config.json'), // Đặt trường node:fs của đối tượng dữ liệu hoặc cấu hình.
    './chu-thich-firmware.cjs':require('../scripts/chu-thich-firmware.cjs'), // Đặt trường ./chu-thich-firmware.cjs của đối tượng dữ liệu hoặc cấu hình.
    './serial-instrumentation.cjs':require('../scripts/serial-instrumentation.cjs'), // Đặt trường ./serial-instrumentation.cjs của đối tượng dữ liệu hoặc cấu hình.
    './mqtt-profile.cjs':{loadMqttProfile}, // Đặt trường ./mqtt-profile.cjs của đối tượng dữ liệu hoặc cấu hình.
    './firmware-output.cjs':{resolveFirmwareOutput,prepareFirmwareDirectory(){prepares++;return {profile:'local',outputDir:selected.firmwareWorkspace};}} // Đặt trường ./firmware-output.cjs của đối tượng dữ liệu hoặc cấu hình.
  }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  vm.runInNewContext(fs.readFileSync(path.join(root,'scripts/build-firmware.cjs'),'utf8'),{ // Gọi vm.runInNewContext để tiếp tục bước xử lý.
    module,__dirname:path.join(root,'scripts'),require(id){ // Đặt trường mô-đun của đối tượng dữ liệu hoặc cấu hình.
      imports.push(id);if(!Object.hasOwn(allowed,id))throw Error('Unexpected hook dependency');return allowed[id]; // Lưu mục mới vào các mô-đun được nạp.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  return {generate:()=>module.exports.buildFirmware({profile:'local',buildId:selected.buildId}),writes,imports,prepares:()=>prepares}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm hookHarness.

test('Local hook has no credential dependency or header provisioning and preserves all other source', {skip: process.platform !== 'win32'}, () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const selected=fresh(),h=hookHarness(selected),source=h.generate(); // Khai báo lựa chọn build để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử; Khai báo h để lưu kết quả hookHarness; Khai báo mã nguồn hoặc nguồn dữ liệu để lưu kết quả h.generate.
  assert.equal(h.prepares(),1); // Xác nhận kết quả h.prepares bằng 1.
  assert.deepEqual(h.writes.map(w=>path.basename(w.file)).sort(),outputNames); // Đối chiếu toàn bộ cấu trúc kết quả .sort với outputNames.
  assert.ok(h.writes.every(w=>path.dirname(w.file)===selected.firmwareWorkspace)); // Yêu cầu kết quả h.writes.every.
  assert.ok(!h.imports.some(id=>/credentials|dpapi|child_process/.test(id))); // Yêu cầu không có hoặc không đúng kết quả h.imports.some.
  assert.equal(hash(Buffer.from(normalizeLocalSource(source))),hash(fs.readFileSync(path.join(root,'firmware/sketch.ino')))); // Xác nhận kết quả tính SHA-256 để phát hiện thay đổi tệp bằng kết quả tính SHA-256 để phát hiện thay đổi tệp.
  assert.equal(fs.existsSync(selected.buildDir),false); // Xác nhận đường dẫn đã tồn tại bằng sai.
}); // Kết thúc bài kiểm thử.

test('Local hook rejects missing or duplicate header broker port CONNECT anchors before staging', {skip: process.platform !== 'win32'}, () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const selected=fresh(),cfg=require('../config.json'); // Khai báo lựa chọn build để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử; Nạp ../config.json cho cấu hình.
  const anchors=[['header','#include <PubSubClient.h>'],['broker',`const char* BROKER = ${JSON.stringify(cfg.broker)};`], // Khai báo anchors để lưu danh sách 4 mục.
    ['port',`mqtt.setServer(BROKER,${cfg.brokerPort})`],['CONNECT','mqtt.connect(clientId.c_str(),tStatus,1,true,offline)']]; // Khai báo các mục dữ liệu dùng trong bước xử lý.
  for(const [name,anchor] of anchors)for(const variant of ['missing','duplicate']){ // Duyệt từng mục trong anchors để xử lý độc lập.
    const h=hookHarness(selected,source=>source.replace(anchor,variant==='missing'?'':anchor+'\n'+anchor)); // Khai báo h để lưu kết quả hookHarness.
    const expected=name==='port' && variant==='missing' // Khai báo kết quả mong đợi để lưu giá trị tùy điều kiện.
      ?'Original firmware changed; cannot patch safely: mqtt.setServer(BROKER,1883)' // Cung cấp chuỗi "Original firmware changed; cannot p" cho cấu hình hoặc phép kiểm.
      :'Local MQTT hook requires exactly one '+name+' anchor'; // Tiếp tục đối chiếu chuỗi "Local MQTT hook requires exactly on" cộng tên mục cộng chuỗi " anchor".
    assert.throws(h.generate,{message:expected}); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
    assert.equal(h.prepares(),0);assert.equal(h.writes.length,0); // Xác nhận kết quả h.prepares bằng 0.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  assert.equal(fs.existsSync(selected.buildDir),false); // Xác nhận đường dẫn đã tồn tại bằng sai.
}); // Kết thúc bài kiểm thử.

test('HiveMQ needs no DACL helper; Local helper failure aborts before any file write', {skip: process.platform !== 'win32'}, () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  let calls=0, writes=0; // Khai báo calls để lưu 0; Khai báo các lượt ghi tệp để lưu 0.
  const outputModule={exports:{}}; // Khai báo outputModule để lưu đối tượng dữ liệu.
  vm.runInNewContext(fs.readFileSync(path.join(root,'scripts/firmware-output.cjs'),'utf8'),{ // Gọi vm.runInNewContext để tiếp tục bước xử lý.
    module:outputModule,__dirname:path.join(root,'scripts'),require(id){ // Đặt trường mô-đun của đối tượng dữ liệu hoặc cấu hình.
      if(id==='node:fs')return fs; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:fs".
      if(id==='node:path')return path; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:path".
      if(id==='./mqtt-profile.cjs')return {resolveLocalFirmwarePaths}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./mqtt-profile.cjs".
      if(id==='./local-staging.cjs')return {prepareLocalStaging(){calls++;throw Object.assign(Error('ACL rejected'),{code:'ACL_REJECTED'});}}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./local-staging.cjs".
      throw Error('Unexpected dependency'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  assert.equal(outputModule.exports.prepareFirmwareDirectory().profile,'hivemq'); // Xác nhận hồ sơ cấu hình bằng chuỗi "hivemq".
  assert.equal(calls,0); // Xác nhận calls bằng 0.
  const fakeFs=Object.create(fs); // Khai báo API tệp giả lập dùng trong kiểm thử để lưu kết quả Object.create.
  fakeFs.writeFileSync=()=>writes++; // Cập nhật writeFileSync bằng hàm xử lý.
  fakeFs.copyFileSync=()=>writes++; // Cập nhật copyFileSync bằng hàm xử lý.
  const generator={exports:{}}; // Khai báo generator để lưu đối tượng dữ liệu.
  vm.runInNewContext(fs.readFileSync(path.join(root,'scripts/build-firmware.cjs'),'utf8'),{ // Gọi vm.runInNewContext để tiếp tục bước xử lý.
    module:generator,__dirname:path.join(root,'scripts'),require(id){ // Đặt trường mô-đun của đối tượng dữ liệu hoặc cấu hình.
      if(id==='node:fs')return fakeFs; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:fs".
      if(id==='node:path')return path; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:path".
      if(id==='../config.json')return require('../config.json'); // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "../config.json".
      if(id==='./mqtt-profile.cjs')return {loadMqttProfile}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./mqtt-profile.cjs".
      if(id==='./chu-thich-firmware.cjs')return require('../scripts/chu-thich-firmware.cjs'); // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./chu-thich-firmware.cjs".
      if(id==='./serial-instrumentation.cjs')return require('../scripts/serial-instrumentation.cjs'); // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./serial-instrumentation.cjs".
      if(id==='./firmware-output.cjs')return outputModule.exports; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./firmware-output.cjs".
      throw Error('Unexpected generator dependency'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  const selected=fresh(); // Khai báo lựa chọn build để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  assert.throws(()=>generator.exports.buildFirmware({profile:'local',buildId:selected.buildId}),{code:'ACL_REJECTED'}); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  assert.equal(calls,1);assert.equal(writes,0); // Xác nhận calls bằng 1.
  assert.equal(fs.existsSync(selected.buildDir),false); // Xác nhận đường dẫn đã tồn tại bằng sai.
}); // Kết thúc bài kiểm thử.

test('an existing Local build is refused without overwriting files or accepting old staging', {skip: process.platform !== 'win32'}, () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const selected = fresh(); // Khai báo lựa chọn build để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  buildFirmware({profile: 'local', buildId: selected.buildId}); // Ghép firmware theo cấu hình và profile được chọn.
  const file = path.join(selected.firmwareWorkspace, 'sketch.ino'); // Khai báo đường dẫn tệp để lưu kết quả path.join.
  const before = hash(fs.readFileSync(file)); // Khai báo dữ liệu trước thao tác để lưu kết quả tính SHA-256 để phát hiện thay đổi tệp.
  assert.throws(() => buildFirmware({profile: 'local', buildId: selected.buildId}), {code: 'EEXIST'}); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  assert.equal(hash(fs.readFileSync(file)), before); // Xác nhận kết quả tính SHA-256 để phát hiện thay đổi tệp bằng dữ liệu trước thao tác.
  const empty = fresh(); fs.mkdirSync(empty.buildDir); // Khai báo empty để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  assert.throws(() => buildFirmware({profile: 'local', buildId: empty.buildId}), {code: 'EEXIST'}); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  assert.deepEqual(fs.readdirSync(empty.buildDir), []); // Đối chiếu toàn bộ cấu trúc kết quả fs.readdirSync với danh sách 0 mục.
}); // Kết thúc bài kiểm thử.

test('one concurrent pair for the same Local ID has exactly one generator winner', {skip: process.platform !== 'win32'}, async () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const selected=fresh(); // Khai báo lựa chọn build để lưu kết quả chuẩn bị một build hoặc bộ dữ liệu mới cho kiểm thử.
  const code="try{require('./scripts/build-firmware.cjs').buildFirmware({profile:'local',buildId:process.argv[1]});console.log('CREATED')}catch(e){if(e.code==='EEXIST')console.log('EEXIST');else{console.log('FAILED');process.exitCode=1}}"; // Khai báo mã kết quả hoặc mã nguồn để lưu chuỗi "try{require('./scripts/build-firmwa".
  const run=async()=>{ // Khai báo run để lưu hàm xử lý.
    const result=await promisify(execFile)(process.execPath,['-e',code,selected.buildId],{cwd:root,windowsHide:true,timeout:30000}); // Khai báo kết quả xử lý để lưu kết quả hàm xử lý.
    assert.equal(result.stderr,'');return result.stdout.trim(); // Xác nhận stderr bằng chuỗi "".
  }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  const results=await Promise.all([run(),run()]); // Khai báo results để lưu kết quả Promise.all.
  assert.deepEqual(results.sort(),['CREATED','EEXIST']); // Đối chiếu toàn bộ cấu trúc kết quả results.sort với danh sách 2 mục.
  assert.deepEqual(fs.readdirSync(selected.firmwareWorkspace).sort(),outputNames); // Đối chiếu toàn bộ cấu trúc kết quả .sort với outputNames.
  for(const name of outputNames){ // Duyệt từng mục trong outputNames để xử lý độc lập.
    const data=fs.readFileSync(path.join(selected.firmwareWorkspace,name)); // Khai báo dữ liệu để lưu kết quả fs.readFileSync.
    assert.equal(hash(name==='sketch.ino'?Buffer.from(normalizeLocalSource(data.toString('utf8'))):data),hash(fs.readFileSync(path.join(root,'firmware',name)))); // Xác nhận kết quả tính SHA-256 để phát hiện thay đổi tệp bằng kết quả tính SHA-256 để phát hiện thay đổi tệp.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  assert.ok(inspectLocalStaging(selected.buildId).directories.every(directory=>directory.verified && directory.protected)); // Yêu cầu kết quả .directories.every.
  console.log('EXCLUSIVE_GENERATOR_EVIDENCE '+JSON.stringify({buildId:selected.buildId,results,one_pair_only:true})); // Ghi kết quả hoặc trạng thái hiện tại phục vụ theo dõi.
}); // Kết thúc bài kiểm thử.

test('an ancestor junction is rejected before writing through it', {skip: process.platform !== 'win32'}, () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const fixture = fs.mkdtempSync(path.join(path.dirname(path.dirname(local.paths.privateRoot)), 'output-guard-')); // Khai báo fixture để lưu kết quả fs.mkdtempSync.
  const target = path.join(fixture, 'redirect'); // Khai báo target để lưu kết quả path.join.
  const link = path.join(fixture, 'IoT-CNC/profiles/local'); // Khai báo link để lưu kết quả path.join.
  try { // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    fs.mkdirSync(target); // Tạo thư mục đầu ra cần dùng.
    fs.mkdirSync(path.dirname(link), {recursive: true}); // Tạo thư mục đầu ra cần dùng.
    fs.symlinkSync(target, link, 'junction'); // Gọi fs.symlinkSync để tiếp tục bước xử lý.
    const buildDir = path.join(link, 'builds/probe'); // Khai báo buildDir để lưu kết quả path.join.
    const module = {exports: {}}; // Khai báo mô-đun để lưu đối tượng dữ liệu.
    vm.runInNewContext(fs.readFileSync(path.join(root, 'scripts/firmware-output.cjs'), 'utf8'), { // Gọi vm.runInNewContext để tiếp tục bước xử lý.
      module, __dirname: path.join(root, 'scripts'), require(id) { // Đặt trường mô-đun của đối tượng dữ liệu hoặc cấu hình.
        if (id === 'node:fs') return fs; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:fs".
        if (id === 'node:path') return path; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:path".
        if (id === './mqtt-profile.cjs') return {resolveLocalFirmwarePaths: () => ({buildDir, firmwareWorkspace: path.join(buildDir, 'firmware')})}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "./mqtt-profile.cjs".
        throw Error('Unexpected output helper dependency'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
      } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    assert.throws(() => module.exports.prepareFirmwareDirectory({profile: 'local', buildId: 'probe'}), /link or unexpected path/); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
    assert.deepEqual(fs.readdirSync(target), []); // Đối chiếu toàn bộ cấu trúc kết quả fs.readdirSync với danh sách 0 mục.
  } finally { // Tiếp tục: Khai báo bài kiểm thử và các điều kiện phải đạt.
    if (fs.existsSync(link)) fs.unlinkSync(link); // Chỉ xử lý nhánh này khi đường dẫn đã tồn tại.
    const approvedParent = path.dirname(path.dirname(local.paths.privateRoot)); // Khai báo approvedParent để lưu kết quả path.dirname.
    assert.equal(path.dirname(path.resolve(fixture)), approvedParent); // Xác nhận kết quả path.dirname bằng approvedParent.
    assert.match(path.basename(fixture), /^output-guard-[A-Za-z0-9_-]+$/); // Kiểm tra kết quả path.basename đúng mẫu quy định.
    assert.equal(fs.realpathSync.native(fixture).toLowerCase(), path.resolve(fixture).toLowerCase()); // Xác nhận kết quả .toLowerCase bằng kết quả .toLowerCase.
    fs.rmSync(fixture, {recursive: true}); // Dọn tệp hoặc thư mục đã xác minh thuộc phạm vi xử lý.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
}); // Kết thúc bài kiểm thử.
