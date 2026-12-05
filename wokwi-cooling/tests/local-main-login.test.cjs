'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {PassThrough} = require('node:stream');
const fs = require('node:fs');
const {authorizeLocalStart} = require('../scripts/local-main.cjs');

function dialog() {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  return child;
}

test('startup waits for explicit approval and does not pass credentials to the dialog', async () => {
  const child = dialog();
  let opened = false;
  const pending = authorizeLocalStart({dialogPath: 'login.ps1', spawnDialog(executable, args, options) {
    assert.ok(executable.endsWith('powershell.exe'));
    assert.deepEqual(args.slice(-7, -3), ['-File', 'login.ps1', '-AuthorizeLaunch', '-ApprovalToken']);
    child.token = args[args.indexOf('-ApprovalToken') + 1];
    assert.match(child.token, /^[a-f0-9]{32}$/);
    assert.deepEqual(options.stdio, ['ignore', 'pipe', 'ignore']);
    assert.equal(options.windowsHide, false);
    assert.equal(options.env, undefined);
    return child;
  }}).then(() => { opened = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(opened, false);
  child.stdout.write('CNC_LOCAL_AUTHORIZED:' + child.token + '\n');
  child.emit('close', 0, null);
  await pending;
  assert.equal(opened, true);
});

test('cancel, error exit and missing exit code never authorize startup', async () => {
  for (const [code, signal] of [[2, null], [1, null], [null, null], [0, 'SIGTERM']]) {
    const child = dialog();
    const pending = authorizeLocalStart({dialogPath: 'login.ps1', spawnDialog: (executable, args) => {
      child.token = args[args.indexOf('-ApprovalToken') + 1]; return child;
    }});
    const rejected = assert.rejects(pending, /system was not opened/);
    child.stdout.write('CNC_LOCAL_AUTHORIZED:' + child.token + '\n');
    child.emit('close', code, signal);
    await rejected;
  }
});

test('exit zero without the current dialog approval, stale approval and excessive output fail closed', async () => {
  for (const output of ['', 'CNC_LOCAL_AUTHORIZED:stale\n', 'x'.repeat(129)]) {
    const child = dialog();
    const pending = authorizeLocalStart({dialogPath: 'login.ps1', spawnDialog: () => child});
    const rejected = assert.rejects(pending, /system was not opened/);
    child.stdout.write(output);
    child.emit('close', 0, null);
    await rejected;
  }
});

test('dialog spawn errors fail closed', async () => {
  const child = dialog();
  const pending = authorizeLocalStart({dialogPath: 'login.ps1', spawnDialog: () => child});
  const rejected = assert.rejects(pending, /Cannot open login/);
  child.emit('error', Error('private error details'));
  await rejected;
});

test('shutdown signals only its own dialog, removes its marker and cannot accept a late approval', async () => {
  const child = dialog();
  const abort = new AbortController();
  const pending = authorizeLocalStart({dialogPath: 'login.ps1', signal: abort.signal, spawnDialog: (executable, args) => {
    child.token = args[args.indexOf('-ApprovalToken') + 1];
    child.cancelFile = args[args.indexOf('-CancelFile') + 1];
    return child;
  }});
  const rejected = assert.rejects(pending, /system was not opened/);
  abort.abort();
  assert.equal(fs.readFileSync(child.cancelFile, 'utf8'), 'cancel');
  child.stdout.write('CNC_LOCAL_AUTHORIZED:' + child.token + '\n');
  child.emit('close', 0, null);
  await rejected;
  assert.equal(fs.existsSync(child.cancelFile), false);
});

test('already-cancelled startup creates no dialog', async () => {
  const abort = new AbortController();
  abort.abort();
  await assert.rejects(authorizeLocalStart({dialogPath: 'login.ps1', signal: abort.signal,
    spawnDialog: () => { assert.fail('must not spawn'); }}), /system was not opened/);
});
