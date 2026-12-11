'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
const test = require('node:test'); // Nạp node:test để sử dụng test.
const assert = require('node:assert/strict'); // Nạp node:assert/strict để sử dụng assert.
const fs = require('node:fs'); // Nạp node:fs để sử dụng fs.
const path = require('node:path').win32; // Khai báo đường dẫn để lưu win32.
const vm = require('node:vm'); // Nạp node:vm để sử dụng vm.
const config = require('../config.json'); // Nạp ../config.json để sử dụng config.
const definition = require('../profiles/local.json'); // Nạp ../profiles/local.json để sử dụng definition.
const {loadMqttProfile, profileNameFromArgs, resolveLocalFirmwarePaths} = require('../scripts/mqtt-profile.cjs'); // Nạp ../scripts/mqtt-profile.cjs để sử dụng loadMqttProfile, profileNameFromArgs, resolveLocalFirmwarePaths.
const root = path.resolve(__dirname, '..'); // Khai báo thư mục gốc để lưu kết quả path.resolve.
const options = {localAppData: 'C:\\Users\\ProfileTest\\AppData\\Local'}; // Khai báo tùy chọn xử lý để lưu đối tượng dữ liệu.

// Only the public definition/configuration and path operations are available.
// Any private file read, socket, subprocess or other import fails the test.
const source = fs.readFileSync(path.join(root, 'scripts', 'mqtt-profile.cjs'), 'utf8'); // Khai báo mã nguồn hoặc nguồn dữ liệu để lưu kết quả fs.readFileSync.
function isolated(local = definition, env = {}) { // Hàm isolated: xử lý isolated trong mô-đun hiện tại.
  const module = {exports: {}}; // Khai báo mô-đun để lưu đối tượng dữ liệu.
  const imports = []; // Khai báo các mô-đun được nạp để lưu danh sách 0 mục.
  vm.runInNewContext(source, { // Gọi vm.runInNewContext để tiếp tục bước xử lý.
    module, __dirname: path.join(root, 'scripts'), process: {env}, // Đặt trường mô-đun của đối tượng dữ liệu hoặc cấu hình.
    require(id) { // Đặt trường require của đối tượng dữ liệu hoặc cấu hình.
      imports.push(id); // Lưu mục mới vào các mô-đun được nạp.
      if (id === 'node:path') return {win32: path}; // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "node:path".
      if (id === '../config.json') return structuredClone(config); // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "../config.json".
      if (id === '../profiles/local.json') return structuredClone(local); // Chỉ xử lý nhánh này khi mã nhận diện bằng chuỗi "../profiles/local.json".
      throw Error('Unexpected dependency'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  }, {filename: 'mqtt-profile.cjs'}); // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
  return {api: module.exports, imports}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm isolated.

test('default retains HiveMQ config, workspace, pin and shared ownership paths', () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const before = JSON.stringify(config); // Khai báo dữ liệu trước thao tác để lưu kết quả JSON.stringify.
  const profile = loadMqttProfile(); // Khai báo hồ sơ cấu hình để lưu kết quả nạp cấu hình broker, thiết bị và thư mục theo profile.
  assert.equal(profile.name, 'hivemq'); // Xác nhận tên mục bằng chuỗi "hivemq".
  assert.equal(profile.broker.esp32Host, config.broker); // Xác nhận esp32Host bằng broker MQTT.
  assert.equal(profile.broker.windowsHost, config.broker); // Xác nhận windowsHost bằng broker MQTT.
  assert.equal(profile.broker.port, config.brokerPort); // Xác nhận cổng mạng bằng brokerPort.
  assert.equal(profile.broker.authentication, 'anonymous'); // Xác nhận authentication bằng chuỗi "anonymous".
  assert.equal(profile.topicRoot, config.topicRoot); // Xác nhận topicRoot bằng topicRoot.
  assert.equal(profile.deviceId, config.deviceId); // Xác nhận mã thiết bị bằng mã thiết bị.
  assert.equal(profile.nodeRed.port, config.nodeRedPort); // Xác nhận cổng mạng bằng nodeRedPort.
  assert.equal(profile.paths.firmwareWorkspace, path.join(root, 'firmware')); // Xác nhận firmwareWorkspace bằng kết quả path.join.
  assert.equal(profile.paths.runtimeDir, path.join(root, 'runtime')); // Xác nhận thư mục dữ liệu khi chạy bằng kết quả path.join.
  assert.equal(profile.paths.nodeRedUserDir, profile.paths.runtimeDir); // Xác nhận nodeRedUserDir bằng thư mục dữ liệu khi chạy.
  assert.equal(profile.paths.pinFile, path.join(root, 'evidence', 'firmware-build', 'latest.json')); // Xác nhận pinFile bằng kết quả path.join.
  assert.equal(profile.credentialFiles, null); // Xác nhận credentialFiles bằng null.
  assert.equal(JSON.stringify(config), before); // Xác nhận kết quả JSON.stringify bằng dữ liệu trước thao tác.
  assert.equal(Object.isFrozen(config), false); // Xác nhận kết quả Object.isFrozen bằng sai.
}); // Kết thúc bài kiểm thử.

test('Local fixes broker roles and isolates data; only ownership locks are shared', () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const local = loadMqttProfile('local', options), original = loadMqttProfile(); // Khai báo local để lưu kết quả nạp cấu hình broker, thiết bị và thư mục theo profile; Khai báo original để lưu kết quả nạp cấu hình broker, thiết bị và thư mục theo profile.
  const base = path.join(options.localAppData, 'IoT-CNC'); // Khai báo base để lưu kết quả path.join.
  const privateRoot = path.join(base, 'profiles', 'local'); // Khai báo thư mục hồ sơ riêng để lưu kết quả path.join.
  assert.equal(local.broker.esp32Host, 'host.wokwi.internal'); // Xác nhận esp32Host bằng chuỗi "host.wokwi.internal".
  assert.equal(local.broker.windowsHost, '127.0.0.1'); // Xác nhận windowsHost bằng chuỗi "127.0.0.1".
  assert.equal(local.broker.esp32Username, 'cnc_esp32'); // Xác nhận esp32Username bằng chuỗi "cnc_esp32".
  assert.equal(local.broker.serverUsername, 'cnc_server'); // Xác nhận serverUsername bằng chuỗi "cnc_server".
  assert.equal(local.broker.port, 1883); // Xác nhận cổng mạng bằng 1883.
  assert.equal(local.broker.authentication, 'password-file'); // Xác nhận authentication bằng chuỗi "password-file".
  assert.equal(local.topicRoot, original.topicRoot); // Xác nhận topicRoot bằng topicRoot.
  assert.equal(local.deviceId, original.deviceId); // Xác nhận mã thiết bị bằng mã thiết bị.
  assert.equal(local.nodeRed.port, 1882); // Xác nhận cổng mạng bằng 1882.
  assert.equal(local.serial.port, 4000); // Xác nhận cổng mạng bằng 4000.
  assert.equal(local.serial.receiveOnly, true); // Xác nhận receiveOnly bằng đúng.
  assert.equal(local.paths.privateRoot, privateRoot); // Xác nhận thư mục hồ sơ riêng bằng thư mục hồ sơ riêng.
  assert.equal(local.paths.firmwareWorkspace, null); // Xác nhận firmwareWorkspace bằng null.
  assert.equal(local.paths.lockDir, original.paths.lockDir); // Xác nhận lockDir bằng lockDir.
  for (const key of ['runtimeDir', 'nodeRedUserDir', 'logsDir', 'buildsDir', 'pinFile', 'bridgeStateFile', 'lastTelemetryFile']) { // Duyệt từng mục trong danh sách 7 mục để xử lý độc lập.
    assert.ok(local.paths[key].startsWith(privateRoot + '\\')); // Yêu cầu kết quả local.paths.[key].startsWith.
    assert.notEqual(local.paths[key], original.paths[key]); // Xác nhận hai giá trị khác nhau.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  assert.equal(local.credentialFiles.esp32, path.join(base, 'mosquitto', 'client-secrets', 'cnc_esp32.dpapi')); // Xác nhận esp32 bằng kết quả path.join.
  assert.equal(local.credentialFiles.server, path.join(base, 'mosquitto', 'client-secrets', 'cnc_server.dpapi')); // Xác nhận máy chủ bằng kết quả path.join.
  assert.equal(local.credentialFiles.nodeRedKey, path.join(privateRoot, 'node-red-key.dpapi')); // Xác nhận nodeRedKey bằng kết quả path.join.
}); // Kết thúc bài kiểm thử.

test('profile selection rejects missing, duplicate and unknown names without fallback', () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  assert.equal(profileNameFromArgs(['--vscode']), 'hivemq'); // Xác nhận kết quả profileNameFromArgs bằng chuỗi "hivemq".
  assert.equal(profileNameFromArgs(['--vscode', '--profile', 'local']), 'local'); // Xác nhận kết quả profileNameFromArgs bằng chuỗi "local".
  assert.equal(profileNameFromArgs(['--profile=hivemq']), 'hivemq'); // Xác nhận kết quả profileNameFromArgs bằng chuỗi "hivemq".
  for (const args of [['--profile'], ['--profile='], ['--profile', '--vscode'], // Duyệt từng mục trong danh sách 6 mục để xử lý độc lập.
    ['--profiles', 'local'], ['--profile=other'], ['--profile=local', '--profile=hivemq']]) { // Khai báo các mục dữ liệu dùng trong bước xử lý.
    assert.throws(() => profileNameFromArgs(args)); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  for (const name of ['', null, 'LOCAL', 'other']) assert.throws(() => loadMqttProfile(name)); // Duyệt từng mục trong danh sách 4 mục để xử lý độc lập.
}); // Kết thúc bài kiểm thử.

test('Local rejects missing, relative, network, traversal and source-contained storage', () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const {api} = isolated(); // Khai báo api để lưu kết quả isolated.
  assert.equal(api.loadMqttProfile().name, 'hivemq'); // Xác nhận tên mục bằng chuỗi "hivemq".
  assert.throws(() => api.loadMqttProfile('local'), /LOCALAPPDATA/); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  for (const localAppData of ['', 'relative', 'C:relative', '\\\\server\\share', // Duyệt từng mục trong danh sách 11 mục để xử lý độc lập.
    'C:\\safe\\..\\elsewhere', 'C:\\safe\\file:stream', 'C:\\safe.\\Local', // Cung cấp chuỗi "C:\\safe\\..\\elsewhere" cho cấu hình hoặc phép kiểm.
    'C:\\safe \\Local', 'C:\\bad\u0000path', root, root.toUpperCase().replaceAll('\\', '/')]) { // Cung cấp chuỗi "C:\\safe \\Local" cho cấu hình hoặc phép kiểm.
    assert.throws(() => loadMqttProfile('local', {localAppData})); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  assert.throws(() => loadMqttProfile('local', {...options, password: 'test-only-marker'}), /Unsupported profile options/); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
}); // Kết thúc bài kiểm thử.

test('public definition cannot add secrets or silently change approved host/role/topics', () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  for (const changes of [{password: 'test-only-marker'}, {windowsHost: 'unapproved.invalid'}, // Duyệt từng mục trong danh sách 6 mục để xử lý độc lập.
    {serverUsername: 'cnc_esp32'}, {topicRoot: 'other'}, {brokerPort: 8883}, {serialPort: 4001}]) { // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
    const {api} = isolated({...definition, ...changes}); // Khai báo api để lưu kết quả isolated.
    assert.throws(() => api.loadMqttProfile('local', options), error => { // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
      assert.equal(error.message, 'Local profile definition does not match the approved design'); // Xác nhận message bằng chuỗi "Local profile definition does not m".
      assert.ok(!error.message.includes('test-only-marker')); // Yêu cầu không có hoặc không đúng danh sách có chuỗi "test-only-marker".
      return true; // Trả về đúng cho nơi gọi.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  const missing = {...definition}; delete missing.windowsHost; // Khai báo missing để lưu đối tượng dữ liệu.
  assert.throws(() => isolated(missing).api.loadMqttProfile('local', options)); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
}); // Kết thúc bài kiểm thử.

test('Local build paths require an explicit safe ID and firmware leaf; no implicit pin selection', () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const result = resolveLocalFirmwarePaths('20261201T120000Z-probe', options); // Khai báo kết quả xử lý để lưu kết quả tính các đường dẫn build Local từ mã build đã kiểm tra.
  const profile = loadMqttProfile('local', options); // Khai báo hồ sơ cấu hình để lưu kết quả nạp cấu hình broker, thiết bị và thư mục theo profile.
  assert.equal(result.buildDir, path.join(profile.paths.buildsDir, result.buildId)); // Xác nhận buildDir bằng kết quả path.join.
  assert.equal(path.basename(result.firmwareWorkspace), 'firmware'); // Xác nhận kết quả path.basename bằng chuỗi "firmware".
  assert.equal(result.wokwiConfig, path.join(result.firmwareWorkspace, 'wokwi.toml')); // Xác nhận wokwiConfig bằng kết quả path.join.
  assert.equal(result.manifestFile, path.join(result.buildDir, 'manifest.json')); // Xác nhận tệp kê hash bằng kết quả path.join.
  for (const id of [undefined, '', '..', '../escape', 'C:\\escape', 'a/b', 'a:b', 'x'.repeat(65)]) { // Duyệt từng mục trong danh sách 8 mục để xử lý độc lập.
    assert.throws(() => resolveLocalFirmwarePaths(id, options), /Invalid Local build ID/); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
}); // Kết thúc bài kiểm thử.

test('descriptors cannot be mutated across calls and do not freeze cached public config', () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const profile = loadMqttProfile('local', options); // Khai báo hồ sơ cấu hình để lưu kết quả nạp cấu hình broker, thiết bị và thư mục theo profile.
  assert.throws(() => {profile.broker.windowsHost = 'other';}, TypeError); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  assert.throws(() => {profile.credentialFiles.server = 'other';}, TypeError); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  assert.throws(() => {profile.paths.lockDir = 'other';}, TypeError); // Xác nhận thao tác sai bị từ chối bằng lỗi dự kiến.
  assert.equal(loadMqttProfile('local', options).broker.windowsHost, '127.0.0.1'); // Xác nhận windowsHost bằng chuỗi "127.0.0.1".
  assert.equal(Object.isFrozen(config.thermal), false); // Xác nhận kết quả Object.isFrozen bằng sai.
}); // Kết thúc bài kiểm thử.

test('import and all loader operations need no private I/O, runtime modules or ambient services', () => { // Khai báo bài kiểm thử và các điều kiện phải đạt.
  const {api, imports} = isolated(definition, {LOCALAPPDATA: options.localAppData}); // Khai báo api, các mô-đun được nạp để lưu kết quả isolated.
  api.loadMqttProfile(); api.loadMqttProfile('local'); // Gọi api.loadMqttProfile để tiếp tục bước xử lý.
  api.profileNameFromArgs(['--profile=local']); // Gọi api.profileNameFromArgs để tiếp tục bước xử lý.
  api.resolveLocalFirmwarePaths('isolated'); // Gọi api.resolveLocalFirmwarePaths để tiếp tục bước xử lý.
  assert.deepEqual(imports, ['node:path', '../config.json', '../profiles/local.json']); // Đối chiếu toàn bộ cấu trúc các mô-đun được nạp với danh sách 3 mục.
}); // Kết thúc bài kiểm thử.
