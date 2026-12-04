'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {createHash, randomUUID} = require('node:crypto');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {buildFirmware} = require('../scripts/build-firmware.cjs');
const {resolveFirmwareOutput, prepareFirmwareDirectory} = require('../scripts/firmware-output.cjs');
const {loadMqttProfile, resolveLocalFirmwarePaths} = require('../scripts/mqtt-profile.cjs');
const {inspectLocalStaging} = require('../scripts/local-staging.cjs');
const root = path.resolve(__dirname, '..');
const outputNames = ['diagram.json', 'libraries.txt', 'sketch.ino'];
const hash = data => createHash('sha256').update(data).digest('hex');
const owned = new Set();
const evidence = [];
const local = process.platform === 'win32' ? loadMqttProfile('local') : null;
const newParents = local ? [path.dirname(local.paths.privateRoot), local.paths.privateRoot, local.paths.buildsDir].filter(p => !fs.existsSync(p)) : [];

function normalizeLocalSource(source){
  const header=source.match(/\n\/\/ BEGIN LOCAL MQTT PRIVATE HEADER[\s\S]*?\/\/ END LOCAL MQTT PRIVATE HEADER/g);
  assert.equal(header?.length,1);
  assert.ok(header[0].includes('#include "mqtt_private.h"'));
  for(const name of ['CNC_MQTT_USERNAME','CNC_MQTT_PASSWORD']){
    assert.ok(header[0].includes('#ifndef '+name));
    assert.ok(header[0].includes('static_assert(sizeof('+name+') > 1'));
  }
  assert.equal((source.match(/mqtt\.connect\(/g)||[]).length,1);
  const authenticated='mqtt.connect(clientId.c_str(),CNC_MQTT_USERNAME,CNC_MQTT_PASSWORD,tStatus,1,true,offline)';
  assert.ok(source.includes(authenticated));
  const cfg=require('../config.json');
  assert.ok(source.includes('const char* BROKER = "host.wokwi.internal";'));
  assert.ok(source.includes('mqtt.setServer(BROKER,1883)'));
  return source.replace(header[0],'')
    .replace('const char* BROKER = "host.wokwi.internal";',`const char* BROKER = ${JSON.stringify(cfg.broker)};`)
    .replace('mqtt.setServer(BROKER,1883)',`mqtt.setServer(BROKER,${cfg.brokerPort})`)
    .replace(authenticated,'mqtt.connect(clientId.c_str(),tStatus,1,true,offline)');
}

function fresh() {
  const buildId = 'output-check-' + randomUUID().replaceAll('-', '');
  const selected = resolveLocalFirmwarePaths(buildId);
  owned.add(selected.buildDir);
  return {buildId, ...selected};
}

test.after(() => {
  for (const directory of owned) {
    // Only unique IDs created by this test; never recursively remove a shared
    // profile/builds directory or a resolved junction target.
    const target = path.resolve(directory);
    assert.equal(path.dirname(target).toLowerCase(), local.paths.buildsDir.toLowerCase());
    assert.match(path.basename(target), /^output-check-[0-9a-f]{32}$/);
    if (!fs.existsSync(target)) continue;
    const stat = fs.lstatSync(target);
    if (stat.isSymbolicLink()) fs.unlinkSync(target);
    else {
      assert.equal(fs.realpathSync.native(target).toLowerCase(), target.toLowerCase());
      fs.rmSync(target, {recursive: true});
    }
  }
  for (const directory of newParents.reverse()) {
    // Non-recursive: preserve anything another actor may have added.
    if (fs.existsSync(directory) && fs.readdirSync(directory).length === 0) fs.rmdirSync(directory);
  }
  if (evidence.length) console.log('LOCAL_OUTPUT_EVIDENCE ' + JSON.stringify({outputs: evidence, own_build_directories_removed: true}));
});

test('default and explicit HiveMQ still generate the same three pinned files without touching disk', () => {
  const writes = [];
  const fakeFs = Object.create(fs);
  fakeFs.writeFileSync = (file, data) => writes.push({file, bytes: Buffer.from(data)});
  fakeFs.copyFileSync = (from, file) => writes.push({file, bytes: fs.readFileSync(from)});
  const module = {exports: {}};
  const allowed = {
    'node:fs': fakeFs, 'node:path': path, '../config.json': require('../config.json'),
    './serial-instrumentation.cjs': require('../scripts/serial-instrumentation.cjs'),
    './firmware-output.cjs': {resolveFirmwareOutput, prepareFirmwareDirectory}
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'scripts/build-firmware.cjs'), 'utf8'), {
    module, __dirname: path.join(root, 'scripts'), require(id) {
      if (!Object.hasOwn(allowed, id)) throw Error('Unexpected generator dependency');
      return allowed[id];
    }
  });
  for (const options of [undefined, {profile: 'hivemq'}]) {
    writes.length = 0;
    module.exports.buildFirmware(options);
    assert.equal(writes.length, 3);
    for (const {file, bytes} of writes) {
      assert.equal(path.dirname(file), path.join(root, 'firmware'));
      assert.ok(outputNames.includes(path.basename(file)));
      assert.equal(hash(bytes), hash(fs.readFileSync(file)));
    }
  }
});

