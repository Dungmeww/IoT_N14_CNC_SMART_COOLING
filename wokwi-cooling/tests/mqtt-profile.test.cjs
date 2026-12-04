'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path').win32;
const vm = require('node:vm');
const config = require('../config.json');
const definition = require('../profiles/local.json');
const {loadMqttProfile, profileNameFromArgs, resolveLocalFirmwarePaths} = require('../scripts/mqtt-profile.cjs');
const root = path.resolve(__dirname, '..');
const options = {localAppData: 'C:\\Users\\ProfileTest\\AppData\\Local'};

// Only the public definition/configuration and path operations are available.
// Any private file read, socket, subprocess or other import fails the test.
const source = fs.readFileSync(path.join(root, 'scripts', 'mqtt-profile.cjs'), 'utf8');
function isolated(local = definition, env = {}) {
  const module = {exports: {}};
  const imports = [];
  vm.runInNewContext(source, {
    module, __dirname: path.join(root, 'scripts'), process: {env},
    require(id) {
      imports.push(id);
      if (id === 'node:path') return {win32: path};
      if (id === '../config.json') return structuredClone(config);
      if (id === '../profiles/local.json') return structuredClone(local);
      throw Error('Unexpected dependency');
    }
  }, {filename: 'mqtt-profile.cjs'});
  return {api: module.exports, imports};
}

test('default retains HiveMQ config, workspace, pin and shared ownership paths', () => {
  const before = JSON.stringify(config);
  const profile = loadMqttProfile();
  assert.equal(profile.name, 'hivemq');
  assert.equal(profile.broker.esp32Host, config.broker);
  assert.equal(profile.broker.windowsHost, config.broker);
  assert.equal(profile.broker.port, config.brokerPort);
  assert.equal(profile.broker.authentication, 'anonymous');
  assert.equal(profile.topicRoot, config.topicRoot);
  assert.equal(profile.deviceId, config.deviceId);
  assert.equal(profile.nodeRed.port, config.nodeRedPort);
  assert.equal(profile.paths.firmwareWorkspace, path.join(root, 'firmware'));
  assert.equal(profile.paths.runtimeDir, path.join(root, 'runtime'));
  assert.equal(profile.paths.nodeRedUserDir, profile.paths.runtimeDir);
  assert.equal(profile.paths.pinFile, path.join(root, 'evidence', 'firmware-build', 'latest.json'));
  assert.equal(profile.credentialFiles, null);
  assert.equal(JSON.stringify(config), before);
  assert.equal(Object.isFrozen(config), false);
});

test('Local fixes broker roles and isolates data; only ownership locks are shared', () => {
  const local = loadMqttProfile('local', options), original = loadMqttProfile();
  const base = path.join(options.localAppData, 'IoT-CNC');
  const privateRoot = path.join(base, 'profiles', 'local');
  assert.equal(local.broker.esp32Host, 'host.wokwi.internal');
  assert.equal(local.broker.windowsHost, '127.0.0.1');
  assert.equal(local.broker.esp32Username, 'cnc_esp32');
  assert.equal(local.broker.serverUsername, 'cnc_server');
  assert.equal(local.broker.port, 1883);
  assert.equal(local.broker.authentication, 'password-file');
  assert.equal(local.topicRoot, original.topicRoot);
  assert.equal(local.deviceId, original.deviceId);
  assert.equal(local.nodeRed.port, 1882);
  assert.equal(local.serial.port, 4000);
  assert.equal(local.serial.receiveOnly, true);
  assert.equal(local.paths.privateRoot, privateRoot);
  assert.equal(local.paths.firmwareWorkspace, null);
  assert.equal(local.paths.lockDir, original.paths.lockDir);
  for (const key of ['runtimeDir', 'nodeRedUserDir', 'logsDir', 'buildsDir', 'pinFile', 'bridgeStateFile', 'lastTelemetryFile']) {
    assert.ok(local.paths[key].startsWith(privateRoot + '\\'));
    assert.notEqual(local.paths[key], original.paths[key]);
  }
  assert.equal(local.credentialFiles.esp32, path.join(base, 'mosquitto', 'client-secrets', 'cnc_esp32.dpapi'));
  assert.equal(local.credentialFiles.server, path.join(base, 'mosquitto', 'client-secrets', 'cnc_server.dpapi'));
  assert.equal(local.credentialFiles.nodeRedKey, path.join(privateRoot, 'node-red-key.dpapi'));
});

