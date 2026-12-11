# Directory/source preparation and scoped header copy only. Never a compiler.
Set-StrictMode -Version Latest # Bật kiểm tra PowerShell nghiêm ngặt để phát hiện biến hoặc thuộc tính không hợp lệ.
$ErrorActionPreference='Stop' # Dừng xử lý ngay khi có lỗi để không tiếp tục với dữ liệu chưa được xác minh.
$ProgressPreference='SilentlyContinue' # Tắt thông báo tiến độ để kênh đầu ra chỉ chứa dữ liệu giao thức.
. (Join-Path $PSScriptRoot 'temporary-mqtt-header.ps1') # Hoàn thiện tham số, điều kiện hoặc cấu trúc dữ liệu của bước xử lý.
$script:copyCreated=$false; $script:copyRemoved=$false # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.

function Get-CompileContext([string]$BuildId,[string]$ExpectedRoot) { # Hàm Get-CompileContext: đọc metadata và kết quả xác minh.
    if ($BuildId -cnotmatch '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$') { throw 'PATH_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $appData=[Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData) # Lưu hoặc cập nhật appData cho các bước xử lý tiếp theo.
    $root=Join-Path $appData 'IoT-CNC\profiles\local' # Xác định thư mục gốc bằng các thành phần đường dẫn đã chọn.
    if (-not [string]::Equals($ExpectedRoot,$root,[StringComparison]::OrdinalIgnoreCase)) { throw 'PATH_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value # Lưu hoặc cập nhật mã tài khoản Windows cho các bước xử lý tiếp theo.
    foreach ($parent in @($appData,(Join-Path $appData 'IoT-CNC'),(Join-Path $appData 'IoT-CNC\profiles'))) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        Assert-StagingPath $parent; Assert-StagingParent ([IO.Directory]::GetAccessControl($parent)) $sid # Gọi Assert-StagingPath để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $build=Join-Path (Join-Path $root 'builds') $BuildId # Xác định build bằng các thành phần đường dẫn đã chọn.
    $source=Join-Path $build 'firmware'; $stage=Join-Path $build 'sketch' # Xác định mã nguồn bằng các thành phần đường dẫn đã chọn.
    foreach ($directory in @($root,(Join-Path $root 'builds'),$build,$source)) { $null=Get-StagingAudit $directory $sid } # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
    return @{sid=$sid;build=$build;source=$source;stage=$stage; # Trả kết quả cho hàm gọi và kết thúc nhánh hiện tại.
        working=@('sketch','build','cache','temp','logs','downloads'|ForEach-Object {Join-Path $build $_}); # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
        sourceHeader=(Join-Path $source 'mqtt_private.h');stagedHeader=(Join-Path $stage 'mqtt_private.h')} # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function Read-CompileInput([string]$Path,[string]$Sid,[switch]$Header) { # Hàm Read-CompileInput: thực hiện bước xử lý tương ứng.
    $stream=$null; $bytes=$null; $complete=$false # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
    try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
        Assert-StagingPath ([IO.Path]::GetDirectoryName($Path)) # Gọi Assert-StagingPath để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        $attributes=[IO.File]::GetAttributes($Path) # Lưu hoặc cập nhật thuộc tính tệp/thư mục cho các bước xử lý tiếp theo.
        if (($attributes -band [IO.FileAttributes]::ReparsePoint) -or ($attributes -band [IO.FileAttributes]::Directory)) { throw 'PATH_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        # ShareWrite permits reading the source while its scoped owner keeps
        # the private header's ReadWrite handle open with ShareRead.
        $stream=[IO.FileStream]::new($Path,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::ReadWrite) # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
        $acl=$stream.GetAccessControl() # Đọc danh sách quyền truy cập để kiểm chủ sở hữu và quyền truy cập.
        if ($Header) { Assert-HeaderAcl $acl $Sid } # Kiểm điều kiện chủ sở hữu hoặc quyền truy cập trước khi dùng tài nguyên.
        else { # Xử lý nhánh thay thế khi điều kiện phía trước không đạt.
            $rules=@($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) # Đọc các quy tắc quyền để kiểm chủ sở hữu và quyền truy cập.
            if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $Sid -or $rules.Count -ne 2 -or # Kiểm điều kiện chủ sở hữu hoặc quyền truy cập trước khi dùng tài nguyên.
                @($rules|Where-Object {$_.IdentityReference.Value -notin @($Sid,'S-1-5-18') -or $_.AccessControlType -ne 'Allow' -or $_.FileSystemRights -ne 'FullControl'}).Count) { throw 'ACL_REJECTED' } # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        $limit=if ($Header) {512} else {1048576} # Lưu hoặc cập nhật limit cho các bước xử lý tiếp theo.
        if ($stream.Length -lt 1 -or $stream.Length -gt $limit) { throw 'INPUT_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $bytes=[byte[]]::new([int]$stream.Length); $offset=0 # Lưu hoặc cập nhật bộ đệm byte cho các bước xử lý tiếp theo.
        while ($offset -lt $bytes.Length) { # Lặp thao tác đọc hoặc kiểm tra tới khi đạt điều kiện kết thúc.
            $n=$stream.Read($bytes,$offset,$bytes.Length-$offset) # Lưu hoặc cập nhật n cho các bước xử lý tiếp theo.
            if ($n -eq 0) { throw 'INPUT_REJECTED' }; $offset+=$n # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        if ($Header) { Assert-HeaderBytes $bytes } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        $complete=$true; return ,$bytes # Lưu hoặc cập nhật complete cho các bước xử lý tiếp theo.
    } finally { # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
        if ($stream) { $stream.Dispose() } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        if (-not $complete -and $bytes) { [Array]::Clear($bytes,0,$bytes.Length) } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function Write-CompileFile([string]$Path,[string]$Sid,[byte[]]$Bytes) { # Hàm Write-CompileFile: thực hiện bước xử lý tương ứng.
    $stream=$null; $readback=$null; $created=$false; $complete=$false # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
    try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
        $null=Get-StagingAudit ([IO.Path]::GetDirectoryName($Path)) $Sid # Lưu hoặc cập nhật null cho các bước xử lý tiếp theo.
        if (Test-StagingItemExists $Path) { throw 'COPY_EXISTS' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $stream=[IO.FileStream]::new($Path,[IO.FileMode]::CreateNew,[Security.AccessControl.FileSystemRights]'Read, Write', # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
            [IO.FileShare]::Read,4096,[IO.FileOptions]::None,(New-HeaderAcl $Sid)) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
        $created=$true; Assert-HeaderAcl ($stream.GetAccessControl()) $Sid # Đọc các tài nguyên vừa tạo để kiểm chủ sở hữu và quyền truy cập.
        $stream.Write($Bytes,0,$Bytes.Length); $stream.Flush($true); $stream.Position=0 # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        $readback=[byte[]]::new($Bytes.Length); $offset=0 # Lưu hoặc cập nhật readback cho các bước xử lý tiếp theo.
        while ($offset -lt $readback.Length) { # Lặp thao tác đọc hoặc kiểm tra tới khi đạt điều kiện kết thúc.
            $n=$stream.Read($readback,$offset,$readback.Length-$offset) # Lưu hoặc cập nhật n cho các bước xử lý tiếp theo.
            if ($n -eq 0) { throw 'VERIFY_FAILED' }; $offset+=$n # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        if ($stream.Length -ne $Bytes.Length) { throw 'VERIFY_FAILED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        for ($i=0;$i -lt $Bytes.Length;$i++) { if ($Bytes[$i] -ne $readback[$i]) { throw 'VERIFY_FAILED' } } # Lặp thao tác đọc hoặc kiểm tra tới khi đạt điều kiện kết thúc.
        Assert-HeaderAcl ($stream.GetAccessControl()) $Sid # Gọi Assert-HeaderAcl để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        $complete=$true; return $stream # Lưu hoặc cập nhật complete cho các bước xử lý tiếp theo.
    } finally { # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
        if ($readback) { [Array]::Clear($readback,0,$readback.Length) } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        if (-not $complete) { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            if ($stream) { $stream.Dispose() } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            if ($created) { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
                try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
                    [IO.File]::Delete($Path) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
                    if (Test-StagingItemExists $Path) {throw 'still exists'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
                } catch {throw 'CLEANUP_FAILED'} # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
            } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function Get-CompileFileAudit($Stream,[string]$Path,[string]$Sid) { # Hàm Get-CompileFileAudit: đọc metadata và kết quả xác minh.
    $acl=$Stream.GetAccessControl(); Assert-HeaderAcl $acl $Sid # Đọc danh sách quyền truy cập để kiểm chủ sở hữu và quyền truy cập.
    return [pscustomobject]@{path=$Path;owner=$Sid;protected=$true;roundtrip_verified=$true; # Trả kết quả cho hàm gọi và kết thúc nhánh hiện tại.
        sddl=$acl.GetSecurityDescriptorSddlForm('All');rules=@($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])|ForEach-Object { # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
            [pscustomobject]@{sid=$_.IdentityReference.Value;rights=$_.FileSystemRights.ToString();type=$_.AccessControlType.ToString();inherited=$_.IsInherited}})} # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function Prepare-CompileWorkingDirs($Context) { # Hàm Prepare-CompileWorkingDirs: thực hiện bước xử lý tương ứng.
    $names=@('sketch.ino','diagram.json','libraries.txt') # Lưu hoặc cập nhật names cho các bước xử lý tiếp theo.
    foreach ($path in @($Context.working)+@((Join-Path $Context.build 'manifest.json'),(Join-Path $Context.build 'arduino-cli.yaml'),$Context.sourceHeader)) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        if (Test-StagingItemExists $path) { throw 'WORKING_EXISTS' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    # Validate every source first; no directory is created for a bad input.
    foreach ($name in $names) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        $bytes=Read-CompileInput (Join-Path $Context.source $name) $Context.sid # Xác định bộ đệm byte bằng các thành phần đường dẫn đã chọn.
        [Array]::Clear($bytes,0,$bytes.Length) # Xóa bộ đệm sau khi dùng để giảm thời gian giữ dữ liệu bí mật.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    foreach ($directory in $Context.working) { $null=New-StagingDirectory $directory $Context.sid -Exclusive } # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
    $files=@() # Lưu hoặc cập nhật các tệp cho các bước xử lý tiếp theo.
    foreach ($name in $names) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        $bytes=$null; $stream=$null # Lưu hoặc cập nhật bộ đệm byte cho các bước xử lý tiếp theo.
        try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
            $bytes=Read-CompileInput (Join-Path $Context.source $name) $Context.sid # Xác định bộ đệm byte bằng các thành phần đường dẫn đã chọn.
            $target=Join-Path $Context.stage $name # Xác định target bằng các thành phần đường dẫn đã chọn.
            $stream=Write-CompileFile $target $Context.sid $bytes # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
            $files+=Get-CompileFileAudit $stream $target $Context.sid # Lưu hoặc cập nhật các tệp cho các bước xử lý tiếp theo.
        } finally { if ($stream) {$stream.Dispose()}; if ($bytes) {[Array]::Clear($bytes,0,$bytes.Length)} } # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    return @{status='WORKING_DIRS_PREPARED_NOT_BUILD_READY';directories=@($Context.working|ForEach-Object {Get-StagingAudit $_ $Context.sid});sourceFiles=$files;configWritten=$false;compilerCalled=$false} # Trả kết quả cho hàm gọi và kết thúc nhánh hiện tại.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function Use-StagedHeaderCopy($Context,[scriptblock]$Consume) { # Hàm Use-StagedHeaderCopy: thực hiện bước xử lý tương ứng.
    $bytes=$null; $stream=$null; $script:copyCreated=$false; $script:copyRemoved=$false # Lưu hoặc cập nhật bộ đệm byte cho các bước xử lý tiếp theo.
    try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
        foreach ($directory in $Context.working) { $null=Get-StagingAudit $directory $Context.sid } # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        if (Test-StagingItemExists $Context.stagedHeader) { throw 'COPY_EXISTS' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $bytes=Read-CompileInput $Context.sourceHeader $Context.sid -Header # Lưu hoặc cập nhật bộ đệm byte cho các bước xử lý tiếp theo.
        $stream=Write-CompileFile $Context.stagedHeader $Context.sid $bytes # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
        $script:copyCreated=$true; [Array]::Clear($bytes,0,$bytes.Length) # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        $audit=Get-CompileFileAudit $stream $Context.stagedHeader $Context.sid # Lưu hoặc cập nhật audit cho các bước xử lý tiếp theo.
        $null=& $Consume $audit # Lưu hoặc cập nhật null cho các bước xử lý tiếp theo.
    } finally { # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
        if ($bytes) {[Array]::Clear($bytes,0,$bytes.Length)} # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        if ($stream) {$stream.Dispose()} # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        if ($script:copyCreated) { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
                [IO.File]::Delete($Context.stagedHeader) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
                if (Test-StagingItemExists $Context.stagedHeader) {throw 'still exists'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
                $script:copyRemoved=$true # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
            } catch {throw 'CLEANUP_FAILED'} # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function Invoke-CompileLocalStaging { # Hàm Invoke-CompileLocalStaging: thực hiện bước xử lý tương ứng.
    $exitCode=0; $copyMode=$false # Lưu hoặc cập nhật exitCode cho các bước xử lý tiếp theo.
    try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
        if (-not [Console]::IsInputRedirected -or -not [Console]::IsOutputRedirected) {throw 'INPUT_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $line=[Console]::In.ReadLine() # Lưu hoặc cập nhật line cho các bước xử lý tiếp theo.
        if (-not $line -or $line.Length -gt 2048) {throw 'INPUT_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $request=$line|ConvertFrom-Json; $keys=@($request.PSObject.Properties.Name) # Đọc JSON thành yêu cầu từ tiến trình gọi để kiểm tra các trường metadata.
        if ($keys.Count -ne 4 -or @($keys|Where-Object {$_ -notin @('schemaVersion','operation','buildId','expectedRoot')}).Count -or # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            $request.schemaVersion -ne 1 -or $request.operation -notin @('prepare','copy-header')) {throw 'INPUT_REJECTED'} # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
        $context=Get-CompileContext $request.buildId $request.expectedRoot # Lưu hoặc cập nhật context cho các bước xử lý tiếp theo.
        if ($request.operation -eq 'prepare') { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            $result=Prepare-CompileWorkingDirs $context # Lưu hoặc cập nhật kết quả cho các bước xử lý tiếp theo.
            [Console]::Out.WriteLine(($result|ConvertTo-Json -Depth 6 -Compress)) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
        } else { # Xử lý nhánh thay thế khi điều kiện phía trước không đạt.
            $copyMode=$true # Lưu hoặc cập nhật copyMode cho các bước xử lý tiếp theo.
            Use-StagedHeaderCopy $context { # Gọi Use-StagedHeaderCopy để thực hiện bước kiểm tra hoặc thao tác đã chọn.
                param($audit) # Khai báo và kiểm kiểu các tham số mà tệp lệnh nhận vào.
                [Console]::Out.WriteLine((@{status='READY';audit=$audit}|ConvertTo-Json -Depth 5 -Compress));[Console]::Out.Flush() # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
                $null=[Console]::In.Read() # Lưu hoặc cập nhật null cho các bước xử lý tiếp theo.
            } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } catch { # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
        $code=$_.Exception.Message # Lưu hoặc cập nhật code cho các bước xử lý tiếp theo.
        if ($code -notin @('PATH_REJECTED','ACL_REJECTED','INPUT_REJECTED','WORKING_EXISTS','COPY_EXISTS','FORMAT_REJECTED','VERIFY_FAILED','CLEANUP_FAILED')) {$code='STAGING_FAILED'} # Kiểm điều kiện chủ sở hữu hoặc quyền truy cập trước khi dùng tài nguyên.
        [Console]::Error.Write('CNC_COMPILE_STAGING_ERROR:'+$code);$exitCode=1 # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    } finally { # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
        if ($copyMode) {[Console]::Out.WriteLine((@{status='CLOSED';created=$script:copyCreated;removed=$script:copyRemoved}|ConvertTo-Json -Compress))} # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    exit $exitCode # Kết thúc tiến trình với mã kết quả quy định.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
if ($MyInvocation.InvocationName -ne '.') {Invoke-CompileLocalStaging} # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
