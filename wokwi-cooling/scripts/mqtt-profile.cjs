'use strict';

// Pure descriptors only. Importing/calling this module does not start a runtime,
// inspect private files, provision credentials, or select an existing build.
const path = require('node:path').win32;
const config = require('../config.json');
const local = require('../profiles/local.json');
const root = path.resolve(__dirname, '..');
const sourceRoot = path.resolve(root, '..');
const expectedLocal = {
  schemaVersion: 1, name: 'local',
  esp32Host: 'host.wokwi.internal', windowsHost: '127.0.0.1', brokerPort: 1883,
  esp32Username: 'cnc_esp32', serverUsername: 'cnc_server',
  topicRoot: 'n14/cnc/476196575269685249', deviceId: 'n14-cnc-01',
  nodeRedPort: 1882, serialPort: 4000
};

function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

function profileName(name) {
  if (name !== 'hivemq' && name !== 'local') throw Error('Unsupported MQTT profile');
  return name;
}

// Đọc lựa chọn profile; từ chối chọn trùng hoặc tên không hợp lệ.
function profileNameFromArgs(args = []) {
  if (!Array.isArray(args) || args.some(arg => typeof arg !== 'string')) {
    throw Error('Invalid profile arguments');
  }
  let selected;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith('--profile')) continue;
    if (selected !== undefined) throw Error('Duplicate MQTT profile selection');
    if (arg === '--profile') selected = profileName(args[++i]);
    else if (arg.startsWith('--profile=')) selected = profileName(arg.slice(10));
    else throw Error('Invalid profile argument');
  }
  return selected === undefined ? 'hivemq' : selected;
}

function optionsValue(options) {
  if (!options || typeof options !== 'object' || Array.isArray(options) ||
      Object.keys(options).some(key => key !== 'localAppData')) {
    throw Error('Unsupported profile options');
  }
  return options;
}

function inside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' &&
    !relative.startsWith('..\\'));
}

// Đặt dữ liệu Local trong hồ sơ Windows, ngoài thư mục source.
function privateBase(options) {
  const value = options.localAppData === undefined ? process.env.LOCALAPPDATA : options.localAppData;
  // Drive-absolute local paths only; no UNC, ADS, traversal, or ambiguous Win32
  // trailing dots/spaces. This is lexical validation, not a junction/DACL check.
  if (typeof value !== 'string' || !/^[A-Za-z]:[\\/]/.test(value) ||
      /[\x00-\x1f<>"|?*]/.test(value) || value.slice(2).includes(':') ||
      value.slice(3).split(/[\\/]/).some(part => part === '.' || part === '..' || /[. ]$/.test(part))) {
    throw Error('Local profile requires a valid absolute LOCALAPPDATA path');
  }
  const base = path.resolve(value, 'IoT-CNC');
  if (inside(sourceRoot, base)) throw Error('Local profile storage must be outside source');
  return base;
}

// Nạp cấu hình broker/topic/đường dẫn; không nạp mật khẩu tại đây.
function loadMqttProfile(name = 'hivemq', options = {}) {
  profileName(name);
  optionsValue(options);
  const shared = {
    schemaVersion: 1, name,
    topicRoot: config.topicRoot, deviceId: config.deviceId,
    nodeRed: {host: '127.0.0.1', port: config.nodeRedPort},
    serial: {host: '127.0.0.1', port: 4000, receiveOnly: true}
  };
  let runtimeDir, logsDir, paths, broker, credentialFiles = null, brokerFiles = null;
  if (name === 'hivemq') {
    runtimeDir = path.join(root, 'runtime');
    logsDir = path.join(root, 'logs');
    broker = {esp32Host: config.broker, windowsHost: config.broker, port: config.brokerPort,
      authentication: 'anonymous', esp32Username: null, serverUsername: null};
    paths = {firmwareWorkspace: path.join(root, 'firmware'),
      buildsDir: path.join(root, '.tools', 'firmware-builds'),
      pinFile: path.join(root, 'evidence', 'firmware-build', 'latest.json'),
      privateRoot: null};
  } else {
    if (Object.keys(local).length !== Object.keys(expectedLocal).length ||
        Object.entries(expectedLocal).some(([key, value]) => local[key] !== value) ||
        config.topicRoot !== local.topicRoot || config.deviceId !== local.deviceId) {
      throw Error('Local profile definition does not match the approved design');
    }
    const base = privateBase(options), privateRoot = path.join(base, 'profiles', 'local');
    runtimeDir = path.join(privateRoot, 'runtime');
    logsDir = path.join(privateRoot, 'logs');
    shared.nodeRed.port = local.nodeRedPort;
    broker = {esp32Host: local.esp32Host, windowsHost: local.windowsHost, port: local.brokerPort,
      authentication: 'password-file', esp32Username: local.esp32Username, serverUsername: local.serverUsername};
    paths = {privateRoot, firmwareWorkspace: null, buildsDir: path.join(privateRoot, 'builds'),
      pinFile: path.join(privateRoot, 'build-pin.json')};
    credentialFiles = {
      esp32: path.join(base, 'mosquitto', 'client-secrets', 'cnc_esp32.dpapi'),
      server: path.join(base, 'mosquitto', 'client-secrets', 'cnc_server.dpapi'),
      nodeRedKey: path.join(privateRoot, 'node-red-key.dpapi')
    };
    brokerFiles = {config: path.join(base, 'mosquitto', 'mosquitto.local.conf'),
      passwordFile: path.join(base, 'mosquitto', 'passwords'), acl: path.join(base, 'mosquitto', 'acl')};
  }
  return freeze({...shared, broker, credentialFiles, brokerFiles,
    paths: {...paths, runtimeDir, nodeRedUserDir: runtimeDir, logsDir,
      bridgeStateFile: path.join(runtimeDir, 'bridge-state.json'),
      lastTelemetryFile: path.join(runtimeDir, 'last-telemetry.json'),
      // Shared ownership locks intentionally prevent simultaneous profiles.
      lockDir: path.join(root, 'runtime')}});
}

// Tính đường dẫn staging/build riêng từ build ID đã kiểm tra.
function resolveLocalFirmwarePaths(buildId, options = {}) {
  if (typeof buildId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(buildId)) {
    throw Error('Invalid Local build ID');
  }
  const profile = loadMqttProfile('local', options);
  const buildDir = path.join(profile.paths.buildsDir, buildId);
  return freeze({buildId, buildDir, firmwareWorkspace: path.join(buildDir, 'firmware'),
    manifestFile: path.join(buildDir, 'manifest.json'),
    wokwiConfig: path.join(buildDir, 'firmware', 'wokwi.toml')});
}

module.exports = {loadMqttProfile, profileNameFromArgs, resolveLocalFirmwarePaths};
