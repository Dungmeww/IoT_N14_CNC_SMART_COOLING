$ErrorActionPreference = 'Stop' # Dừng xử lý ngay khi có lỗi để không tiếp tục với dữ liệu chưa được xác minh.
$projectRoot = Split-Path -Parent $PSScriptRoot # Xác định thư mục dự án bằng các thành phần đường dẫn đã chọn.
$prepared = Get-Content (Join-Path $projectRoot 'evidence\toolchain\prepared.json') -Raw | ConvertFrom-Json # Đọc JSON thành thông tin toolchain đã chuẩn bị để kiểm tra các trường metadata.
if ((Get-FileHash -LiteralPath $prepared.cli -Algorithm SHA256).Hash.ToLowerInvariant() -ne $prepared.cli_sha256) { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
    throw 'Arduino CLI differs from the verified toolchain' # Dừng thao tác và phát lỗi để nơi gọi xử lý.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
$coreList = & $prepared.cli --config-file $prepared.config core list --format json | ConvertFrom-Json # Đọc JSON thành coreList để kiểm tra các trường metadata.
if ($LASTEXITCODE -ne 0 -or !($coreList.platforms | Where-Object { $_.id -eq 'esp32:esp32' -and $_.installed_version -eq '3.0.7' })) { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
    throw 'Expected ESP32 core 3.0.7; run setup-toolchain.ps1' # Dừng thao tác và phát lỗi để nơi gọi xử lý.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
$libList = & $prepared.cli --config-file $prepared.config lib list --format json | ConvertFrom-Json # Đọc JSON thành libList để kiểm tra các trường metadata.
if ($LASTEXITCODE -ne 0) { throw 'Could not verify installed libraries' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
foreach ($pin in $prepared.requested_libraries) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
    $name, $version = $pin -split '@' # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
    if (!($libList.installed_libraries | Where-Object { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        $_.library.name -eq $name -and ($_.library.version -replace '(\.0)+$', '') -eq ($version -replace '(\.0)+$', '') # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
    })) { throw "Library pin differs: $pin" } # Hoàn thiện tham số, điều kiện hoặc cấu trúc dữ liệu của bước xử lý.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
$runId = [DateTimeOffset]::UtcNow.ToString('yyyyMMddTHHmmssfffZ') + '-' + [guid]::NewGuid().ToString('N').Substring(0,8) # Lưu hoặc cập nhật runId cho các bước xử lý tiếp theo.
$runRoot = Join-Path $projectRoot ".tools\firmware-builds\$runId" # Xác định thư mục lượt biên dịch bằng các thành phần đường dẫn đã chọn.
$sketchRoot = Join-Path $runRoot 'sketch' # Xác định thư mục nguồn được biên dịch bằng các thành phần đường dẫn đã chọn.
$buildRoot = Join-Path $runRoot 'build' # Xác định thư mục binary đầu ra bằng các thành phần đường dẫn đã chọn.
$evidenceRoot = Join-Path $projectRoot "evidence\firmware-build\$runId" # Xác định thư mục bằng chứng bằng các thành phần đường dẫn đã chọn.
New-Item -ItemType Directory -Path $sketchRoot, $buildRoot, $evidenceRoot | Out-Null # Tạo thư mục hoặc tệp tại đường dẫn đã xác định.
$sourceFiles = @(Get-ChildItem (Join-Path $projectRoot 'firmware') -File | Where-Object { $_.Extension -in '.ino', '.h', '.json', '.txt' }) # Xác định các tệp nguồn bằng các thành phần đường dẫn đã chọn.
$sourceHashes = [ordered]@{} # Lưu hoặc cập nhật hash các tệp nguồn cho các bước xử lý tiếp theo.
foreach ($source in $sourceFiles) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
    $sourceHashes[$source.Name] = (Get-FileHash -LiteralPath $source.FullName -Algorithm SHA256).Hash.ToLowerInvariant() # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
    Copy-Item -LiteralPath $source.FullName -Destination $sketchRoot # Sao chép tệp nguồn sang thư mục làm việc đã kiểm tra.
    if ((Get-FileHash (Join-Path $sketchRoot $source.Name) -Algorithm SHA256).Hash.ToLowerInvariant() -ne $sourceHashes[$source.Name]) { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        throw 'Staged source differs from original' # Dừng thao tác và phát lỗi để nơi gọi xử lý.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
$report = [ordered]@{ # Lưu hoặc cập nhật báo cáo cho các bước xử lý tiếp theo.
    started = [DateTimeOffset]::UtcNow.ToString('o'); status = 'BUILDING' # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
    cli = $prepared.cli; cli_version = $prepared.cli_version; core = $prepared.core # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
    fqbn = $prepared.fqbn; libraries = $prepared.installed_libraries # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
    source_directory = (Join-Path $projectRoot 'firmware'); source_sha256 = $sourceHashes # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
    staged_source = $sketchRoot; build_directory = $buildRoot # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
    compile_log = (Join-Path $evidenceRoot 'compile.log'); runtime_tested = $false # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
$manifest = Join-Path $evidenceRoot 'manifest.json' # Xác định bản kê kết quả bằng các thành phần đường dẫn đã chọn.
try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
    & $prepared.cli --config-file $prepared.config compile --fqbn $prepared.fqbn --jobs 2 --warnings default --build-path $buildRoot $sketchRoot 2>&1 | # Chạy công cụ đã chọn với các tham số quy định.
        Tee-Object -FilePath $report.compile_log # Gọi Tee-Object để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $report.compile_exit_code = $LASTEXITCODE # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
    if ($LASTEXITCODE -ne 0) { throw "Firmware compilation failed ($LASTEXITCODE); see compile.log" } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $elf = Join-Path $buildRoot 'sketch.ino.elf' # Xác định elf bằng các thành phần đường dẫn đã chọn.
    $bin = Join-Path $buildRoot 'sketch.ino.bin' # Xác định bin bằng các thành phần đường dẫn đã chọn.
    if (!(Test-Path -LiteralPath $elf) -or !(Test-Path -LiteralPath $bin)) { throw 'Build did not produce both ELF and BIN' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $readelf = Join-Path (Split-Path -Parent $prepared.compiler) 'xtensa-esp32-elf-readelf.exe' # Xác định readelf bằng các thành phần đường dẫn đã chọn.
    & $readelf -h $elf | Set-Content (Join-Path $evidenceRoot 'elf-header.txt') -Encoding utf8 # Chạy công cụ đã chọn với các tham số quy định.
    if ($LASTEXITCODE -ne 0) { throw 'ELF header verification failed' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    foreach ($source in $sourceFiles) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        if ((Get-FileHash -LiteralPath $source.FullName -Algorithm SHA256).Hash.ToLowerInvariant() -ne $sourceHashes[$source.Name]) { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            throw 'Source changed during build; rebuild before using these artifacts' # Dừng thao tác và phát lỗi để nơi gọi xử lý.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $report.artifacts = @(Get-ChildItem -LiteralPath $buildRoot -File | Where-Object { $_.Extension -in '.elf', '.bin' } | ForEach-Object { # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
        [ordered]@{ path = $_.FullName; bytes = $_.Length; sha256 = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant() } # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    }) # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $report.status = 'BUILD_PASS_RUNTIME_NOT_TESTED' # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
} catch { # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
    $report.status = 'BUILD_FAILED' # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
    $report.error = $_.Exception.Message # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
    throw # Dừng thao tác và phát lỗi để nơi gọi xử lý.
} finally { # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
    $report.finished = [DateTimeOffset]::UtcNow.ToString('o') # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
    $report | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $manifest -Encoding utf8 # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
    [ordered]@{ status = $report.status; manifest = $manifest } | ConvertTo-Json | # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
        Set-Content (Join-Path $projectRoot 'evidence\firmware-build\latest.json') -Encoding utf8 # Ghi nội dung cấu hình hoặc báo cáo vào tệp đầu ra.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
Write-Output "BUILD_PASS: $manifest" # Xuất kết quả metadata hoặc trạng thái cho tiến trình gọi.
