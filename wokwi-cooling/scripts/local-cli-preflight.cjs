'use strict'; // Bật chế độ JavaScript nghiêm ngặt để phát hiện lỗi sớm.
// Reusable read-only gate. Fixed CLI, config, pins and four commands only.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'); // Nạp node:fs để sử dụng fs; Nạp node:path để sử dụng path; Nạp node:crypto để sử dụng crypto.
const {spawn,spawnSync}=require('node:child_process'); // Nạp node:child_process để sử dụng spawn, spawnSync.
const {finished}=require('node:stream/promises'); // Nạp node:stream/promises để sử dụng finished.
const {isDeepStrictEqual}=require('node:util'),yaml=require('js-yaml'); // Nạp node:util để sử dụng isDeepStrictEqual; Nạp js-yaml để sử dụng yaml.
const {planLocalCompile}=require('./compile-local-dry-run.cjs'); // Nạp ./compile-local-dry-run.cjs để sử dụng planLocalCompile.
const {filterLocalCompileEnvironment}=require('./local-cli-environment.cjs'); // Nạp ./local-cli-environment.cjs để sử dụng filterLocalCompileEnvironment.
const error=code=>Object.assign(Error('Local CLI preflight failed (details redacted)'),{code}); // Hàm error: tạo đối tượng lỗi với mã xử lý phù hợp.
const norm=p=>path.resolve(p).toLowerCase(); // Hàm norm: chuẩn hóa đường dẫn tuyệt đối để so sánh không phân biệt hoa thường.
const equalPath=(a,b)=>typeof a==='string'&&path.isAbsolute(a)&&norm(a)===norm(b); // Hàm equalPath: chỉ chấp nhận đường dẫn tuyệt đối trùng đường dẫn đã chuẩn hóa.
const version=v=>String(v).replace(/(\.0)+$/,''); // Hàm version: chuẩn hóa số phiên bản trước khi đối chiếu pin thư viện.
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); // Hàm hash: tính SHA-256 của tệp để đối chiếu tính toàn vẹn.
const codes=new Set(['CLI_INPUT_REJECTED','CLI_PRIVATE_AUDIT_FAILED','CLI_HASH_MISMATCH','CLI_CONFIG_MISMATCH','CLI_VERSION_MISMATCH', // Khai báo codes để lưu kết quả Set.
  'CLI_EFFECTIVE_CONFIG_MISMATCH','CLI_CORE_PIN_MISMATCH','CLI_LIBRARY_PIN_MISMATCH','CLI_READ_FAILED','CLI_INPUTS_CHANGED']); // Cung cấp chuỗi "CLI_EFFECTIVE_CONFIG_MISMATCH" cho cấu hình hoặc phép kiểm.

