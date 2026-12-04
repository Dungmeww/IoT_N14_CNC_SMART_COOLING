'use strict';
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {loadMqttProfile, resolveLocalFirmwarePaths} = require('./mqtt-profile.cjs');

function stagingOperation(operation, buildId) {
  // Local generator and standalone checks share this directory-only API.
  const profile = loadMqttProfile('local');
  const selected = buildId === undefined ? null : resolveLocalFirmwarePaths(buildId);
  if (operation === 'create' && !selected) throw Error('Local staging requires a build ID');
  if (process.platform !== 'win32') throw Error('Local staging requires Windows');
  const executable = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
  const result = spawnSync(executable, ['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass',
    '-File',path.join(__dirname,'local-staging.ps1')], {
    windowsHide: true, stdio: ['pipe','pipe','pipe'], timeout: 15000, maxBuffer: 65536,
    input: JSON.stringify({schemaVersion: 1, operation, buildId: buildId === undefined ? null : buildId,
      expectedRoot: profile.paths.privateRoot})
  });
  if (result.error || result.status !== 0 || result.stderr.length) {
    const error = Error('Local staging operation failed; no raw diagnostics exposed');
    const code = result.stderr?.toString('utf8');
    const allowed = ['INPUT_REJECTED','PATH_REJECTED','ACL_REJECTED','STAGING_EXISTS'];
    error.code = allowed.find(value => code === 'CNC_STAGING_ERROR:' + value) || 'STAGING_FAILED';
    throw error;
  }
  let report;
  try {
    report = JSON.parse(result.stdout.toString('utf8'));
    const expected = [profile.paths.privateRoot, profile.paths.buildsDir];
    if (selected) expected.push(selected.buildDir, selected.firmwareWorkspace);
    if (report.schemaVersion !== 1 || report.operation !== operation || report.verified !== true ||
        !Array.isArray(report.directories) || report.directories.length !== expected.length ||
        report.directories.some((directory, i) => directory.verified !== true || directory.path.toLowerCase() !== expected[i].toLowerCase())) throw Error();
  } catch { throw Error('Invalid Local staging metadata response'); }
  return report; // Metadata only: no secret/header/source/firmware file contents.
}

module.exports = {
  prepareLocalStaging: buildId => stagingOperation('create', buildId),
  inspectLocalStaging: buildId => stagingOperation('inspect', buildId)
};
