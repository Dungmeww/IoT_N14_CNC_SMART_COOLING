# Node-RED Local's DPAPI credentialSecret only. Never handles MQTT passwords.
Set-StrictMode -Version Latest # Bật kiểm tra PowerShell nghiêm ngặt để phát hiện biến hoặc thuộc tính không hợp lệ.
$ErrorActionPreference='Stop' # Dừng xử lý ngay khi có lỗi để không tiếp tục với dữ liệu chưa được xác minh.
$ProgressPreference='SilentlyContinue' # Tắt thông báo tiến độ để kênh đầu ra chỉ chứa dữ liệu giao thức.
. (Join-Path $PSScriptRoot 'temporary-mqtt-header.ps1') # Hoàn thiện tham số, điều kiện hoặc cấu trúc dữ liệu của bước xử lý.
$raw=$null;$blob=$null;$clear=$null;$output=$null;$stream=$null # Lưu hoặc cập nhật raw cho các bước xử lý tiếp theo.
try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
    if (-not [Console]::IsInputRedirected -or -not [Console]::IsOutputRedirected) {throw 'INPUT_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $line=[Console]::In.ReadToEnd() # Lưu hoặc cập nhật line cho các bước xử lý tiếp theo.
    if ($line.Length -gt 2048) {throw 'INPUT_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $request=$line|ConvertFrom-Json;$keys=@($request.PSObject.Properties.Name) # Đọc JSON thành yêu cầu từ tiến trình gọi để kiểm tra các trường metadata.
    if ($keys.Count -ne 3 -or @($keys|Where-Object {$_ -notin @('schemaVersion','operation','expectedRoot')}).Count -or # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        $request.schemaVersion -ne 1 -or $request.operation -notin @('prepare','read')) {throw 'INPUT_REJECTED'} # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
    $appData=[Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData) # Lưu hoặc cập nhật appData cho các bước xử lý tiếp theo.
    $root=Join-Path $appData 'IoT-CNC\profiles\local';$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value # Xác định thư mục gốc bằng các thành phần đường dẫn đã chọn.
    if (-not [string]::Equals($root,$request.expectedRoot,[StringComparison]::OrdinalIgnoreCase)) {throw 'PATH_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    foreach($parent in @($appData,(Join-Path $appData 'IoT-CNC'),(Join-Path $appData 'IoT-CNC\profiles'))) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        Assert-StagingPath $parent;Assert-StagingParent ([IO.Directory]::GetAccessControl($parent)) $sid # Gọi Assert-StagingPath để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $null=Get-StagingAudit $root $sid # Lưu hoặc cập nhật null cho các bước xử lý tiếp theo.
    $runtime=Join-Path $root 'runtime';$logs=Join-Path $root 'logs';$key=Join-Path $root 'node-red-key.dpapi' # Xác định runtime bằng các thành phần đường dẫn đã chọn.
    if($request.operation -eq 'prepare'){ # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        $null=New-StagingDirectory $runtime $sid;$null=New-StagingDirectory $logs $sid # Lưu hoặc cập nhật null cho các bước xử lý tiếp theo.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $dirs=@(Get-StagingAudit $runtime $sid;Get-StagingAudit $logs $sid) # Lưu hoặc cập nhật dirs cho các bước xử lý tiếp theo.
    Add-Type -AssemblyName System.Security # Nạp kiểu .NET hoặc thư viện Windows cần cho bước xử lý.
    $created=$false # Lưu hoặc cập nhật các tài nguyên vừa tạo cho các bước xử lý tiếp theo.
    if(-not (Test-StagingItemExists $key)){ # Kiểm sự tồn tại của đường dẫn trước khi đọc, tạo hoặc dọn tài nguyên.
        if($request.operation -ne 'prepare'){throw 'KEY_MISSING'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        # Never replace a lost key for an existing encrypted credential store.
        if(Test-StagingItemExists (Join-Path $runtime 'flows_cred.json')){throw 'KEY_MISSING'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $raw=[byte[]]::new(32);$rng=[Security.Cryptography.RandomNumberGenerator]::Create() # Lưu hoặc cập nhật raw cho các bước xử lý tiếp theo.
        try{$rng.GetBytes($raw)}finally{$rng.Dispose()} # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
        $blob=[Security.Cryptography.ProtectedData]::Protect($raw,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser) # Dùng DPAPI của Windows để xử lý bộ đệm đăng nhập trong phạm vi tài khoản hiện tại.
        $stream=[IO.FileStream]::new($key,[IO.FileMode]::CreateNew,[Security.AccessControl.FileSystemRights]'Read, Write', # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
            [IO.FileShare]::Read,4096,[IO.FileOptions]::None,(New-HeaderAcl $sid)) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
        Assert-HeaderAcl ($stream.GetAccessControl()) $sid # Gọi Assert-HeaderAcl để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        $stream.Write($blob,0,$blob.Length);$stream.Flush($true);$stream.Dispose();$stream=$null;$created=$true # Đóng hoặc giải phóng đối tượng sau khi sử dụng.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $attr=[IO.File]::GetAttributes($key) # Lưu hoặc cập nhật attr cho các bước xử lý tiếp theo.
    if(($attr -band [IO.FileAttributes]::Directory) -or ($attr -band [IO.FileAttributes]::ReparsePoint)){throw 'PATH_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $stream=[IO.FileStream]::new($key,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read) # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
    $acl=$stream.GetAccessControl();Assert-HeaderAcl $acl $sid # Đọc danh sách quyền truy cập để kiểm chủ sở hữu và quyền truy cập.
    if($stream.Length -lt 128 -or $stream.Length -gt 4096){throw 'KEY_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $blob=[byte[]]::new([int]$stream.Length);$offset=0 # Lưu hoặc cập nhật blob cho các bước xử lý tiếp theo.
    while($offset -lt $blob.Length){$n=$stream.Read($blob,$offset,$blob.Length-$offset);if($n -eq 0){throw 'KEY_REJECTED'};$offset+=$n} # Lặp thao tác đọc hoặc kiểm tra tới khi đạt điều kiện kết thúc.
    $clear=[Security.Cryptography.ProtectedData]::Unprotect($blob,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser) # Dùng DPAPI của Windows để xử lý bộ đệm đăng nhập trong phạm vi tài khoản hiện tại.
    if($clear.Length -ne 32){throw 'KEY_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    if($request.operation -eq 'read'){ # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        $output=[Text.Encoding]::ASCII.GetBytes([Convert]::ToBase64String($clear));$pipe=[Console]::OpenStandardOutput();$pipe.Write($output,0,$output.Length);$pipe.Flush() # Lưu hoặc cập nhật đường dẫn đầu ra cho các bước xử lý tiếp theo.
    }else{ # Xử lý nhánh thay thế khi điều kiện phía trước không đạt.
        [Console]::Out.WriteLine((@{status='LOCAL_NODE_RED_STORAGE_READY';keyCreated=$created;keyPath=$key;keyProtected=$true; # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
            keySddl=$acl.GetSecurityDescriptorSddlForm('All');directories=$dirs}|ConvertTo-Json -Depth 6 -Compress)) # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    exit 0 # Kết thúc tiến trình với mã kết quả quy định.
}catch{[Console]::Error.Write('Local Node-RED key operation failed (redacted)');exit 1} # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
finally{ # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
    if($stream){$stream.Dispose()} # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
    foreach($bytes in @($raw,$blob,$clear,$output)){if($null -ne $bytes){[Array]::Clear($bytes,0,$bytes.Length)}} # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
