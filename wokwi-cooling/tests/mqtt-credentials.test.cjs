'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {EventEmitter} = require('node:events');
const {PassThrough, Writable} = require('node:stream');
const {execFile, spawn} = require('node:child_process');
const {promisify, inspect} = require('node:util');
const {timingSafeEqual} = require('node:crypto');
const {withMqttCredential} = require('../scripts/mqtt-credentials.cjs');
const script = fs.readFileSync(path.join(__dirname, '../scripts/mqtt-credentials.cjs'), 'utf8');
const redacted = 'MQTT credential operation failed (details redacted)';
// Synthetic non-secret protocol bytes, never used for MQTT/account creation.
const sample = Buffer.from('A'.repeat(43) + '=');

function isolated(mode = 'ok') {
  const module = {exports: {}}, calls = [];
  vm.runInNewContext(script, {
    module, Buffer, __dirname: path.resolve(__dirname, '../scripts'), setTimeout, clearTimeout,
    process: {platform: 'win32', env: {SystemRoot: 'C:\\Windows'}},
    require(id) {
      if (id === 'node:path') return path;
      if (id === './mqtt-profile.cjs') return {loadMqttProfile(name) {
        if (!['hivemq', 'local'].includes(name)) throw Error('unsafe input');
        return {name, broker: {esp32Username: 'cnc_esp32', serverUsername: 'cnc_server'},
          credentialFiles: {esp32: 'C:\\private\\cnc_esp32.dpapi', server: 'C:\\private\\cnc_server.dpapi'}};
      }};
      if (id === 'node:child_process') return {spawn(executable, args, options) {
        const child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough();
        const call = {executable, args, options, input: '', killed: false}; calls.push(call);
        child.kill = () => {call.killed = true;};
        child.stdin = new Writable({write(chunk, encoding, next) {call.input += chunk.toString(); next();}});
        child.stdin.on('finish', () => queueMicrotask(() => {
          if (mode === 'spawnError') child.emit('error', Error('sensitive native error'));
          else if (mode === 'stderr') child.stderr.write(Buffer.from('sensitive native error'));
          else if (mode === 'badFormat') child.stdout.write(Buffer.alloc(44));
          else if (mode === 'overflow') child.stdout.write(Buffer.alloc(100));
          else child.stdout.write(Buffer.from(sample));
          child.emit('close', mode === 'stderr' ? 1 : 0);
        }));
        return child;
      }};
      throw Error('Unexpected dependency');
    }
  }, {filename: 'mqtt-credentials.cjs'});
  return {api: module.exports, calls};
}

test('HiveMQ requests no credential or subprocess; unsupported profile/role fails closed', async () => {
  const {api, calls} = isolated();
  assert.equal(await api.withMqttCredential('hivemq', 'server', credential => credential === null), true);
  for (const [name, role] of [['other', 'server'], ['local', 'admin'], ['local', 'nodeRedKey']]) {
    await assert.rejects(api.withMqttCredential(name, role, () => {throw Error('must not call');}), {message: redacted});
  }
  assert.equal(calls.length, 0);
});

test('private transport carries only role/path in stdin and wipes after async consumption', async () => {
  const {api, calls} = isolated(); let reference;
  await api.withMqttCredential('local', 'server', async credential => {
    reference = credential.password;
    await Promise.resolve();
    assert.ok(Buffer.isBuffer(reference) && reference.length === 44 && reference.some(b => b !== 0));
    assert.equal(credential.username, 'cnc_server');
    assert.equal(JSON.stringify(credential), '{"username":"cnc_server","has_password":true}');
    assert.ok(!inspect(credential).includes('AAAA'));
  });
  assert.ok(reference.every(b => b === 0));
  const call = calls[0];
  assert.equal(call.options.windowsHide, true);
  assert.equal(JSON.stringify(call.options.stdio), '["pipe","pipe","pipe"]');
  assert.ok(!JSON.stringify(call.args).includes('cnc_server.dpapi'));
  assert.equal(call.input, '{"schemaVersion":1,"role":"server","path":"C:\\\\private\\\\cnc_server.dpapi"}');
  assert.ok(!JSON.stringify(call).includes(sample.toString()));
});

test('consumer failure is redacted and its scoped buffer is wiped', async () => {
  const {api} = isolated(); let reference;
  await assert.rejects(api.withMqttCredential('local', 'esp32', credential => {
    reference = credential.password;
    throw Error('consumer error with sensitive data');
  }), {message: redacted});
  assert.ok(reference.every(b => b === 0));
});

