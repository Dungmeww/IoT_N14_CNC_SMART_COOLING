'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
// Fixed process fixture, never Arduino CLI. Optional header check stays in RAM.
const fs=require('node:fs'),path=require('node:path'),yaml=require('js-yaml'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp js-yaml để sử dụng yaml.
const {isDeepStrictEqual}=require('node:util'); // Nạp node:util để sử dụng isDeepStrictEqual.
let phase='arguments'; // Khai báo phase để lưu chuỗi "arguments".
try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  const args=process.argv.slice(2),mode=args[1],headerRequired=args[2]==='--stub-header'&&args[3]==='required',cliArgs=args.slice(headerRequired?4:2); // Khai báo tham số chạy để lưu kết quả process.argv.slice; Khai báo mode để lưu 1; Khai báo headerRequired để lưu 2 bằng chuỗi "--stub-header" và 3 bằng chuỗi "required"; Khai báo cliArgs để lưu kết quả args.slice.
  if(args[0]!=='--stub-mode'||!['success','failure'].includes(mode))throw Error(); // Chỉ xử lý nhánh này khi 0 khác chuỗi "--stub-mode" hoặc không có hoặc không đúng danh sách có mode.
  const stage=cliArgs.at(-1),build=path.dirname(stage),buildId=path.basename(build),project=path.resolve(__dirname,'../..'); // Khai báo stage để lưu kết quả cliArgs.at; Khai báo build để lưu kết quả path.dirname; Khai báo mã build để lưu kết quả path.basename; Khai báo project để lưu kết quả path.resolve.
  if(path.basename(stage)!=='sketch'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(buildId))throw Error(); // Chỉ xử lý nhánh này khi kết quả path.basename khác chuỗi "sketch" hoặc không có hoặc không đúng kết quả /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test.
  const expectedArgs=['--config-file',path.join(build,'arduino-cli.yaml'),'compile','--fqbn','esp32:esp32:esp32doit-devkit-v1', // Khai báo expectedArgs để lưu danh sách 12 mục.
    '--jobs','2','--warnings','default','--build-path',path.join(build,'build'),stage]; // Cung cấp chuỗi "--jobs" cho cấu hình hoặc phép kiểm.
  if(!isDeepStrictEqual(cliArgs,expectedArgs))throw Error(); // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả isDeepStrictEqual.
  phase='environment'; // Cập nhật phase bằng chuỗi "environment".
  const allow=['PATH','PATHEXT','SYSTEMROOT','WINDIR','COMSPEC','SYSTEMDRIVE','PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS', // Khai báo danh sách cho phép để lưu danh sách 17 mục.
    'HOMEDRIVE','HOMEPATH','LOGONSERVER','USERDOMAIN','USERNAME','USERPROFILE','TMP','TEMP','NODE_V8_COVERAGE']; // Cung cấp chuỗi "HOMEDRIVE" cho cấu hình hoặc phép kiểm.
  const unexpectedKeys=Object.keys(process.env).filter(k=>!allow.includes(k.toUpperCase())); // Khai báo unexpectedKeys để lưu kết quả .filter.
  const envCheck={onlyAllowed:unexpectedKeys.length===0,tmpMatches:process.env.TMP===path.join(build,'temp'),tempMatches:process.env.TEMP===path.join(build,'temp'),coverageDisabled:process.env.NODE_V8_COVERAGE===''}; // Khai báo envCheck để lưu đối tượng dữ liệu.
  const envOk=Object.values(envCheck).every(Boolean); // Khai báo envOk để lưu kết quả .every.
  if(!envOk){process.stderr.write('STUB_ENV_CHECK '+JSON.stringify({...envCheck,unexpectedKeys})+'\n');throw Error();} // Chỉ xử lý nhánh này khi không có hoặc không đúng envOk.
  phase='configuration'; // Cập nhật phase bằng chuỗi "configuration".
  const expectedConfig={directories:{data:path.join(project,'.tools/arduino-data'),user:path.join(project,'.tools/arduino-user'),downloads:path.join(build,'downloads')}, // Khai báo expectedConfig để lưu đối tượng dữ liệu.
    build_cache:{path:path.join(build,'cache'),extra_paths:[]},sketch:{always_export_binaries:false}, // Đặt trường build_cache của đối tượng dữ liệu hoặc cấu hình.
    logging:{file:path.join(build,'logs/cli.log'),level:'error'},updater:{enable_notification:false},metrics:{enabled:false}}; // Đặt trường cấu hình ghi log của đối tượng dữ liệu hoặc cấu hình.
  const cfg=yaml.load(fs.readFileSync(path.join(build,'arduino-cli.yaml'),'utf8'),{schema:yaml.JSON_SCHEMA}); // Khai báo cấu hình để lưu kết quả yaml.load.
  const configOk=isDeepStrictEqual(cfg,expectedConfig); // Khai báo configOk để lưu kết quả isDeepStrictEqual.
  if(!configOk)throw Error(); // Chỉ xử lý nhánh này khi không có hoặc không đúng configOk.
  phase='header_guard'; // Cập nhật phase bằng chuỗi "header_guard".
  let headersMatch=false; // Khai báo headersMatch để lưu sai.
  if(headerRequired){ // Chỉ xử lý nhánh này khi headerRequired.
    let source,staged; // Khai báo mã nguồn hoặc nguồn dữ liệu cho bước xử lý sau; Khai báo staged cho bước xử lý sau.
    try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
      source=fs.readFileSync(path.join(build,'firmware/mqtt_private.h')); // Cập nhật mã nguồn hoặc nguồn dữ liệu bằng kết quả fs.readFileSync.
      staged=fs.readFileSync(path.join(stage,'mqtt_private.h')); // Cập nhật staged bằng kết quả fs.readFileSync.
      const prefix=Buffer.from('#pragma once\n#define CNC_MQTT_USERNAME "cnc_esp32"\n#define CNC_MQTT_PASSWORD "'),suffix=Buffer.from('"\n'); // Khai báo prefix để lưu kết quả Buffer.from; Khai báo suffix để lưu kết quả Buffer.from.
      headersMatch=source.length===prefix.length+44+suffix.length&&source.equals(staged)&& // Cập nhật headersMatch bằng độ dài dữ liệu bằng độ dài dữ liệu cộng 44 cộng độ dài dữ liệu và kết quả source.equals và kết quả .equals và kết quả .equals và [] bằng 61 và kết quả .every.
        source.subarray(0,prefix.length).equals(prefix)&&source.subarray(-suffix.length).equals(suffix)&& // Gọi .equals để tiếp tục bước xử lý.
        source[prefix.length+43]===61&&source.subarray(prefix.length,prefix.length+43).every(b=>b>=65&&b<=90||b>=97&&b<=122||b>=48&&b<=57||b===43||b===47); // Tiếp tục đối chiếu [] bằng 61.
      if(!headersMatch)throw Error(); // Chỉ xử lý nhánh này khi không có hoặc không đúng headersMatch.
    }finally{source?.fill(0);staged?.fill(0);} // Thực hiện thao tác kiểm thử hoặc cầu nối trên đối tượng đã chọn.
  }else if(fs.existsSync(path.join(build,'firmware/mqtt_private.h'))||fs.existsSync(path.join(stage,'mqtt_private.h')))throw Error(); // Chỉ xử lý nhánh này khi đường dẫn đã tồn tại hoặc đường dẫn đã tồn tại.
  process.stdout.write('STUB_STDOUT_PRIVATE_ONLY_v1\n'); // Gọi process.stdout.write để tiếp tục bước xử lý.
  process.stderr.write('STUB_STDERR_PRIVATE_ONLY_v1\n'); // Gọi process.stderr.write để tiếp tục bước xử lý.
  process.stdout.write('STUB_CHECKS '+JSON.stringify({envOk,configOk,headersAbsent:!headerRequired,headersMatch,headerBuffersWiped:headerRequired,compilerCalled:false})+'\n'); // Gọi process.stdout.write để tiếp tục bước xử lý.
  process.exitCode=mode==='failure'?7:0; // Cập nhật exitCode bằng giá trị tùy điều kiện.
}catch{ // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  process.stderr.write('STUB_CONFIGURATION_REJECTED_PRIVATE_ONLY\nSTUB_REJECT_PHASE '+phase+'\n');process.exitCode=90; // Gọi process.stderr.write để tiếp tục bước xử lý.
} // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
