# Public CLI configuration and empty private logs only. No compiler/credential.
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
    foreach ($name in @('sketch.ino','diagram.json','libraries.txt')) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        $file=Join-Path $context.stage $name # Xác định đường dẫn tệp bằng các thành phần đường dẫn đã chọn.
        $attributes=[IO.File]::GetAttributes($file) # Lưu hoặc cập nhật thuộc tính tệp/thư mục cho các bước xử lý tiếp theo.
        if (($attributes -band [IO.FileAttributes]::Directory) -or ($attributes -band [IO.FileAttributes]::ReparsePoint)) {throw 'PATH_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        Assert-HeaderAcl ([IO.File]::GetAccessControl($file)) $context.sid # Gọi Assert-HeaderAcl để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    if (@([IO.Directory]::GetFileSystemEntries($context.stage)).Count -ne 3) {throw 'STALE_WORKSPACE'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    foreach ($directory in $context.working|Where-Object {$_ -ne $context.stage}) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        if (@([IO.Directory]::GetFileSystemEntries($directory)).Count) {throw 'STALE_WORKSPACE'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $config=Join-Path $context.build 'arduino-cli.yaml' # Xác định cấu hình bằng các thành phần đường dẫn đã chọn.
    $log=Join-Path $context.build 'logs\compile.log';$cliLog=Join-Path $context.build 'logs\cli.log' # Xác định tệp log bằng các thành phần đường dẫn đã chọn.
    foreach ($file in @($config,$log,$cliLog,$context.sourceHeader,$context.stagedHeader,(Join-Path $context.build 'manifest.json'))) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        if (Test-StagingItemExists $file) {throw 'FILE_EXISTS'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $project=Split-Path -Parent $PSScriptRoot # Xác định project bằng các thành phần đường dẫn đã chọn.
    $preview=[ordered]@{ # Lưu hoặc cập nhật preview cho các bước xử lý tiếp theo.
        directories=[ordered]@{data=(Join-Path $project '.tools\arduino-data');user=(Join-Path $project '.tools\arduino-user');downloads=(Join-Path $context.build 'downloads')} # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
        build_cache=[ordered]@{path=(Join-Path $context.build 'cache');extra_paths=@()} # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
        sketch=[ordered]@{always_export_binaries=$false} # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
        logging=[ordered]@{file=$cliLog;level='error'} # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
        updater=[ordered]@{enable_notification=$false} # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
        metrics=[ordered]@{enabled=$false} # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $lines=[Collections.Generic.List[string]]::new() # Lưu hoặc cập nhật lines cho các bước xử lý tiếp theo.
    foreach ($section in $preview.GetEnumerator()) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        $lines.Add($section.Key+':') # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        foreach ($entry in $section.Value.GetEnumerator()) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
            $value=$entry.Value # Lưu hoặc cập nhật giá trị cho các bước xử lý tiếp theo.
            if ($value -is [string]) {$scalar=ConvertTo-Json -InputObject $value -Compress} # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            elseif ($value -is [bool]) {$scalar=$value.ToString().ToLowerInvariant()} # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            elseif ($value -is [array] -and $value.Count -eq 0) {$scalar='[]'} # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            else {throw 'CONFIG_REJECTED'} # Xử lý nhánh thay thế khi điều kiện phía trước không đạt.
            $lines.Add('  '+$entry.Key+': '+$scalar) # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $bytes=[Text.UTF8Encoding]::new($false).GetBytes(($lines -join "`n")+"`n") # Lưu hoặc cập nhật bộ đệm byte cho các bước xử lý tiếp theo.
    $audits=@();$stream=$null # Lưu hoặc cập nhật audits cho các bước xử lý tiếp theo.
    try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
        $stream=Write-CompileFile $config $context.sid $bytes # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
        $audits+=Get-CompileFileAudit $stream $config $context.sid # Lưu hoặc cập nhật audits cho các bước xử lý tiếp theo.
    } finally {if($stream){$stream.Dispose()};[Array]::Clear($bytes,0,$bytes.Length)} # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
    foreach ($file in @($log,$cliLog)) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        $stream=$null # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
        try {$stream=Write-CompileFile $file $context.sid ([byte[]]::new(0));$audits+=Get-CompileFileAudit $stream $file $context.sid} # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
        finally {if($stream){$stream.Dispose()}} # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    [Console]::Out.WriteLine((@{status='LOCAL_CONFIG_PREPARED_STUB_ONLY';files=$audits;configPreview=$preview;compilerCalled=$false}|ConvertTo-Json -Depth 7 -Compress)) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    exit 0 # Kết thúc tiến trình với mã kết quả quy định.
} catch { # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
    [Console]::Error.Write('Local CLI config preparation failed (redacted)');exit 1 # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
