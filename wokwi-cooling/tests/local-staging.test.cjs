'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {randomUUID} = require('node:crypto');
const {loadMqttProfile, resolveLocalFirmwarePaths} = require('../scripts/mqtt-profile.cjs');
const {prepareLocalStaging, inspectLocalStaging} = require('../scripts/local-staging.cjs');
const windows = process.platform === 'win32';
const live = windows && process.env.CNC_STAGING_LOCAL_TEST === '1';
const powershell = path.join(process.env.SystemRoot || 'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe');
const flags = ['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File'];

test('invalid IDs and unsupported requests cannot prepare Local staging', {skip: !windows}, () => {
  for (const id of [undefined, null, '', '../escape', 'C:\\source', 'a/b', {password: 'test-only-marker'}]) {
    assert.throws(() => prepareLocalStaging(id));
  }
});

test('Windows DACL checks cover ownership, inheritance, excess rights, child file and junction', {skip: !windows}, () => {
  const result = spawnSync(powershell,[...flags,path.join(__dirname,'local-staging-checks.ps1')],{windowsHide:true,timeout:15000,maxBuffer:65536});
  assert.ok(!result.error && result.status === 0 && result.stderr.length === 0, 'Metadata fixture checks failed; raw diagnostics suppressed');
  const report = JSON.parse(result.stdout.toString());
  assert.equal(report.checks.length,14);
  assert.equal(report.fixture_removed,true);
  console.log('STAGING_GUARD_EVIDENCE ' + JSON.stringify(report));
});

test('pipe entry refuses source-root redirection and malformed protocol without changing permissions', {skip: !windows}, () => {
  const profile = loadMqttProfile('local');
  for (const [request, expected] of [
    [{schemaVersion:1,operation:'create',buildId:'acl-negative',expectedRoot:path.resolve(__dirname,'..')}, 'PATH_REJECTED'],
    [{schemaVersion:1,operation:'create',buildId:'../escape',expectedRoot:profile.paths.privateRoot}, 'INPUT_REJECTED'],
    [{schemaVersion:1,operation:'create',buildId:null,expectedRoot:profile.paths.privateRoot}, 'INPUT_REJECTED']
  ]) {
    const result=spawnSync(powershell,[...flags,path.resolve(__dirname,'../scripts/local-staging.ps1')],{windowsHide:true,timeout:15000,maxBuffer:65536,input:JSON.stringify(request)});
    assert.ok(!result.error && result.status === 1 && result.stdout.length === 0 && result.stderr.toString() === 'CNC_STAGING_ERROR:' + expected);
  }
});

test('create and inspect real staging; retain protected roots and remove only the empty test build', {skip: !live}, () => {
  const buildId='acl-check-'+randomUUID().replaceAll('-','');
  const selected=resolveLocalFirmwarePaths(buildId);
  const profile=loadMqttProfile('local');
  let owned=false;
  try {
    const created=prepareLocalStaging(buildId); owned=true;
    assert.equal(created.directories.length,4);
    const audited=inspectLocalStaging(buildId);
    for (const directory of audited.directories) {
      assert.equal(directory.verified,true);
      assert.equal(directory.protected,true);
      assert.equal(directory.rules.length,2);
      assert.deepEqual(directory.rules.map(r=>r.sid).sort(), [directory.owner,'S-1-5-18'].sort());
      assert.ok(directory.rules.every(r=>r.rights==='FullControl' && r.type==='Allow' && !r.inherited && r.inheritance==='ContainerInherit, ObjectInherit' && r.propagation==='None'));
    }
    assert.deepEqual(audited.directories.map(d=>d.sddl),created.directories.map(d=>d.sddl));
    assert.deepEqual(fs.readdirSync(selected.firmwareWorkspace),[]);
    assert.deepEqual(fs.readdirSync(selected.buildDir),['firmware']);
    assert.throws(()=>prepareLocalStaging(buildId),{code:'STAGING_EXISTS'});
    assert.deepEqual(inspectLocalStaging(buildId).directories.map(d=>d.sddl),created.directories.map(d=>d.sddl));
    console.log('LOCAL_STAGING_EVIDENCE '+JSON.stringify({buildId,created:created.created,directories:audited.directories,no_header_source_or_artifact_created:true}));
  } finally {
    if (owned) {
      // Non-recursive only: fail safely if any other actor added files.
      assert.equal(path.dirname(selected.buildDir).toLowerCase(),profile.paths.buildsDir.toLowerCase());
      assert.match(path.basename(selected.buildDir),/^acl-check-[0-9a-f]{32}$/);
      assert.equal(fs.realpathSync.native(selected.firmwareWorkspace).toLowerCase(),selected.firmwareWorkspace.toLowerCase());
      fs.rmdirSync(selected.firmwareWorkspace); fs.rmdirSync(selected.buildDir);
    }
  }
  const retained=inspectLocalStaging();
  assert.equal(retained.directories.length,2);
  console.log('RETAINED_STAGING_EVIDENCE '+JSON.stringify({directories:retained.directories,test_build_removed:!fs.existsSync(selected.buildDir)}));
});
