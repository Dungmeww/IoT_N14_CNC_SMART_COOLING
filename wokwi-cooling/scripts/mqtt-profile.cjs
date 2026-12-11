'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.

// Pure descriptors only. Importing/calling this module does not start a runtime,
// inspect private files, provision credentials, or select an existing build.
const path = require('node:path').win32; // Khai báo đường dẫn để lưu win32.
const config = require('../config.json'); // Nạp ../config.json để sử dụng config.
const local = require('../profiles/local.json'); // Nạp ../profiles/local.json để sử dụng local.
const root = path.resolve(__dirname, '..'); // Khai báo thư mục gốc để lưu kết quả path.resolve.
const sourceRoot = path.resolve(root, '..'); // Khai báo sourceRoot để lưu kết quả path.resolve.
const expectedLocal = { // Khai báo expectedLocal để lưu đối tượng dữ liệu.
  schemaVersion: 1, name: 'local', // Đặt trường phiên bản định dạng của đối tượng dữ liệu hoặc cấu hình.
  esp32Host: 'host.wokwi.internal', windowsHost: '127.0.0.1', brokerPort: 1883, // Đặt trường esp32Host của đối tượng dữ liệu hoặc cấu hình.
  esp32Username: 'cnc_esp32', serverUsername: 'cnc_server', // Đặt trường esp32Username của đối tượng dữ liệu hoặc cấu hình.
  topicRoot: 'n14/cnc/476196575269685249', deviceId: 'n14-cnc-01', // Đặt trường topicRoot của đối tượng dữ liệu hoặc cấu hình.
  nodeRedPort: 1882, serialPort: 4000 // Đặt trường nodeRedPort của đối tượng dữ liệu hoặc cấu hình.
}; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function freeze(value) { // Hàm freeze: đóng băng cấu hình để tránh thay đổi ngoài dự kiến.
  if (value && typeof value === 'object') { // Chỉ xử lý nhánh này khi value và kiểu dữ liệu của value bằng chuỗi "object".
    Object.values(value).forEach(freeze); // Gọi .forEach để tiếp tục bước xử lý.
    Object.freeze(value); // Gọi Object.freeze để tiếp tục bước xử lý.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  return value; // Trả về value cho nơi gọi.
} // Kết thúc hàm freeze.

function profileName(name) { // Hàm profileName: xử lý profileName trong mô-đun hiện tại.
  if (name !== 'hivemq' && name !== 'local') throw Error('Unsupported MQTT profile'); // Chỉ xử lý nhánh này khi tên mục khác chuỗi "hivemq" và tên mục khác chuỗi "local".
  return name; // Trả về tên mục cho nơi gọi.
} // Kết thúc hàm profileName.

// Đọc lựa chọn profile; từ chối chọn trùng hoặc tên không hợp lệ.
function profileNameFromArgs(args = []) { // Hàm profileNameFromArgs: xử lý profileNameFromArgs trong mô-đun hiện tại.
  if (!Array.isArray(args) || args.some(arg => typeof arg !== 'string')) { // Chỉ xử lý nhánh này khi không có hoặc không đúng tham số chạy là mảng hoặc kết quả args.some.
    throw Error('Invalid profile arguments'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  let selected; // Khai báo lựa chọn build cho bước xử lý sau.
  for (let i = 0; i < args.length; i++) { // Lặp các bước xử lý trong giới hạn bộ đếm hoặc điều kiện đã đặt.
    const arg = args[i]; // Khai báo arg để lưu [i].
    if (!arg.startsWith('--profile')) continue; // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả arg.startsWith.
    if (selected !== undefined) throw Error('Duplicate MQTT profile selection'); // Chỉ xử lý nhánh này khi lựa chọn build khác undefined.
    if (arg === '--profile') selected = profileName(args[++i]); // Chỉ xử lý nhánh này khi arg bằng chuỗi "--profile".
    else if (arg.startsWith('--profile=')) selected = profileName(arg.slice(10)); // Chỉ xử lý nhánh này khi kết quả arg.startsWith.
    else throw Error('Invalid profile argument'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  return selected === undefined ? 'hivemq' : selected; // Trả về giá trị tùy điều kiện cho nơi gọi.
} // Kết thúc hàm profileNameFromArgs.

function optionsValue(options) { // Hàm optionsValue: xử lý optionsValue trong mô-đun hiện tại.
  if (!options || typeof options !== 'object' || Array.isArray(options) || // Chỉ xử lý nhánh này khi không có hoặc không đúng tùy chọn xử lý hoặc kiểu dữ liệu của tùy chọn xử lý khác chuỗi "object" hoặc tùy chọn xử lý là mảng hoặc kết quả .some.
      Object.keys(options).some(key => key !== 'localAppData')) { // Gọi .some để tiếp tục bước xử lý.
    throw Error('Unsupported profile options'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  return options; // Trả về tùy chọn xử lý cho nơi gọi.
} // Kết thúc hàm optionsValue.

function inside(parent, child) { // Hàm inside: kiểm đường dẫn con nằm trong đúng thư mục cha.
  const relative = path.relative(parent, child); // Khai báo relative để lưu kết quả path.relative.
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && // Trả về relative bằng chuỗi "" hoặc không có hoặc không đúng kết quả path.isAbsolute và relative khác chuỗi ".." và không có hoặc không đúng kết quả relative.startsWith cho nơi gọi.
    !relative.startsWith('..\\')); // Kiểm tra không có hoặc không đúng kết quả relative.startsWith.
} // Kết thúc hàm inside.

// Đặt dữ liệu Local trong hồ sơ Windows, ngoài thư mục source.
function privateBase(options) { // Hàm privateBase: xử lý privateBase trong mô-đun hiện tại.
  const value = options.localAppData === undefined ? process.env.LOCALAPPDATA : options.localAppData; // Khai báo value để lưu giá trị tùy điều kiện.
  // Drive-absolute local paths only; no UNC, ADS, traversal, or ambiguous Win32
  // trailing dots/spaces. This is lexical validation, not a junction/DACL check.
  if (typeof value !== 'string' || !/^[A-Za-z]:[\\/]/.test(value) || // Kiểm nhóm điều kiện về test, includes, slice, some, split; chỉ chạy nhánh khi biểu thức đúng.
      /[\x00-\x1f<>"|?*]/.test(value) || value.slice(2).includes(':') || // Gọi /[\x00-\x1f<>"|?*]/.test để tiếp tục bước xử lý.
      value.slice(3).split(/[\\/]/).some(part => part === '.' || part === '..' || /[. ]$/.test(part))) { // Gọi .some để tiếp tục bước xử lý.
    throw Error('Local profile requires a valid absolute LOCALAPPDATA path'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  const base = path.resolve(value, 'IoT-CNC'); // Khai báo base để lưu kết quả path.resolve.
  if (inside(sourceRoot, base)) throw Error('Local profile storage must be outside source'); // Chỉ xử lý nhánh này khi kết quả kiểm đường dẫn con nằm trong đúng thư mục cha.
  return base; // Trả về base cho nơi gọi.
} // Kết thúc hàm privateBase.

// Nạp cấu hình broker/topic/đường dẫn; không nạp mật khẩu tại đây.
function loadMqttProfile(name = 'hivemq', options = {}) { // Hàm loadMqttProfile: nạp cấu hình broker, thiết bị và thư mục theo profile.
  profileName(name); // Gọi profileName để tiếp tục bước xử lý.
  optionsValue(options); // Gọi optionsValue để tiếp tục bước xử lý.
  const shared = { // Khai báo shared để lưu đối tượng dữ liệu.
    schemaVersion: 1, name, // Đặt trường phiên bản định dạng của đối tượng dữ liệu hoặc cấu hình.
    topicRoot: config.topicRoot, deviceId: config.deviceId, // Đặt trường topicRoot của đối tượng dữ liệu hoặc cấu hình.
    nodeRed: {host: '127.0.0.1', port: config.nodeRedPort}, // Đặt trường nodeRed của đối tượng dữ liệu hoặc cấu hình.
    serial: {host: '127.0.0.1', port: 4000, receiveOnly: true} // Đặt trường serial của đối tượng dữ liệu hoặc cấu hình.
  }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  let runtimeDir, logsDir, paths, broker, credentialFiles = null, brokerFiles = null; // Khai báo thư mục dữ liệu khi chạy cho bước xử lý sau; Khai báo thư mục log cho bước xử lý sau; Khai báo các đường dẫn cho bước xử lý sau; Khai báo broker MQTT cho bước xử lý sau; Khai báo credentialFiles để lưu null; Khai báo…
  if (name === 'hivemq') { // Chỉ xử lý nhánh này khi tên mục bằng chuỗi "hivemq".
    runtimeDir = path.join(root, 'runtime'); // Cập nhật thư mục dữ liệu khi chạy bằng kết quả path.join.
    logsDir = path.join(root, 'logs'); // Cập nhật thư mục log bằng kết quả path.join.
    broker = {esp32Host: config.broker, windowsHost: config.broker, port: config.brokerPort, // Cập nhật broker MQTT bằng đối tượng dữ liệu.
      authentication: 'anonymous', esp32Username: null, serverUsername: null}; // Đặt trường authentication của đối tượng dữ liệu hoặc cấu hình.
    paths = {firmwareWorkspace: path.join(root, 'firmware'), // Cập nhật các đường dẫn bằng đối tượng dữ liệu.
      buildsDir: path.join(root, '.tools', 'firmware-builds'), // Đặt trường buildsDir của đối tượng dữ liệu hoặc cấu hình.
      pinFile: path.join(root, 'evidence', 'firmware-build', 'latest.json'), // Đặt trường pinFile của đối tượng dữ liệu hoặc cấu hình.
      privateRoot: null}; // Đặt trường thư mục hồ sơ riêng của đối tượng dữ liệu hoặc cấu hình.
  } else { // Tiếp tục: Chỉ xử lý nhánh này khi tên mục bằng chuỗi "hivemq".
    if (Object.keys(local).length !== Object.keys(expectedLocal).length || // Chỉ xử lý nhánh này khi độ dài dữ liệu khác độ dài dữ liệu hoặc kết quả .some hoặc topicRoot khác topicRoot hoặc mã thiết bị khác mã thiết bị.
        Object.entries(expectedLocal).some(([key, value]) => local[key] !== value) || // Gọi .some để tiếp tục bước xử lý.
        config.topicRoot !== local.topicRoot || config.deviceId !== local.deviceId) { // Tiếp tục đối chiếu topicRoot khác topicRoot.
      throw Error('Local profile definition does not match the approved design'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    const base = privateBase(options), privateRoot = path.join(base, 'profiles', 'local'); // Khai báo base để lưu kết quả privateBase; Khai báo thư mục hồ sơ riêng để lưu kết quả path.join.
    runtimeDir = path.join(privateRoot, 'runtime'); // Cập nhật thư mục dữ liệu khi chạy bằng kết quả path.join.
    logsDir = path.join(privateRoot, 'logs'); // Cập nhật thư mục log bằng kết quả path.join.
    shared.nodeRed.port = local.nodeRedPort; // Cập nhật cổng mạng bằng nodeRedPort.
    broker = {esp32Host: local.esp32Host, windowsHost: local.windowsHost, port: local.brokerPort, // Cập nhật broker MQTT bằng đối tượng dữ liệu.
      authentication: 'password-file', esp32Username: local.esp32Username, serverUsername: local.serverUsername}; // Đặt trường authentication của đối tượng dữ liệu hoặc cấu hình.
    paths = {privateRoot, firmwareWorkspace: null, buildsDir: path.join(privateRoot, 'builds'), // Cập nhật các đường dẫn bằng đối tượng dữ liệu.
      pinFile: path.join(privateRoot, 'build-pin.json')}; // Đặt trường pinFile của đối tượng dữ liệu hoặc cấu hình.
    credentialFiles = { // Cập nhật credentialFiles bằng đối tượng dữ liệu.
      esp32: path.join(base, 'mosquitto', 'client-secrets', 'cnc_esp32.dpapi'), // Đặt trường esp32 của đối tượng dữ liệu hoặc cấu hình.
      server: path.join(base, 'mosquitto', 'client-secrets', 'cnc_server.dpapi'), // Đặt trường máy chủ của đối tượng dữ liệu hoặc cấu hình.
      nodeRedKey: path.join(privateRoot, 'node-red-key.dpapi') // Đặt trường nodeRedKey của đối tượng dữ liệu hoặc cấu hình.
    }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    brokerFiles = {config: path.join(base, 'mosquitto', 'mosquitto.local.conf'), // Cập nhật brokerFiles bằng đối tượng dữ liệu.
      passwordFile: path.join(base, 'mosquitto', 'passwords'), acl: path.join(base, 'mosquitto', 'acl')}; // Đặt trường passwordFile của đối tượng dữ liệu hoặc cấu hình.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  return freeze({...shared, broker, credentialFiles, brokerFiles, // Trả về kết quả đóng băng cấu hình để tránh thay đổi ngoài dự kiến cho nơi gọi.
    paths: {...paths, runtimeDir, nodeRedUserDir: runtimeDir, logsDir, // Đặt trường các đường dẫn của đối tượng dữ liệu hoặc cấu hình.
      bridgeStateFile: path.join(runtimeDir, 'bridge-state.json'), // Đặt trường bridgeStateFile của đối tượng dữ liệu hoặc cấu hình.
      lastTelemetryFile: path.join(runtimeDir, 'last-telemetry.json'), // Đặt trường lastTelemetryFile của đối tượng dữ liệu hoặc cấu hình.
      // Shared ownership locks intentionally prevent simultaneous profiles.
      lockDir: path.join(root, 'runtime')}}); // Đặt trường lockDir của đối tượng dữ liệu hoặc cấu hình.
} // Kết thúc hàm loadMqttProfile.

// Tính đường dẫn staging/build riêng từ build ID đã kiểm tra.
function resolveLocalFirmwarePaths(buildId, options = {}) { // Hàm resolveLocalFirmwarePaths: tính các đường dẫn build Local từ mã build đã kiểm tra.
  if (typeof buildId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(buildId)) { // Chỉ xử lý nhánh này khi kiểu dữ liệu của mã build khác chuỗi "string" hoặc không có hoặc không đúng kết quả /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test.
    throw Error('Invalid Local build ID'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  const profile = loadMqttProfile('local', options); // Khai báo hồ sơ cấu hình để lưu kết quả nạp cấu hình broker, thiết bị và thư mục theo profile.
  const buildDir = path.join(profile.paths.buildsDir, buildId); // Khai báo buildDir để lưu kết quả path.join.
  return freeze({buildId, buildDir, firmwareWorkspace: path.join(buildDir, 'firmware'), // Trả về kết quả đóng băng cấu hình để tránh thay đổi ngoài dự kiến cho nơi gọi.
    manifestFile: path.join(buildDir, 'manifest.json'), // Đặt trường tệp kê hash của đối tượng dữ liệu hoặc cấu hình.
    wokwiConfig: path.join(buildDir, 'firmware', 'wokwi.toml')}); // Đặt trường wokwiConfig của đối tượng dữ liệu hoặc cấu hình.
} // Kết thúc hàm resolveLocalFirmwarePaths.

module.exports = {loadMqttProfile, profileNameFromArgs, resolveLocalFirmwarePaths}; // Cập nhật exports bằng đối tượng dữ liệu.