test('native errors, unexpected stderr, malformed or excess output never reach consumer', async () => {
  for (const mode of ['spawnError', 'stderr', 'badFormat', 'overflow']) {
    const {api, calls} = isolated(mode); let consumed = false;
    await assert.rejects(api.withMqttCredential('local', 'server', () => {consumed = true;}), {message: redacted});
    assert.equal(consumed, false);
    if (mode === 'overflow') assert.equal(calls[0].killed, true);
  }
});

test('Windows path/DACL gates reject wrong owner, broad rights, missing files and junctions; fixture cleaned', {skip: process.platform !== 'win32'}, async () => {
  const executable = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
  // This script prints only counts/fixed diagnostics. No credential read here.
  let result;
  try {
    result = await promisify(execFile)(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', path.join(__dirname, 'mqtt-dpapi-checks.ps1')], {windowsHide: true, timeout: 20000});
  } catch { assert.fail('Windows metadata checks failed (details redacted)'); }
  assert.equal(result.stderr, '');
  assert.equal(result.stdout.trim(), 'CHECKS_PASS:14;FIXTURE_REMOVED:True');
});

test('real pipe entry rejects redirected paths, swapped roles and extra fields without secret output', {skip: process.platform !== 'win32'}, async () => {
  const profile = require('../scripts/mqtt-profile.cjs').loadMqttProfile('local');
  const requests = [
    [{schemaVersion: 1, role: 'server', path: profile.credentialFiles.esp32}, 'PATH_REJECTED'],
    [{schemaVersion: 1, role: 'esp32', path: path.join(__dirname, 'not-a-credential')}, 'PATH_REJECTED'],
    [{schemaVersion: 1, role: 'nodeRedKey', path: profile.credentialFiles.nodeRedKey}, 'INPUT_REJECTED'],
    [{schemaVersion: 1, role: 'server', path: profile.credentialFiles.server, password: 'test-only-marker'}, 'INPUT_REJECTED']
  ];
  for (const [request, code] of requests) {
    const observed = await new Promise((resolve, reject) => {
      const executable = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
      const child = spawn(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-File', path.resolve(__dirname, '../scripts/read-mqtt-dpapi.ps1')], {windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']});
      let stdoutBytes = 0, errorMatches = false;
      const errors = [];
      const timer = setTimeout(() => child.kill(), 20000);
      child.stdout.on('data', chunk => {stdoutBytes += chunk.length; chunk.fill(0);});
      child.stderr.on('data', chunk => errors.push(chunk));
      child.on('error', () => {clearTimeout(timer); reject(Error('Pipe check failed (redacted)'));});
      child.stdin.on('error', () => child.kill());
      child.on('close', exitCode => {
        clearTimeout(timer);
        const joined = Buffer.concat(errors);
        errorMatches = joined.equals(Buffer.from('CNC_DPAPI_ERROR:' + code));
        joined.fill(0); errors.forEach(chunk => chunk.fill(0));
        resolve({exitCode, stdoutBytes, errorMatches});
      });
      child.stdin.end(JSON.stringify(request));
    });
    assert.ok(observed.exitCode === 1 && observed.stdoutBytes === 0 && observed.errorMatches);
  }
});

// Opt in explicitly: ordinary HiveMQ tests must not require Local accounts.
test('existing ESP32/server DPAPI decrypt under current user, stay distinct and wipe on success/failure', {skip: process.platform !== 'win32' || process.env.CNC_DPAPI_LIVE_TEST !== '1'}, async () => {
  const held = [];
  await withMqttCredential('local', 'esp32', async esp32 => {
    held.push(esp32.password);
    assert.equal(esp32.username, 'cnc_esp32');
    await withMqttCredential('local', 'server', server => {
      held.push(server.password);
      assert.equal(server.username, 'cnc_server');
      assert.ok(esp32.password.length === 44 && server.password.length === 44);
      assert.ok(!timingSafeEqual(esp32.password, server.password));
    });
  });
  assert.ok(held.length === 2 && held.every(buffer => buffer.every(b => b === 0)));
  let failedBuffer;
  await assert.rejects(withMqttCredential('local', 'server', credential => {
    failedBuffer = credential.password;
    throw Error('test consumer rejection');
  }), {message: redacted});
  assert.ok(failedBuffer.every(b => b === 0));
});