test('unknown profile, secret fields, invalid build ID and output redirection are rejected', {skip: process.platform !== 'win32'}, () => {
  const selected = fresh();
  for (const options of [null, {profile: ''}, {profile: 'other'}, {profile: 'local'},
    {profile: 'local', buildId: '../escape'}, {profile: 'local', buildId: selected.buildId, password: 'test-only-marker'},
    {profile: 'hivemq', outputDir: selected.firmwareWorkspace},
    {profile: 'local', buildId: selected.buildId, outputDir: path.join(root, 'firmware')},
    {profile: 'local', buildId: selected.buildId, outputDir: path.join(root, 'evidence/firmware-build')},
    {profile: 'local', buildId: selected.buildId, outputDir: path.join(local.paths.buildsDir, 'other/firmware')}]) {
    assert.throws(() => buildFirmware(options));
  }
  assert.equal(fs.existsSync(selected.buildDir), false);
});

test('real Local generation adds only the private header host CONNECT hook and touches no pin', {skip: process.platform !== 'win32'}, () => {
  const selected = fresh();
  const pin = path.join(root, 'evidence/firmware-build/latest.json');
  const before = hash(fs.readFileSync(pin));
  const source = buildFirmware({profile: 'local', buildId: selected.buildId, outputDir: selected.firmwareWorkspace});
  assert.equal(path.basename(selected.firmwareWorkspace), 'firmware');
  assert.equal(path.relative(root, selected.firmwareWorkspace).startsWith('..' + path.sep), true);
  assert.deepEqual(fs.readdirSync(selected.firmwareWorkspace).sort(), outputNames);
  const files = {};
  for (const name of outputNames) {
    const bytes = fs.readFileSync(path.join(selected.firmwareWorkspace, name));
    files[name] = hash(bytes);
    const comparable=name==='sketch.ino'?Buffer.from(normalizeLocalSource(bytes.toString('utf8'))):bytes;
    assert.equal(hash(comparable), hash(fs.readFileSync(path.join(root, 'firmware', name))));
  }
  assert.equal(hash(Buffer.from(source)), files['sketch.ino']);
  assert.equal(hash(fs.readFileSync(pin)), before);
  assert.equal(fs.existsSync(local.paths.pinFile), false);
  assert.equal(fs.existsSync(selected.manifestFile), false);
  assert.equal(fs.existsSync(selected.wokwiConfig), false);
  assert.equal(fs.existsSync(path.join(selected.firmwareWorkspace,'mqtt_private.h')),false);
  assert.ok(!source.includes('broker.hivemq.com'));
  const acl = inspectLocalStaging(selected.buildId);
  assert.equal(acl.directories.length,4);
  assert.ok(acl.directories.every(directory => directory.verified && directory.protected && directory.rules.length === 2));
  evidence.push({buildId: selected.buildId, workspace: selected.firmwareWorkspace, files,
    normalized_sketch_sha256:hash(Buffer.from(normalizeLocalSource(source))),dacl:acl.directories,
    content:'Local host and mandatory external-header CONNECT hook only; no header or credentials provisioned; NOT compiled/tested Local firmware'});
});