test('profile selection rejects missing, duplicate and unknown names without fallback', () => {
  assert.equal(profileNameFromArgs(['--vscode']), 'hivemq');
  assert.equal(profileNameFromArgs(['--vscode', '--profile', 'local']), 'local');
  assert.equal(profileNameFromArgs(['--profile=hivemq']), 'hivemq');
  for (const args of [['--profile'], ['--profile='], ['--profile', '--vscode'],
    ['--profiles', 'local'], ['--profile=other'], ['--profile=local', '--profile=hivemq']]) {
    assert.throws(() => profileNameFromArgs(args));
  }
  for (const name of ['', null, 'LOCAL', 'other']) assert.throws(() => loadMqttProfile(name));
});

test('Local rejects missing, relative, network, traversal and source-contained storage', () => {
  const {api} = isolated();
  assert.equal(api.loadMqttProfile().name, 'hivemq');
  assert.throws(() => api.loadMqttProfile('local'), /LOCALAPPDATA/);
  for (const localAppData of ['', 'relative', 'C:relative', '\\\\server\\share',
    'C:\\safe\\..\\elsewhere', 'C:\\safe\\file:stream', 'C:\\safe.\\Local',
    'C:\\safe \\Local', 'C:\\bad\u0000path', root, root.toUpperCase().replaceAll('\\', '/')]) {
    assert.throws(() => loadMqttProfile('local', {localAppData}));
  }
  assert.throws(() => loadMqttProfile('local', {...options, password: 'test-only-marker'}), /Unsupported profile options/);
});

test('public definition cannot add secrets or silently change approved host/role/topics', () => {
  for (const changes of [{password: 'test-only-marker'}, {windowsHost: 'unapproved.invalid'},
    {serverUsername: 'cnc_esp32'}, {topicRoot: 'other'}, {brokerPort: 8883}, {serialPort: 4001}]) {
    const {api} = isolated({...definition, ...changes});
    assert.throws(() => api.loadMqttProfile('local', options), error => {
      assert.equal(error.message, 'Local profile definition does not match the approved design');
      assert.ok(!error.message.includes('test-only-marker'));
      return true;
    });
  }
  const missing = {...definition}; delete missing.windowsHost;
  assert.throws(() => isolated(missing).api.loadMqttProfile('local', options));
});

test('Local build paths require an explicit safe ID and firmware leaf; no implicit pin selection', () => {
  const result = resolveLocalFirmwarePaths('20261201T120000Z-probe', options);
  const profile = loadMqttProfile('local', options);
  assert.equal(result.buildDir, path.join(profile.paths.buildsDir, result.buildId));
  assert.equal(path.basename(result.firmwareWorkspace), 'firmware');
  assert.equal(result.wokwiConfig, path.join(result.firmwareWorkspace, 'wokwi.toml'));
  assert.equal(result.manifestFile, path.join(result.buildDir, 'manifest.json'));
  for (const id of [undefined, '', '..', '../escape', 'C:\\escape', 'a/b', 'a:b', 'x'.repeat(65)]) {
    assert.throws(() => resolveLocalFirmwarePaths(id, options), /Invalid Local build ID/);
  }
});

test('descriptors cannot be mutated across calls and do not freeze cached public config', () => {
  const profile = loadMqttProfile('local', options);
  assert.throws(() => {profile.broker.windowsHost = 'other';}, TypeError);
  assert.throws(() => {profile.credentialFiles.server = 'other';}, TypeError);
  assert.throws(() => {profile.paths.lockDir = 'other';}, TypeError);
  assert.equal(loadMqttProfile('local', options).broker.windowsHost, '127.0.0.1');
  assert.equal(Object.isFrozen(config.thermal), false);
});

test('import and all loader operations need no private I/O, runtime modules or ambient services', () => {
  const {api, imports} = isolated(definition, {LOCALAPPDATA: options.localAppData});
  api.loadMqttProfile(); api.loadMqttProfile('local');
  api.profileNameFromArgs(['--profile=local']);
  api.resolveLocalFirmwarePaths('isolated');
  assert.deepEqual(imports, ['node:path', '../config.json', '../profiles/local.json']);
});
