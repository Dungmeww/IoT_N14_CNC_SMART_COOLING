# Private stdin carries header bytes; stdout carries metadata only.
Set-StrictMode -Version Latest # Bật kiểm tra PowerShell nghiêm ngặt để phát hiện biến hoặc thuộc tính không hợp lệ.
$ErrorActionPreference = 'Stop' # Dừng xử lý ngay khi có lỗi để không tiếp tục với dữ liệu chưa được xác minh.
$ProgressPreference = 'SilentlyContinue' # Tắt thông báo tiến độ để kênh đầu ra chỉ chứa dữ liệu giao thức.
. (Join-Path $PSScriptRoot 'local-staging.ps1') # Hoàn thiện tham số, điều kiện hoặc cấu trúc dữ liệu của bước xử lý.
$script:headerCreated = $false # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
$script:headerRemoved = $false # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.

function New-HeaderAcl([string]$Sid) { # Hàm New-HeaderAcl: tạo tài nguyên riêng theo cấu hình đã kiểm tra.
    $acl = [Security.AccessControl.FileSecurity]::new() # Lưu hoặc cập nhật danh sách quyền truy cập cho các bước xử lý tiếp theo.
    $acl.SetOwner([Security.Principal.SecurityIdentifier]::new($Sid)) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    $acl.SetAccessRuleProtection($true,$false) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    foreach ($identity in @($Sid,'S-1-5-18')) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($identity),'FullControl','Allow')) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    return $acl # Trả kết quả cho hàm gọi và kết thúc nhánh hiện tại.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function Assert-HeaderAcl($Acl,[string]$Sid) { # Hàm Assert-HeaderAcl: kiểm điều kiện đường dẫn, quyền hoặc dữ liệu trước khi tiếp tục.
    if ($Acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $Sid -or -not $Acl.AreAccessRulesProtected) { throw 'ACL_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $rules = @($Acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) # Đọc các quy tắc quyền để kiểm chủ sở hữu và quyền truy cập.
    $seen = @{} # Lưu hoặc cập nhật các tài khoản đã kiểm cho các bước xử lý tiếp theo.
    if ($rules.Count -ne 2) { throw 'ACL_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    foreach ($rule in $rules) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        $identity = $rule.IdentityReference.Value # Lưu hoặc cập nhật identity cho các bước xử lý tiếp theo.
        if ($identity -notin @($Sid,'S-1-5-18') -or $seen.ContainsKey($identity) -or $rule.IsInherited -or # Kiểm điều kiện chủ sở hữu hoặc quyền truy cập trước khi dùng tài nguyên.
            $rule.AccessControlType -ne 'Allow' -or $rule.FileSystemRights -ne 'FullControl' -or # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
            $rule.InheritanceFlags -ne 'None' -or $rule.PropagationFlags -ne 'None') { throw 'ACL_REJECTED' } # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
        $seen[$identity] = $true # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function Assert-HeaderBytes([byte[]]$Bytes) { # Hàm Assert-HeaderBytes: kiểm điều kiện đường dẫn, quyền hoặc dữ liệu trước khi tiếp tục.
    $prefix = [Text.Encoding]::ASCII.GetBytes("#pragma once`n#define CNC_MQTT_USERNAME `"cnc_esp32`"`n#define CNC_MQTT_PASSWORD `"") # Lưu hoặc cập nhật prefix cho các bước xử lý tiếp theo.
    if ($Bytes.Length -ne $prefix.Length + 46) { throw 'FORMAT_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    for ($i=0;$i -lt $prefix.Length;$i++) { if ($Bytes[$i] -ne $prefix[$i]) { throw 'FORMAT_REJECTED' } } # Lặp thao tác đọc hoặc kiểm tra tới khi đạt điều kiện kết thúc.
    for ($i=$prefix.Length;$i -lt $prefix.Length+43;$i++) { # Lặp thao tác đọc hoặc kiểm tra tới khi đạt điều kiện kết thúc.
        $b=$Bytes[$i] # Lưu hoặc cập nhật b cho các bước xử lý tiếp theo.
        if (-not (($b -ge 65 -and $b -le 90) -or ($b -ge 97 -and $b -le 122) -or ($b -ge 48 -and $b -le 57) -or $b -eq 43 -or $b -eq 47)) { throw 'FORMAT_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    if ($Bytes[$Bytes.Length-3] -ne 61 -or $Bytes[$Bytes.Length-2] -ne 34 -or $Bytes[$Bytes.Length-1] -ne 10) { throw 'FORMAT_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function Use-TemporaryMqttHeader([string]$BuildId,[string]$ExpectedRoot,[byte[]]$Bytes,[scriptblock]$Consume) { # Hàm Use-TemporaryMqttHeader: thực hiện bước xử lý tương ứng.
    $stream=$null; $readback=$null; $path=$null # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
    $script:headerCreated=$false; $script:headerRemoved=$false # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
    try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
        if ($BuildId -cnotmatch '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$') { throw 'PATH_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $appData=[Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData) # Lưu hoặc cập nhật appData cho các bước xử lý tiếp theo.
        $root=Join-Path $appData 'IoT-CNC\profiles\local' # Xác định thư mục gốc bằng các thành phần đường dẫn đã chọn.
        if (-not [string]::Equals($ExpectedRoot,$root,[StringComparison]::OrdinalIgnoreCase)) { throw 'PATH_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value # Lưu hoặc cập nhật mã tài khoản Windows cho các bước xử lý tiếp theo.
        foreach ($parent in @($appData,(Join-Path $appData 'IoT-CNC'),(Join-Path $appData 'IoT-CNC\profiles'))) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
            Assert-StagingPath $parent # Gọi Assert-StagingPath để thực hiện bước kiểm tra hoặc thao tác đã chọn.
            Assert-StagingParent ([IO.Directory]::GetAccessControl($parent)) $sid # Gọi Assert-StagingParent để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        $build=Join-Path (Join-Path $root 'builds') $BuildId # Xác định build bằng các thành phần đường dẫn đã chọn.
        $workspace=Join-Path $build 'firmware' # Xác định workspace bằng các thành phần đường dẫn đã chọn.
        foreach ($directory in @($root,(Join-Path $root 'builds'),$build,$workspace)) { $null=Get-StagingAudit $directory $sid } # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        Assert-HeaderBytes $Bytes # Gọi Assert-HeaderBytes để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        $path=Join-Path $workspace 'mqtt_private.h' # Xác định đường dẫn bằng các thành phần đường dẫn đã chọn.
        if (Test-StagingItemExists $path) { throw 'HEADER_EXISTS' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        # CreateNew refuses a racing/pre-existing file. Its DACL is private at
        # creation; keep the handle (share Read only) through the callback.
        $stream=[IO.FileStream]::new($path,[IO.FileMode]::CreateNew,[Security.AccessControl.FileSystemRights]'Read, Write', # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
            [IO.FileShare]::Read,4096,[IO.FileOptions]::None,(New-HeaderAcl $sid)) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
        $script:headerCreated=$true # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        Assert-HeaderAcl ($stream.GetAccessControl()) $sid # Gọi Assert-HeaderAcl để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        $stream.Write($Bytes,0,$Bytes.Length); $stream.Flush($true) # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        $stream.Position=0; $readback=[byte[]]::new($Bytes.Length); $offset=0 # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
        while ($offset -lt $readback.Length) { # Lặp thao tác đọc hoặc kiểm tra tới khi đạt điều kiện kết thúc.
            $n=$stream.Read($readback,$offset,$readback.Length-$offset) # Lưu hoặc cập nhật n cho các bước xử lý tiếp theo.
            if ($n -eq 0) { throw 'VERIFY_FAILED' }; $offset+=$n # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        if ($stream.Length -ne $Bytes.Length) { throw 'VERIFY_FAILED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        for ($i=0;$i -lt $Bytes.Length;$i++) { if ($readback[$i] -ne $Bytes[$i]) { throw 'VERIFY_FAILED' } } # Lặp thao tác đọc hoặc kiểm tra tới khi đạt điều kiện kết thúc.
        $acl=$stream.GetAccessControl(); Assert-HeaderAcl $acl $sid # Đọc danh sách quyền truy cập để kiểm chủ sở hữu và quyền truy cập.
        [Array]::Clear($Bytes,0,$Bytes.Length); [Array]::Clear($readback,0,$readback.Length) # Xóa bộ đệm sau khi dùng để giảm thời gian giữ dữ liệu bí mật.
        $audit=[pscustomobject]@{status='READY';path=$path;owner=$sid;protected=$acl.AreAccessRulesProtected; # Dùng DPAPI của Windows để xử lý bộ đệm đăng nhập trong phạm vi tài khoản hiện tại.
            roundtrip_verified=$true;sddl=$acl.GetSecurityDescriptorSddlForm('All'); # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
            rules=@($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])|ForEach-Object { # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
                [pscustomobject]@{sid=$_.IdentityReference.Value;rights=$_.FileSystemRights.ToString();type=$_.AccessControlType.ToString();inherited=$_.IsInherited}})} # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
        $null=& $Consume $audit # Lưu hoặc cập nhật null cho các bước xử lý tiếp theo.
    } finally { # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
        if ($Bytes) { [Array]::Clear($Bytes,0,$Bytes.Length) } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        if ($readback) { [Array]::Clear($readback,0,$readback.Length) } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        if ($stream) { $stream.Dispose() } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        if ($script:headerCreated) { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
                [IO.File]::Delete($path) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
                if (Test-StagingItemExists $path) { throw 'still exists' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
                $script:headerRemoved=$true # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
            } catch { throw 'CLEANUP_FAILED' } # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function Invoke-TemporaryMqttHeader { # Hàm Invoke-TemporaryMqttHeader: thực hiện bước xử lý tương ứng.
    $bytes=$null; $exitCode=0 # Lưu hoặc cập nhật bộ đệm byte cho các bước xử lý tiếp theo.
    try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
        if (-not [Console]::IsInputRedirected -or -not [Console]::IsOutputRedirected) { throw 'INPUT_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $inputStream=[Console]::OpenStandardInput() # Lưu hoặc cập nhật inputStream cho các bước xử lý tiếp theo.
        $metadata=[Collections.Generic.List[byte]]::new() # Lưu hoặc cập nhật metadata cho các bước xử lý tiếp theo.
        while ($true) { # Lặp thao tác đọc hoặc kiểm tra tới khi đạt điều kiện kết thúc.
            $b=$inputStream.ReadByte() # Lưu hoặc cập nhật b cho các bước xử lý tiếp theo.
            if ($b -eq -1 -or $metadata.Count -gt 2048) { throw 'INPUT_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
            if ($b -eq 10) { break }; $metadata.Add([byte]$b) # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        $request=[Text.Encoding]::UTF8.GetString($metadata.ToArray())|ConvertFrom-Json # Đọc JSON thành yêu cầu từ tiến trình gọi để kiểm tra các trường metadata.
        $keys=@($request.PSObject.Properties.Name) # Lưu hoặc cập nhật keys cho các bước xử lý tiếp theo.
        if ($keys.Count -ne 4 -or @($keys|Where-Object {$_ -notin @('schemaVersion','buildId','expectedRoot','payloadLength')}).Count -or # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            $request.schemaVersion -ne 1 -or $request.payloadLength -lt 1 -or $request.payloadLength -gt 512) { throw 'INPUT_REJECTED' } # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
        $bytes=[byte[]]::new([int]$request.payloadLength); $offset=0 # Lưu hoặc cập nhật bộ đệm byte cho các bước xử lý tiếp theo.
        while ($offset -lt $bytes.Length) { # Lặp thao tác đọc hoặc kiểm tra tới khi đạt điều kiện kết thúc.
            $n=$inputStream.Read($bytes,$offset,$bytes.Length-$offset) # Lưu hoặc cập nhật n cho các bước xử lý tiếp theo.
            if ($n -eq 0) { throw 'INPUT_REJECTED' }; $offset+=$n # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        Use-TemporaryMqttHeader $request.buildId $request.expectedRoot $bytes { # Gọi Use-TemporaryMqttHeader để thực hiện bước kiểm tra hoặc thao tác đã chọn.
            param($audit) # Khai báo và kiểm kiểu các tham số mà tệp lệnh nhận vào.
            [Console]::Out.WriteLine(($audit|ConvertTo-Json -Depth 5 -Compress)); [Console]::Out.Flush() # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
            # EOF/any control byte ends this scoped use and runs finally.
            $null=$inputStream.ReadByte() # Lưu hoặc cập nhật null cho các bước xử lý tiếp theo.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } catch { # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
        $code=$_.Exception.Message # Lưu hoặc cập nhật code cho các bước xử lý tiếp theo.
        if ($code -notin @('INPUT_REJECTED','PATH_REJECTED','ACL_REJECTED','HEADER_EXISTS','FORMAT_REJECTED','VERIFY_FAILED','CLEANUP_FAILED')) { $code='HEADER_FAILED' } # Kiểm điều kiện chủ sở hữu hoặc quyền truy cập trước khi dùng tài nguyên.
        [Console]::Error.Write('CNC_HEADER_ERROR:'+$code); $exitCode=1 # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    } finally { # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
        if ($bytes) { [Array]::Clear($bytes,0,$bytes.Length) } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        [Console]::Out.WriteLine((@{status='CLOSED';created=$script:headerCreated;removed=$script:headerRemoved}|ConvertTo-Json -Compress)) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    exit $exitCode # Kết thúc tiến trình với mã kết quả quy định.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
if ($MyInvocation.InvocationName -ne '.') { Invoke-TemporaryMqttHeader } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
