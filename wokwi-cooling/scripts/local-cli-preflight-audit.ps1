# Read-only audit before CLI/config/log use. No repair, credential or compiler.
Set-StrictMode -Version Latest # Bật kiểm tra PowerShell nghiêm ngặt để phát hiện biến hoặc thuộc tính không hợp lệ.
$ErrorActionPreference='Stop' # Dừng xử lý ngay khi có lỗi để không tiếp tục với dữ liệu chưa được xác minh.
$ProgressPreference='SilentlyContinue' # Tắt thông báo tiến độ để kênh đầu ra chỉ chứa dữ liệu giao thức.
. (Join-Path $PSScriptRoot 'compile-local-staging.ps1') # Hoàn thiện tham số, điều kiện hoặc cấu trúc dữ liệu của bước xử lý.
try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
    if (-not [Console]::IsInputRedirected -or -not [Console]::IsOutputRedirected) {throw 'INPUT_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $text=[Console]::In.ReadToEnd() # Lưu hoặc cập nhật text cho các bước xử lý tiếp theo.
    if ($text.Length -gt 2048) {throw 'INPUT_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $request=$text|ConvertFrom-Json;$keys=@($request.PSObject.Properties.Name) # Đọc JSON thành yêu cầu từ tiến trình gọi để kiểm tra các trường metadata.
    if ($keys.Count -ne 3 -or @($keys|Where-Object {$_ -notin @('schemaVersion','buildId','expectedRoot')}).Count -or $request.schemaVersion -ne 1) {throw 'INPUT_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $context=Get-CompileContext $request.buildId $request.expectedRoot # Lưu hoặc cập nhật context cho các bước xử lý tiếp theo.
    foreach ($directory in $context.working) {$null=Get-StagingAudit $directory $context.sid} # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
    foreach ($file in @($context.sourceHeader,$context.stagedHeader,(Join-Path $context.build 'manifest.json'))) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        if (Test-StagingItemExists $file) {throw 'STALE_WORKSPACE'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    foreach ($directory in @('build','cache','temp','downloads'|ForEach-Object {Join-Path $context.build $_})) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        if (@([IO.Directory]::GetFileSystemEntries($directory)).Count) {throw 'STALE_WORKSPACE'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $audits=@() # Lưu hoặc cập nhật audits cho các bước xử lý tiếp theo.
    foreach ($file in @((Join-Path $context.build 'arduino-cli.yaml'),(Join-Path $context.build 'logs\compile.log'),(Join-Path $context.build 'logs\cli.log'))) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        $stream=$null # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
        try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
            $attributes=[IO.File]::GetAttributes($file) # Lưu hoặc cập nhật thuộc tính tệp/thư mục cho các bước xử lý tiếp theo.
            if (($attributes -band [IO.FileAttributes]::Directory) -or ($attributes -band [IO.FileAttributes]::ReparsePoint)) {throw 'PATH_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
            $stream=[IO.FileStream]::new($file,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::ReadWrite) # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
            $audit=Get-CompileFileAudit $stream $file $context.sid # Lưu hoặc cập nhật audit cho các bước xử lý tiếp theo.
            $audits+=[pscustomobject]@{path=$audit.path;owner=$audit.owner;protected=$audit.protected; # Lưu hoặc cập nhật audits cho các bước xử lý tiếp theo.
                permissions_verified=$true;sddl=$audit.sddl;rules=$audit.rules} # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
        } finally {if ($stream) {$stream.Dispose()}} # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    [Console]::Out.WriteLine((@{status='LOCAL_PREFLIGHT_AUDIT_PASS';files=$audits}|ConvertTo-Json -Depth 6 -Compress)) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    exit 0 # Kết thúc tiến trình với mã kết quả quy định.
} catch { # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
    [Console]::Error.Write('Local CLI preflight audit failed (redacted)');exit 1 # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
