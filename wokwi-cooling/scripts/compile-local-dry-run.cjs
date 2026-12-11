'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
// Plan only. This module has no executor, subprocess, provisioning or file I/O
// dependency beyond loading two public descriptors and the pinned metadata.
const path=require('node:path').win32; // Khai báo đường dẫn để lưu win32.
const {loadMqttProfile,resolveLocalFirmwarePaths}=require('./mqtt-profile.cjs'); // Nạp ./mqtt-profile.cjs để sử dụng loadMqttProfile, resolveLocalFirmwarePaths.
const prepared=require('../evidence/toolchain/prepared.json'); // Nạp ../evidence/toolchain/prepared.json để sử dụng prepared.
const root=path.resolve(__dirname,'..'); // Khai báo thư mục gốc để lưu kết quả path.resolve.
const libraries=['OneWire@2.3.8','DallasTemperature@4.0.4','PubSubClient@2.8.0','ArduinoJson@7.3.1']; // Khai báo libraries để lưu danh sách 4 mục.

function freeze(value){ // Hàm freeze: đóng băng cấu hình để tránh thay đổi ngoài dự kiến.
  if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);} // Chỉ xử lý nhánh này khi value và kiểu dữ liệu của value bằng chuỗi "object".
  return value; // Trả về value cho nơi gọi.
} // Kết thúc hàm freeze.
function inside(parent,child){ // Hàm inside: kiểm đường dẫn con nằm trong đúng thư mục cha.
  const relative=path.relative(parent,child); // Khai báo relative để lưu kết quả path.relative.
  return relative!==''&&!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..\\'); // Trả về relative khác chuỗi "" và không có hoặc không đúng kết quả path.isAbsolute và relative khác chuỗi ".." và không có hoặc không đúng kết quả relative.startsWith cho nơi gọi.
} // Kết thúc hàm inside.
function planLocalCompile(buildId,...extra){ // Hàm planLocalCompile: lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch.
  if(extra.length)throw Error('Local dry-run accepts a build ID only'); // Chỉ xử lý nhánh này khi độ dài dữ liệu.
  const profile=loadMqttProfile('local'),source=resolveLocalFirmwarePaths(buildId); // Khai báo hồ sơ cấu hình để lưu kết quả nạp cấu hình broker, thiết bị và thư mục theo profile; Khai báo mã nguồn hoặc nguồn dữ liệu để lưu kết quả tính các đường dẫn build Local từ mã build đã kiểm tra.
  const cli=path.join(root,'.tools','arduino-cli-1.3.1','arduino-cli.exe'); // Khai báo cli để lưu kết quả path.join.
  if(prepared.cli_version!=='1.3.1'||prepared.core!=='esp32:esp32@3.0.7'|| // Kiểm nhóm điều kiện về cli_version, core, fqbn, cli, toLowerCase; chỉ chạy nhánh khi biểu thức đúng.
      prepared.fqbn!=='esp32:esp32:esp32doit-devkit-v1'|| // Tiếp tục đối chiếu fqbn khác chuỗi "esp32:esp32:esp32doit-devkit-v1".
      typeof prepared.cli!=='string'||path.normalize(prepared.cli).toLowerCase()!==cli.toLowerCase()|| // Tiếp tục đối chiếu kiểu dữ liệu của cli khác chuỗi "string".
      !/^[a-f0-9]{64}$/i.test(prepared.cli_sha256)|| // Kiểm tra không có hoặc không đúng kết quả /^[a-f0-9]{64}$/i.test.
      JSON.stringify(prepared.requested_libraries)!==JSON.stringify(libraries))throw Error('Unexpected pinned toolchain metadata'); // Tiếp tục đối chiếu kết quả JSON.stringify khác kết quả JSON.stringify.
  const sourceDir=source.firmwareWorkspace,stagingDir=path.join(source.buildDir,'sketch'); // Khai báo thư mục nguồn để lưu firmwareWorkspace; Khai báo thư mục biên dịch tạm để lưu kết quả path.join.
  const outputDir=path.join(source.buildDir,'build'),cacheDir=path.join(source.buildDir,'cache'); // Khai báo thư mục kết quả để lưu kết quả path.join; Khai báo thư mục bộ đệm biên dịch để lưu kết quả path.join.
  const tempDir=path.join(source.buildDir,'temp'),logsDir=path.join(source.buildDir,'logs'); // Khai báo thư mục tạm để lưu kết quả path.join; Khai báo thư mục log để lưu kết quả path.join.
  const configFile=path.join(source.buildDir,'arduino-cli.yaml'); // Khai báo tệp cấu hình để lưu kết quả path.join.
  const sourceHeader=path.join(sourceDir,'mqtt_private.h'),stagedHeader=path.join(stagingDir,'mqtt_private.h'); // Khai báo sourceHeader để lưu kết quả path.join; Khai báo stagedHeader để lưu kết quả path.join.
  const manifestFile=source.manifestFile,pinFile=profile.paths.pinFile; // Khai báo tệp kê hash để lưu tệp kê hash; Khai báo pinFile để lưu pinFile.
  const downloadsDir=path.join(source.buildDir,'downloads'); // Khai báo downloadsDir để lưu kết quả path.join.
  const privatePaths={sourceDir,stagingDir,outputDir,cacheDir,tempDir,logsDir,configFile,sourceHeader,stagedHeader, // Khai báo privatePaths để lưu đối tượng dữ liệu.
    manifestFile,pinFile,downloadsDir,compileLog:path.join(logsDir,'compile.log'),wokwiConfig:source.wokwiConfig}; // Đặt trường tệp kê hash của đối tượng dữ liệu hoặc cấu hình.
  if(Object.values(privatePaths).some(p=>!inside(profile.paths.privateRoot,p)))throw Error('Local compile path escaped private profile'); // Chỉ xử lý nhánh này khi kết quả .some.
  return freeze({schemaVersion:1,mode:'DRY_RUN_ONLY',status:'PLAN_ONLY_NOT_BUILD_READY',profile:'local',buildId, // Trả về kết quả đóng băng cấu hình để tránh thay đổi ngoài dự kiến cho nơi gọi.
    executed:false,filesCreated:[],paths:{privateRoot:profile.paths.privateRoot,buildDir:source.buildDir,...privatePaths}, // Đặt trường executed của đối tượng dữ liệu hoặc cấu hình.
    toolchain:{cli,declaredVersion:prepared.cli_version,expectedSha256:prepared.cli_sha256, // Đặt trường toolchain của đối tượng dữ liệu hoặc cấu hình.
      core:prepared.core,fqbn:prepared.fqbn,libraries:[...libraries],liveVerificationPerformed:false}, // Đặt trường core của đối tượng dữ liệu hoặc cấu hình.
    commandPreview:{executable:cli,argv:['--config-file',configFile,'compile','--fqbn',prepared.fqbn, // Đặt trường commandPreview của đối tượng dữ liệu hoặc cấu hình.
      '--jobs','2','--warnings','default','--build-path',outputDir,stagingDir],shell:false, // Cung cấp chuỗi "--jobs" cho cấu hình hoặc phép kiểm.
      environmentPolicy:{dropPrefixes:['ARDUINO_'],set:{TMP:tempDir,TEMP:tempDir}}}, // Đặt trường environmentPolicy của đối tượng dữ liệu hoặc cấu hình.
    // Future writer must serialize this as YAML at configFile, not reuse the
    // HiveMQ config. ARDUINO_* env has higher precedence and must be removed.
    cliConfigPreview:{directories:{data:path.join(root,'.tools','arduino-data'), // Đặt trường cliConfigPreview của đối tượng dữ liệu hoặc cấu hình.
      user:path.join(root,'.tools','arduino-user'),downloads:downloadsDir}, // Đặt trường user của đối tượng dữ liệu hoặc cấu hình.
      build_cache:{path:cacheDir,extra_paths:[]},sketch:{always_export_binaries:false}, // Đặt trường build_cache của đối tượng dữ liệu hoặc cấu hình.
      logging:{file:path.join(logsDir,'cli.log'),level:'error'}, // Đặt trường cấu hình ghi log của đối tượng dữ liệu hoặc cấu hình.
      updater:{enable_notification:false},metrics:{enabled:false}}, // Đặt trường updater của đối tượng dữ liệu hoặc cấu hình.
    sourceCopies:['sketch.ino','diagram.json','libraries.txt'].map(name=>({ // Đặt trường sourceCopies của đối tượng dữ liệu hoặc cấu hình.
      from:path.join(sourceDir,name),to:path.join(stagingDir,name),containsCredential:false})), // Đặt trường from của đối tượng dữ liệu hoặc cấu hình.
    temporaryHeaderCopy:{from:sourceHeader,to:stagedHeader,containsCredential:true, // Đặt trường temporaryHeaderCopy của đối tượng dữ liệu hoặc cấu hình.
      requiredPolicy:'CreateNew with private file DACL; compare in RAM; never log/copy to evidence'}, // Đặt trường requiredPolicy của đối tượng dữ liệu hoặc cấu hình.
    cleanup:{alwaysRemoveHeaders:[stagedHeader,sourceHeader],order:'Remove staged copy before scoped source-header callback exits', // Đặt trường cleanup của đối tượng dữ liệu hoặc cấu hình.
      privateArtifactsMayContainCredential:true}, // Đặt trường privateArtifactsMayContainCredential của đối tượng dữ liệu hoặc cấu hình.
    expectedArtifacts:{elf:path.join(outputDir,'sketch.ino.elf'),mergedBin:path.join(outputDir,'sketch.ino.merged.bin')}, // Đặt trường expectedArtifacts của đối tượng dữ liệu hoặc cấu hình.
    pinPolicy:{manifestFile,pinFile,writeInDryRun:false,onFailure:'preserve previous Local pin; never change HiveMQ pin', // Đặt trường pinPolicy của đối tượng dữ liệu hoặc cấu hình.
      publishOnlyAfter:['compiler exit0','ELF/BIN verification','source integrity','both temporary headers removed','private manifest persisted']}, // Đặt trường publishOnlyAfter của đối tượng dữ liệu hoặc cấu hình.
    executionGate:{implemented:false,filesystemPreflightPerformed:false,requiredBeforeExecution:[ // Đặt trường executionGate của đối tượng dữ liệu hoặc cấu hình.
      'Known-folder/realpath/owner/DACL and exclusive working-directory checks', // Cung cấp chuỗi "Known-folder/realpath/owner/DACL an" cho cấu hình hoặc phép kiểm.
      'Verify actual CLI hash, core and libraries against declared pins', // Cung cấp chuỗi "Verify actual CLI hash, core and li" cho cấu hình hoặc phép kiểm.
      'Require Local-hook source; reject stale staging/output/manifest without overwriting', // Cung cấp chuỗi "Require Local-hook source; reject s" cho cấu hình hoặc phép kiểm.
      'Protect working dirs/config/logs/temp/cache/artifacts before credential exposure', // Cung cấp chuỗi "Protect working dirs/config/logs/te" cho cấu hình hoặc phép kiểm.
      'Provision/copy scoped header with cleanup on every failure; verify compiler can read it', // Cung cấp chuỗi "Provision/copy scoped header with c" cho cấu hình hoặc phép kiểm.
      'Capture raw diagnostics privately; emit sanitized metadata only', // Cung cấp chuỗi "Capture raw diagnostics privately; " cho cấu hình hoặc phép kiểm.
      'Honor environment policy; shared installed core/libraries are inputs, never install/update here']} // Cung cấp chuỗi "Honor environment policy; shared in" cho cấu hình hoặc phép kiểm.
  }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc hàm planLocalCompile.

function parseDryRunArgs(args){ // Hàm parseDryRunArgs: kiểm cú pháp tham số lập kế hoạch biên dịch.
  if(!Array.isArray(args)||args.some(a=>typeof a!=='string'))throw Error('Invalid dry-run arguments'); // Chỉ xử lý nhánh này khi không có hoặc không đúng tham số chạy là mảng hoặc kết quả args.some.
  let dry=false,buildId; // Khai báo dry để lưu sai; Khai báo mã build cho bước xử lý sau.
  for(let i=0;i<args.length;i++){ // Lặp các bước xử lý trong giới hạn bộ đếm hoặc điều kiện đã đặt.
    if(args[i]==='--dry-run'&&!dry)dry=true; // Chỉ xử lý nhánh này khi [i] bằng chuỗi "--dry-run" và không có hoặc không đúng dry.
    else if(args[i]==='--build-id'&&buildId===undefined)buildId=args[++i]; // Chỉ xử lý nhánh này khi [i] bằng chuỗi "--build-id" và mã build bằng undefined.
    else throw Error('Only explicit dry-run and one build ID are supported'); // Dừng nhánh xử lý và báo lỗi khi điều kiện không hợp lệ.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(!dry||buildId===undefined)throw Error('Explicit dry-run and one build ID are required'); // Chỉ xử lý nhánh này khi không có hoặc không đúng dry hoặc mã build bằng undefined.
  resolveLocalFirmwarePaths(buildId); // Tính các đường dẫn build Local từ mã build đã kiểm tra.
  return buildId; // Trả về mã build cho nơi gọi.
} // Kết thúc hàm parseDryRunArgs.
if(require.main===module){ // Chỉ xử lý nhánh này khi main bằng mô-đun.
  try{process.stdout.write(JSON.stringify(planLocalCompile(parseDryRunArgs(process.argv.slice(2))),null,2)+'\n');} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  catch{process.stderr.write('Local compile dry-run rejected (details omitted)\n');process.exitCode=1;} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
} // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
module.exports={planLocalCompile,parseDryRunArgs}; // Cập nhật exports bằng đối tượng dữ liệu.