function hookHarness(selected, mutate=source=>source){
  const writes=[],imports=[]; let prepares=0;
  const fakeFs=Object.create(fs);
  fakeFs.readFileSync=(file,...args)=>{
    const data=fs.readFileSync(file,...args);
    return path.resolve(file)===path.join(root,'reference/sketch.ino')?mutate(data):data;
  };
  fakeFs.writeFileSync=(file,data,options)=>writes.push({file,bytes:Buffer.from(data),options});
  fakeFs.copyFileSync=(from,file,flags)=>writes.push({file,bytes:fs.readFileSync(from),flags});
  const module={exports:{}};
  const allowed={
    'node:fs':fakeFs,'node:path':path,'../config.json':require('../config.json'),
    './serial-instrumentation.cjs':require('../scripts/serial-instrumentation.cjs'),
    './mqtt-profile.cjs':{loadMqttProfile},
    './firmware-output.cjs':{resolveFirmwareOutput,prepareFirmwareDirectory(){prepares++;return {profile:'local',outputDir:selected.firmwareWorkspace};}}
  };
  vm.runInNewContext(fs.readFileSync(path.join(root,'scripts/build-firmware.cjs'),'utf8'),{
    module,__dirname:path.join(root,'scripts'),require(id){
      imports.push(id);if(!Object.hasOwn(allowed,id))throw Error('Unexpected hook dependency');return allowed[id];
    }
  });
  return {generate:()=>module.exports.buildFirmware({profile:'local',buildId:selected.buildId}),writes,imports,prepares:()=>prepares};
}

test('Local hook has no credential dependency or header provisioning and preserves all other source', {skip: process.platform !== 'win32'}, () => {
  const selected=fresh(),h=hookHarness(selected),source=h.generate();
  assert.equal(h.prepares(),1);
  assert.deepEqual(h.writes.map(w=>path.basename(w.file)).sort(),outputNames);
  assert.ok(h.writes.every(w=>path.dirname(w.file)===selected.firmwareWorkspace));
  assert.ok(!h.imports.some(id=>/credentials|dpapi|child_process/.test(id)));
  assert.equal(hash(Buffer.from(normalizeLocalSource(source))),hash(fs.readFileSync(path.join(root,'firmware/sketch.ino'))));
  assert.equal(fs.existsSync(selected.buildDir),false);
});

test('Local hook rejects missing or duplicate header broker port CONNECT anchors before staging', {skip: process.platform !== 'win32'}, () => {
  const selected=fresh(),cfg=require('../config.json');
  const anchors=[['header','#include <PubSubClient.h>'],['broker',`const char* BROKER = ${JSON.stringify(cfg.broker)};`],
    ['port',`mqtt.setServer(BROKER,${cfg.brokerPort})`],['CONNECT','mqtt.connect(clientId.c_str(),tStatus,1,true,offline)']];
  for(const [name,anchor] of anchors)for(const variant of ['missing','duplicate']){
    const h=hookHarness(selected,source=>source.replace(anchor,variant==='missing'?'':anchor+'\n'+anchor));
    const expected=name==='port' && variant==='missing'
      ?'Original firmware changed; cannot patch safely: mqtt.setServer(BROKER,1883)'
      :'Local MQTT hook requires exactly one '+name+' anchor';
    assert.throws(h.generate,{message:expected});
    assert.equal(h.prepares(),0);assert.equal(h.writes.length,0);
  }
  assert.equal(fs.existsSync(selected.buildDir),false);
});

test('HiveMQ needs no DACL helper; Local helper failure aborts before any file write', {skip: process.platform !== 'win32'}, () => {
  let calls=0, writes=0;
  const outputModule={exports:{}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'scripts/firmware-output.cjs'),'utf8'),{
    module:outputModule,__dirname:path.join(root,'scripts'),require(id){
      if(id==='node:fs')return fs;
      if(id==='node:path')return path;
      if(id==='./mqtt-profile.cjs')return {resolveLocalFirmwarePaths};
      if(id==='./local-staging.cjs')return {prepareLocalStaging(){calls++;throw Object.assign(Error('ACL rejected'),{code:'ACL_REJECTED'});}};
      throw Error('Unexpected dependency');
    }
  });
  assert.equal(outputModule.exports.prepareFirmwareDirectory().profile,'hivemq');
  assert.equal(calls,0);
  const fakeFs=Object.create(fs);
  fakeFs.writeFileSync=()=>writes++;
  fakeFs.copyFileSync=()=>writes++;
  const generator={exports:{}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'scripts/build-firmware.cjs'),'utf8'),{
    module:generator,__dirname:path.join(root,'scripts'),require(id){
      if(id==='node:fs')return fakeFs;
      if(id==='node:path')return path;
      if(id==='../config.json')return require('../config.json');
      if(id==='./mqtt-profile.cjs')return {loadMqttProfile};
      if(id==='./serial-instrumentation.cjs')return require('../scripts/serial-instrumentation.cjs');
      if(id==='./firmware-output.cjs')return outputModule.exports;
      throw Error('Unexpected generator dependency');
    }
  });
  const selected=fresh();
  assert.throws(()=>generator.exports.buildFirmware({profile:'local',buildId:selected.buildId}),{code:'ACL_REJECTED'});
  assert.equal(calls,1);assert.equal(writes,0);
  assert.equal(fs.existsSync(selected.buildDir),false);
});