function audit(plan){ // Hàm audit: kiểm chủ sở hữu, đường dẫn và quyền truy cập.
  const executable=path.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe'); // Khai báo đường dẫn chương trình thực thi để lưu kết quả path.join.
  const r=spawnSync(executable,['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File', // Khai báo r để lưu kết quả spawnSync.
    path.join(__dirname,'local-cli-preflight-audit.ps1')],{windowsHide:true,stdio:['pipe','pipe','pipe'],timeout:20000,maxBuffer:65536, // Gọi path.join để tiếp tục bước xử lý.
    input:JSON.stringify({schemaVersion:1,buildId:plan.buildId,expectedRoot:plan.paths.privateRoot})}); // Đặt trường input của đối tượng dữ liệu hoặc cấu hình.
  if(r.error||r.status!==0||r.stderr.length)throw error('CLI_PRIVATE_AUDIT_FAILED'); // Chỉ xử lý nhánh này khi thông tin lỗi hoặc kết quả trạng thái khác 0 hoặc độ dài dữ liệu.
  try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    const result=JSON.parse(r.stdout.toString()),expected=[plan.paths.configFile,plan.paths.compileLog,plan.cliConfigPreview.logging.file]; // Khai báo kết quả xử lý để lưu kết quả JSON.parse; Khai báo kết quả mong đợi để lưu danh sách 3 mục.
    if(result.status!=='LOCAL_PREFLIGHT_AUDIT_PASS'||result.files.length!==3||result.files.some((f,i)=>f.path!==expected[i]||!f.protected||!f.permissions_verified))throw error('CLI_PRIVATE_AUDIT_FAILED'); // Chỉ xử lý nhánh này khi kết quả trạng thái khác chuỗi "LOCAL_PREFLIGHT_AUDIT_PASS" hoặc độ dài dữ liệu khác 3 hoặc kết quả result.files.some.
    return result.files; // Trả về danh sách tệp cho nơi gọi.
  }catch{throw error('CLI_PRIVATE_AUDIT_FAILED');} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
} // Kết thúc hàm audit.
function inputs(plan){ // Hàm inputs: thu dấu nhận diện các đầu vào biên dịch.
  const rows=[]; // Khai báo các mục dữ liệu để lưu danh sách 0 mục.
  function walk(dir){ // Hàm walk: xử lý walk trong mô-đun hiện tại.
    for(const name of fs.readdirSync(dir).sort()){ // Duyệt từng mục trong kết quả .sort để xử lý độc lập.
      const p=path.join(dir,name),s=fs.lstatSync(p,{bigint:true}); // Khai báo p để lưu kết quả path.join; Khai báo s để lưu kết quả fs.lstatSync.
      rows.push([p,s.isDirectory()?'dir':s.isSymbolicLink()?'link':'file',String(s.size),String(s.mtimeNs)]); // Lưu mục mới vào các mục dữ liệu.
      if(s.isDirectory()&&!s.isSymbolicLink())walk(p); // Chỉ xử lý nhánh này khi kết quả s.isDirectory và không có hoặc không đúng kết quả s.isSymbolicLink.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  } // Kết thúc hàm walk.
  for(const p of [plan.cliConfigPreview.directories.data,plan.cliConfigPreview.directories.user])walk(p); // Duyệt từng mục trong danh sách 2 mục để xử lý độc lập.
  const indexes=['inventory.yaml','library_index.json','library_index.json.sig','package_esp32_index.json','package_index.json','package_index.json.sig'] // Khai báo indexes để lưu kết quả .map.
    .map(name=>hash(path.join(plan.cliConfigPreview.directories.data,name))); // Sử dụng map cho biểu thức đang xử lý.
  return {entries:rows.length,digest:crypto.createHash('sha256').update(JSON.stringify([rows,indexes])).digest('hex')}; // Trả về đối tượng dữ liệu cho nơi gọi.
} // Kết thúc hàm inputs.
async function readCommand(plan,env,args,commands){ // Hàm readCommand: chạy lệnh kiểm công cụ và giữ chẩn đoán trong hồ sơ riêng.
  const entry={command:args.join(' '),exitCode:null};commands.push(entry); // Khai báo entry để lưu đối tượng dữ liệu.
  const file=plan.paths.compileLog; // Khai báo đường dẫn tệp để lưu compileLog.
  if(fs.lstatSync(file).isSymbolicLink()||norm(fs.realpathSync.native(file))!==norm(file))throw error('CLI_PRIVATE_AUDIT_FAILED'); // Chỉ xử lý nhánh này khi kết quả .isSymbolicLink hoặc kết quả norm khác kết quả norm.
  const fd=fs.openSync(file,'r+'); // Khai báo fd để lưu kết quả fs.openSync.
  let log,done,child,timer,failed=false,buffers=[],length=0,data; // Khai báo log cho bước xử lý sau; Khai báo done cho bước xử lý sau; Khai báo tiến trình con cho bước xử lý sau; Khai báo bộ hẹn giờ cho bước xử lý sau; Khai báo failed để lưu sai; Khai báo các bộ đệm để lưu danh sách 0 mục; Khai…
  try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    if(!fs.fstatSync(fd).isFile())throw error('CLI_PRIVATE_AUDIT_FAILED'); // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả .isFile.
    log=fs.createWriteStream(file,{fd,autoClose:false,start:fs.fstatSync(fd).size}); // Cập nhật log bằng kết quả fs.createWriteStream.
    done=finished(log);done.catch(()=>{});log.on('error',()=>{failed=true;child?.kill();}); // Cập nhật done bằng kết quả finished.
    child=spawn(plan.toolchain.cli,['--config-file',plan.paths.configFile,...args], // Cập nhật tiến trình con bằng kết quả spawn.
      {cwd:plan.paths.stagingDir,env,shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']}); // Tạo cấu trúc dữ liệu hoặc cấu hình cho bước xử lý.
    child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false}); // Gọi child.stdout.pipe để tiếp tục bước xử lý.
    child.stdout.on('data',b=>{length+=b.length;if(length>4*1024*1024){failed=true;child.kill();}else buffers.push(Buffer.from(b));}); // Đăng ký xử lý sự kiện data.
    timer=setTimeout(()=>{failed=true;child.kill();},30000); // Cập nhật bộ hẹn giờ bằng kết quả setTimeout.
    entry.exitCode=await new Promise(resolve=>{child.on('error',()=>{failed=true;});child.on('close',resolve);}); // Cập nhật exitCode bằng kết quả Promise.
    if(failed||entry.exitCode!==0)throw error('CLI_READ_FAILED'); // Chỉ xử lý nhánh này khi failed hoặc exitCode khác 0.
    const raw=Buffer.concat(buffers); // Khai báo raw để lưu kết quả Buffer.concat.
    try{data=JSON.parse(raw.toString('utf8'));}finally{raw.fill(0);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
  }catch{failed=true;} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  finally{ // Hoàn tất các tham số của bước xử lý hiện tại.
    clearTimeout(timer);if(log){log.end();try{await done;}catch{failed=true;}} // Hủy bộ hẹn giờ không còn cần dùng.
    try{fs.fsyncSync(fd);}catch{failed=true;}finally{fs.closeSync(fd);} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    buffers.forEach(b=>b.fill(0));buffers=[]; // Gọi buffers.forEach để tiếp tục bước xử lý.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(failed)throw error('CLI_READ_FAILED');return data; // Chỉ xử lý nhánh này khi failed.
} // Kết thúc hàm readCommand.

async function preflightLocalCli(buildId,parent=process.env,...extra){ // Hàm preflightLocalCli: kiểm công cụ, thư viện và quyền trước khi biên dịch Local.
  let before,plan,result,failure; // Khai báo dữ liệu trước thao tác cho bước xử lý sau; Khai báo kế hoạch biên dịch cho bước xử lý sau; Khai báo kết quả xử lý cho bước xử lý sau; Khai báo failure cho bước xử lý sau.
  try{ // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    if(extra.length||process.platform!=='win32')throw error('CLI_INPUT_REJECTED'); // Chỉ xử lý nhánh này khi độ dài dữ liệu hoặc platform khác chuỗi "win32".
    plan=planLocalCompile(buildId); // Cập nhật kế hoạch biên dịch bằng kết quả lập kế hoạch biên dịch Local mà chưa chạy trình biên dịch.
    const env=filterLocalCompileEnvironment(buildId,parent),files=audit(plan); // Khai báo môi trường tiến trình để lưu kết quả lọc biến môi trường và cố định thư mục tạm riêng; Khai báo danh sách tệp để lưu kết quả kiểm chủ sở hữu, đường dẫn và quyền truy cập.
    if(hash(plan.toolchain.cli)!==plan.toolchain.expectedSha256)throw error('CLI_HASH_MISMATCH'); // Chỉ xử lý nhánh này khi kết quả tính SHA-256 để phát hiện thay đổi tệp khác expectedSha256.
    let cfg; // Khai báo cấu hình cho bước xử lý sau.
    try{cfg=yaml.load(fs.readFileSync(plan.paths.configFile,'utf8'),{schema:yaml.JSON_SCHEMA,onWarning(){throw error('CLI_CONFIG_MISMATCH');}});} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
    catch{throw error('CLI_CONFIG_MISMATCH');} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
    if(!isDeepStrictEqual(cfg,plan.cliConfigPreview))throw error('CLI_CONFIG_MISMATCH'); // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả isDeepStrictEqual.
    // Existing indexes are required: never fall into CLI first-run index setup.
    before=inputs(plan);const commands=[]; // Cập nhật dữ liệu trước thao tác bằng kết quả thu dấu nhận diện các đầu vào biên dịch.
    const v=await readCommand(plan,env,['version','--format','json'],commands); // Khai báo v để lưu kết quả chạy lệnh kiểm công cụ và giữ chẩn đoán trong hồ sơ riêng.
    if(v.VersionString!==plan.toolchain.declaredVersion)throw error('CLI_VERSION_MISMATCH'); // Chỉ xử lý nhánh này khi VersionString khác declaredVersion.
    const dump=await readCommand(plan,env,['config','dump','--format','json'],commands),c=dump.config,e=plan.cliConfigPreview; // Khai báo dump để lưu kết quả chạy lệnh kiểm công cụ và giữ chẩn đoán trong hồ sơ riêng; Khai báo c để lưu cấu hình; Khai báo e để lưu cliConfigPreview.
    const fields={}; // Khai báo fields để lưu đối tượng dữ liệu.
    for(const key of ['data','user','downloads'])fields['directories.'+key]=equalPath(c?.directories?.[key],e.directories[key]); // Duyệt từng mục trong danh sách 3 mục để xử lý độc lập.
    fields['build_cache.path']=equalPath(c?.build_cache?.path,e.build_cache.path); // Cập nhật đường dẫn bằng kết quả equalPath.
    fields['build_cache.extra_paths']=!!c?.build_cache&&Object.hasOwn(c.build_cache,'extra_paths')&&(c.build_cache.extra_paths===null||Array.isArray(c.build_cache.extra_paths)&&c.build_cache.extra_paths.length===0); // Cập nhật extra_paths bằng không có hoặc không đúng không có hoặc không đúng build_cache và kết quả Object.hasOwn và extra_paths bằng null hoặc extra_paths là mảng và độ dài dữ liệu bằng 0.
    fields['sketch.always_export_binaries']=c?.sketch?.always_export_binaries===false; // Cập nhật always_export_binaries bằng always_export_binaries bằng sai.
    fields['logging.file']=equalPath(c?.logging?.file,e.logging.file);fields['logging.level']=c?.logging?.level==='error'; // Cập nhật đường dẫn tệp bằng kết quả equalPath.
    fields['updater.enable_notification']=c?.updater?.enable_notification===false;fields['metrics.enabled']=c?.metrics?.enabled===false; // Cập nhật enable_notification bằng enable_notification bằng sai.
    if(!Object.values(fields).every(Boolean))throw error('CLI_EFFECTIVE_CONFIG_MISMATCH'); // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả .every.
    const core=await readCommand(plan,env,['core','list','--format','json'],commands); // Khai báo core để lưu kết quả chạy lệnh kiểm công cụ và giữ chẩn đoán trong hồ sơ riêng.
    const platforms=Array.isArray(core.platforms)?core.platforms.filter(p=>p?.id==='esp32:esp32'):[]; // Khai báo platforms để lưu giá trị tùy điều kiện.
    if(platforms.length!==1||platforms[0].installed_version!==plan.toolchain.core.split('@')[1])throw error('CLI_CORE_PIN_MISMATCH'); // Chỉ xử lý nhánh này khi độ dài dữ liệu khác 1 hoặc installed_version khác 1.
    const lib=await readCommand(plan,env,['lib','list','--format','json'],commands); // Khai báo lib để lưu kết quả chạy lệnh kiểm công cụ và giữ chẩn đoán trong hồ sơ riêng.
    const libraries=plan.toolchain.libraries.map(pin=>{ // Khai báo libraries để lưu kết quả plan.toolchain.libraries.map.
      const [name,wanted]=pin.split('@'),matches=Array.isArray(lib.installed_libraries)?lib.installed_libraries.filter(p=>p?.library?.name===name):[]; // Khai báo dữ liệu để lưu kết quả pin.split; Khai báo matches để lưu giá trị tùy điều kiện.
      return {pin,versionMatches:matches.length===1&&version(matches[0].library.version)===version(wanted), // Trả về đối tượng dữ liệu cho nơi gọi.
        pathMatches:matches.length===1&&equalPath(matches[0].library.install_dir,path.join(e.directories.user,'libraries',name))}; // Đặt trường pathMatches của đối tượng dữ liệu hoặc cấu hình.
    }); // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    if(!libraries.every(l=>l.versionMatches&&l.pathMatches))throw error('CLI_LIBRARY_PIN_MISMATCH'); // Chỉ xử lý nhánh này khi không có hoặc không đúng kết quả libraries.every.
    result={status:'LOCAL_CLI_PREFLIGHT_PASS',buildId,cliSha256:plan.toolchain.expectedSha256,cliVersion:plan.toolchain.declaredVersion, // Cập nhật kết quả xử lý bằng đối tượng dữ liệu.
      core:plan.toolchain.core,libraries,configFields:fields,privateFileAudit:files,commands,rawOutputForwarded:false,compilerCalled:false}; // Đặt trường core của đối tượng dữ liệu hoặc cấu hình.
  }catch(e){failure=error(codes.has(e.code)?e.code:'CLI_READ_FAILED');} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
  finally{ // Hoàn tất các tham số của bước xử lý hiện tại.
    if(before){ // Chỉ xử lý nhánh này khi dữ liệu trước thao tác.
      try{const after=inputs(plan);if(before.digest!==after.digest)failure=error('CLI_INPUTS_CHANGED');else if(result)result.sharedInputs={entries:before.entries,unchanged:true,digest:before.digest};} // Thực hiện thao tác có bắt lỗi và dọn tài nguyên khi cần.
      catch{failure=error('CLI_INPUTS_CHANGED');} // Bắt lỗi để ghi kết quả, từ chối thao tác hoặc dọn tài nguyên.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
  if(failure)throw failure;return Object.freeze(result); // Chỉ xử lý nhánh này khi failure.
} // Kết thúc hàm preflightLocalCli.
module.exports={preflightLocalCli}; // Cập nhật exports bằng đối tượng dữ liệu.
