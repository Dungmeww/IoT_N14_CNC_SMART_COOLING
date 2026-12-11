$ErrorActionPreference = 'Stop' # Dừng xử lý ngay khi có lỗi để không tiếp tục với dữ liệu chưa được xác minh.
$projectRoot = Split-Path -Parent $PSScriptRoot # Xác định thư mục dự án bằng các thành phần đường dẫn đã chọn.
$toolsRoot = Join-Path $projectRoot '.tools' # Xác định toolsRoot bằng các thành phần đường dẫn đã chọn.
$cliVersion = '1.3.1' # Lưu hoặc cập nhật cliVersion cho các bước xử lý tiếp theo.
$coreVersion = '3.0.7' # Lưu hoặc cập nhật coreVersion cho các bước xử lý tiếp theo.
$libraries = @('OneWire@2.3.8', 'DallasTemperature@4.0.4', 'PubSubClient@2.8.0', 'ArduinoJson@7.3.1') # Lưu hoặc cập nhật libraries cho các bước xử lý tiếp theo.
$cliRoot = Join-Path $toolsRoot "arduino-cli-$cliVersion" # Xác định cliRoot bằng các thành phần đường dẫn đã chọn.
$cli = Join-Path $cliRoot 'arduino-cli.exe' # Xác định cli bằng các thành phần đường dẫn đã chọn.
$config = Join-Path $toolsRoot 'arduino-cli.yaml' # Xác định cấu hình bằng các thành phần đường dẫn đã chọn.
$evidenceRoot = Join-Path $projectRoot 'evidence\toolchain' # Xác định thư mục bằng chứng bằng các thành phần đường dẫn đã chọn.
New-Item -ItemType Directory -Force -Path $cliRoot, $evidenceRoot | Out-Null # Tạo thư mục hoặc tệp tại đường dẫn đã xác định.
$log = Join-Path $evidenceRoot 'setup.log' # Xác định tệp log bằng các thành phần đường dẫn đã chọn.
Start-Transcript -LiteralPath $log -Append | Out-Null # Gọi Start-Transcript để thực hiện bước kiểm tra hoặc thao tác đã chọn.
try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
    if (!(Test-Path -LiteralPath $cli)) { # Kiểm sự tồn tại của đường dẫn trước khi đọc, tạo hoặc dọn tài nguyên.
        $asset = "arduino-cli_${cliVersion}_Windows_64bit.zip" # Lưu hoặc cập nhật asset cho các bước xử lý tiếp theo.
        $release = "https://github.com/arduino/arduino-cli/releases/download/v$cliVersion" # Lưu hoặc cập nhật release cho các bước xử lý tiếp theo.
        $archive = Join-Path $toolsRoot $asset # Xác định archive bằng các thành phần đường dẫn đã chọn.
        $checksumContent = (Invoke-WebRequest "$release/$cliVersion-checksums.txt").Content # Lưu hoặc cập nhật checksumContent cho các bước xử lý tiếp theo.
        $checksums = if ($checksumContent -is [byte[]]) { # Lưu hoặc cập nhật checksums cho các bước xử lý tiếp theo.
            [Text.Encoding]::UTF8.GetString($checksumContent) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
        } else { [string]$checksumContent } # Xử lý nhánh thay thế khi điều kiện phía trước không đạt.
        $checksumLine = @($checksums -split "`n" | Where-Object { $_.Trim().EndsWith($asset) }) # Lưu hoặc cập nhật checksumLine cho các bước xử lý tiếp theo.
        if ($checksumLine.Count -ne 1) { throw 'CLI checksum entry is missing or ambiguous' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $expected = ($checksumLine[0].Trim() -split '\s+')[0] # Lưu hoặc cập nhật expected cho các bước xử lý tiếp theo.
        Invoke-WebRequest "$release/$asset" -OutFile $archive # Gọi Invoke-WebRequest để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expected) { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            throw 'Arduino CLI archive checksum mismatch' # Dừng thao tác và phát lỗi để nơi gọi xử lý.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        Expand-Archive -LiteralPath $archive -DestinationPath $cliRoot # Gọi Expand-Archive để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $dataDir = (Join-Path $toolsRoot 'arduino-data').Replace('\', '/') # Xác định dataDir bằng các thành phần đường dẫn đã chọn.
    $downloadDir = (Join-Path $toolsRoot 'arduino-downloads').Replace('\', '/') # Xác định downloadDir bằng các thành phần đường dẫn đã chọn.
    $userDir = (Join-Path $toolsRoot 'arduino-user').Replace('\', '/') # Xác định userDir bằng các thành phần đường dẫn đã chọn.
    $configText = @"
board_manager:
  additional_urls:
    - https://espressif.github.io/arduino-esp32/package_esp32_index.json
directories:
  data: '$dataDir'
  downloads: '$downloadDir'
  user: '$userDir'
"@ # Hoàn thiện tham số, điều kiện hoặc cấu trúc dữ liệu của bước xử lý.
    Set-Content -LiteralPath $config -Value $configText -Encoding utf8 # Ghi nội dung cấu hình hoặc báo cáo vào tệp đầu ra.
    function Invoke-Arduino { # Hàm Invoke-Arduino: thực hiện bước xử lý tương ứng.
        & $cli --config-file $config @args # Chạy công cụ đã chọn với các tham số quy định.
        if ($LASTEXITCODE -ne 0) { throw "Arduino CLI failed ($LASTEXITCODE): $args" } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $version = (& $cli version --format json | ConvertFrom-Json).VersionString # Đọc JSON thành version để kiểm tra các trường metadata.
    if ($version -ne $cliVersion) { throw "Unexpected Arduino CLI version: $version" } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    Invoke-Arduino core update-index # Gọi Invoke-Arduino để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    Invoke-Arduino core install "esp32:esp32@$coreVersion" # Gọi Invoke-Arduino để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    foreach ($library in $libraries) { Invoke-Arduino lib install $library } # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
    $cores = (& $cli --config-file $config core list --format json | ConvertFrom-Json) # Đọc JSON thành cores để kiểm tra các trường metadata.
    if ($LASTEXITCODE -ne 0) { throw 'Could not list installed cores' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $installedLibraries = (& $cli --config-file $config lib list --format json | ConvertFrom-Json) # Đọc JSON thành installedLibraries để kiểm tra các trường metadata.
    if ($LASTEXITCODE -ne 0) { throw 'Could not list installed libraries' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $coreSummary = @($cores.platforms | Select-Object id, installed_version) # Lưu hoặc cập nhật coreSummary cho các bước xử lý tiếp theo.
    if (!($coreSummary | Where-Object { $_.id -eq 'esp32:esp32' -and $_.installed_version -eq $coreVersion })) { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        throw 'Installed ESP32 core does not match the pinned version' # Dừng thao tác và phát lỗi để nơi gọi xử lý.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $librarySummary = @($installedLibraries.installed_libraries | ForEach-Object { # Lưu hoặc cập nhật librarySummary cho các bước xử lý tiếp theo.
        [ordered]@{ name = $_.library.name; version = $_.library.version; path = $_.library.install_dir } # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    }) # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    foreach ($requested in $libraries) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        $name, $expectedVersion = $requested -split '@' # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        # PubSubClient's library.properties says 2.8; the official index says 2.8.0.
        $match = @($librarySummary | Where-Object { # Lưu hoặc cập nhật match cho các bước xử lý tiếp theo.
            $_.name -eq $name -and ($_.version -replace '(\.0)+$', '') -eq ($expectedVersion -replace '(\.0)+$', '') # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
        }) # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        if ($match.Count -ne 1) { throw "Installed library does not match pin: $requested" } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $boardFile = Join-Path $evidenceRoot 'board-details.json' # Xác định boardFile bằng các thành phần đường dẫn đã chọn.
    & $cli --config-file $config board details --fqbn esp32:esp32:esp32doit-devkit-v1 --format json | # Chạy công cụ đã chọn với các tham số quy định.
        Set-Content -LiteralPath $boardFile -Encoding utf8 # Ghi nội dung cấu hình hoặc báo cáo vào tệp đầu ra.
    if ($LASTEXITCODE -ne 0) { throw 'ESP32 DevKit V1 board definition is unavailable' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $compiler = Join-Path $toolsRoot 'arduino-data\packages\esp32\tools\esp-x32\2302\bin\xtensa-esp32-elf-g++.exe' # Xác định compiler bằng các thành phần đường dẫn đã chọn.
    $compilerVersion = & $compiler --version # Lưu hoặc cập nhật compilerVersion cho các bước xử lý tiếp theo.
    if ($LASTEXITCODE -ne 0) { throw 'ESP32 compiler could not execute' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $report = [ordered]@{ # Lưu hoặc cập nhật báo cáo cho các bước xử lý tiếp theo.
        checked_at = [DateTimeOffset]::UtcNow.ToString('o') # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
        status = 'TOOLCHAIN_PREPARED_FIRMWARE_NOT_COMPILED' # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
        cli = $cli; cli_version = $version; config = $config # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
        core = "esp32:esp32@$coreVersion"; fqbn = 'esp32:esp32:esp32doit-devkit-v1' # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
        requested_libraries = $libraries; installed_cores = $coreSummary; installed_libraries = $librarySummary # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
        cli_sha256 = (Get-FileHash -LiteralPath $cli -Algorithm SHA256).Hash.ToLowerInvariant() # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
        compiler = $compiler; compiler_version = $compilerVersion # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
        source_sha256 = (Get-FileHash (Join-Path $projectRoot 'firmware\sketch.ino') -Algorithm SHA256).Hash.ToLowerInvariant() # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
        sources = @('https://docs.arduino.cc/arduino-cli/configuration/', 'https://docs.espressif.com/projects/arduino-esp32/en/latest/installing.html') # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $report | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath (Join-Path $evidenceRoot 'prepared.json') -Encoding utf8 # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
    Write-Output 'TOOLCHAIN_PREPARED: compiler and board metadata checked; firmware not compiled.' # Xuất kết quả metadata hoặc trạng thái cho tiến trình gọi.
} finally { # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
    Stop-Transcript | Out-Null # Gọi Stop-Transcript để thực hiện bước kiểm tra hoặc thao tác đã chọn.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
