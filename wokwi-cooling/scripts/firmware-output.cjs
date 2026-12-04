'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {resolveLocalFirmwarePaths} = require('./mqtt-profile.cjs');
const root = path.resolve(__dirname, '..');

function resolveFirmwareOutput(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options) ||
      Object.keys(options).some(key => !['profile', 'buildId', 'outputDir'].includes(key))) {
    throw Error('Unsupported firmware output options');
  }
  const profile = options.profile === undefined ? 'hivemq' : options.profile;
  if (profile === 'hivemq') {
    if (options.buildId !== undefined || options.outputDir !== undefined) {
      throw Error('HiveMQ generator output is fixed; use the Local profile for staging');
    }
    return Object.freeze({profile, outputDir: path.join(root, 'firmware')});
  }
  if (profile !== 'local') throw Error('Unsupported firmware output profile');
  const local = resolveLocalFirmwarePaths(options.buildId);
  const outputDir = local.firmwareWorkspace;
  // An explicit output must match the descriptor exactly, never replace it.
  if (options.outputDir !== undefined && (typeof options.outputDir !== 'string' ||
      !path.isAbsolute(options.outputDir) || path.normalize(options.outputDir).toLowerCase() !== outputDir.toLowerCase())) {
    throw Error('Local firmware output must match the selected build workspace');
  }
  return Object.freeze({profile, outputDir, buildDir: local.buildDir,
    // IoT-CNC/profiles/local/builds/<ID>: five levels below LocalAppData.
    anchor: path.resolve(local.buildDir, '../../../../..')});
}

function assertDirectory(directory) {
  const stat = fs.lstatSync(directory);
  if (stat.isSymbolicLink() || !stat.isDirectory() ||
      fs.realpathSync.native(directory).toLowerCase() !== path.resolve(directory).toLowerCase()) {
    throw Error('Firmware output directory contains a link or unexpected path');
  }
}

function prepareFirmwareDirectory(options = {}) {
  const plan = resolveFirmwareOutput(options);
  if (plan.profile === 'hivemq') return plan;
  // Inspect every existing ancestor before mkdir; do not follow a junction into
  // source or another build. LocalAppData itself must already exist.
  let current = path.parse(plan.anchor).root;
  assertDirectory(current);
  for (const part of path.relative(current, plan.anchor).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    assertDirectory(current);
  }
  const buildsDir = path.dirname(plan.buildDir);
  for (const part of path.relative(plan.anchor, buildsDir).split(path.sep)) {
    current = path.join(current, part);
    // Read-only check. The DACL helper owns all Local directory creation.
    try { assertDirectory(current); }
    catch (error) { if (error.code === 'ENOENT') break; throw error; }
  }
  // Lazy import: HiveMQ never invokes or depends on the Windows helper.
  // Create/verify protected directories before the generator writes any file.
  try { require('./local-staging.cjs').prepareLocalStaging(options.buildId); }
  catch (error) {
    if (error.code === 'STAGING_EXISTS') error.code = 'EEXIST';
    throw error;
  }
  return plan;
}

module.exports = {resolveFirmwareOutput, prepareFirmwareDirectory};