test('an existing Local build is refused without overwriting files or accepting old staging', {skip: process.platform !== 'win32'}, () => {
  const selected = fresh();
  buildFirmware({profile: 'local', buildId: selected.buildId});
  const file = path.join(selected.firmwareWorkspace, 'sketch.ino');
  const before = hash(fs.readFileSync(file));
  assert.throws(() => buildFirmware({profile: 'local', buildId: selected.buildId}), {code: 'EEXIST'});
  assert.equal(hash(fs.readFileSync(file)), before);
  const empty = fresh(); fs.mkdirSync(empty.buildDir);
  assert.throws(() => buildFirmware({profile: 'local', buildId: empty.buildId}), {code: 'EEXIST'});
  assert.deepEqual(fs.readdirSync(empty.buildDir), []);
});

test('one concurrent pair for the same Local ID has exactly one generator winner', {skip: process.platform !== 'win32'}, async () => {
  const selected=fresh();
  const code="try{require('./scripts/build-firmware.cjs').buildFirmware({profile:'local',buildId:process.argv[1]});console.log('CREATED')}catch(e){if(e.code==='EEXIST')console.log('EEXIST');else{console.log('FAILED');process.exitCode=1}}";
  const run=async()=>{
    const result=await promisify(execFile)(process.execPath,['-e',code,selected.buildId],{cwd:root,windowsHide:true,timeout:30000});
    assert.equal(result.stderr,'');return result.stdout.trim();
  };
  const results=await Promise.all([run(),run()]);
  assert.deepEqual(results.sort(),['CREATED','EEXIST']);
  assert.deepEqual(fs.readdirSync(selected.firmwareWorkspace).sort(),outputNames);
  for(const name of outputNames){
    const data=fs.readFileSync(path.join(selected.firmwareWorkspace,name));
    assert.equal(hash(name==='sketch.ino'?Buffer.from(normalizeLocalSource(data.toString('utf8'))):data),hash(fs.readFileSync(path.join(root,'firmware',name))));
  }
  assert.ok(inspectLocalStaging(selected.buildId).directories.every(directory=>directory.verified && directory.protected));
  console.log('EXCLUSIVE_GENERATOR_EVIDENCE '+JSON.stringify({buildId:selected.buildId,results,one_pair_only:true}));
});

test('an ancestor junction is rejected before writing through it', {skip: process.platform !== 'win32'}, () => {
  const fixture = fs.mkdtempSync(path.join(path.dirname(path.dirname(local.paths.privateRoot)), 'output-guard-'));
  const target = path.join(fixture, 'redirect');
  const link = path.join(fixture, 'IoT-CNC/profiles/local');
  try {
    fs.mkdirSync(target);
    fs.mkdirSync(path.dirname(link), {recursive: true});
    fs.symlinkSync(target, link, 'junction');
    const buildDir = path.join(link, 'builds/probe');
    const module = {exports: {}};
    vm.runInNewContext(fs.readFileSync(path.join(root, 'scripts/firmware-output.cjs'), 'utf8'), {
      module, __dirname: path.join(root, 'scripts'), require(id) {
        if (id === 'node:fs') return fs;
        if (id === 'node:path') return path;
        if (id === './mqtt-profile.cjs') return {resolveLocalFirmwarePaths: () => ({buildDir, firmwareWorkspace: path.join(buildDir, 'firmware')})};
        throw Error('Unexpected output helper dependency');
      }
    });
    assert.throws(() => module.exports.prepareFirmwareDirectory({profile: 'local', buildId: 'probe'}), /link or unexpected path/);
    assert.deepEqual(fs.readdirSync(target), []);
  } finally {
    if (fs.existsSync(link)) fs.unlinkSync(link);
    const approvedParent = path.dirname(path.dirname(local.paths.privateRoot));
    assert.equal(path.dirname(path.resolve(fixture)), approvedParent);
    assert.match(path.basename(fixture), /^output-guard-[A-Za-z0-9_-]+$/);
    assert.equal(fs.realpathSync.native(fixture).toLowerCase(), path.resolve(fixture).toLowerCase());
    fs.rmSync(fixture, {recursive: true});
  }
});
