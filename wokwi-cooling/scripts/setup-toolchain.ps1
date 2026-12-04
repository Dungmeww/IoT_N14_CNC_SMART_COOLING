$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$toolsRoot = Join-Path $projectRoot '.tools'
$cliVersion = '1.3.1'
$coreVersion = '3.0.7'
$libraries = @('OneWire@2.3.8', 'DallasTemperature@4.0.4', 'PubSubClient@2.8.0', 'ArduinoJson@7.3.1')
$cliRoot = Join-Path $toolsRoot "arduino-cli-$cliVersion"
$cli = Join-Path $cliRoot 'arduino-cli.exe'
$config = Join-Path $toolsRoot 'arduino-cli.yaml'
$evidenceRoot = Join-Path $projectRoot 'evidence\toolchain'
New-Item -ItemType Directory -Force -Path $cliRoot, $evidenceRoot | Out-Null
$log = Join-Path $evidenceRoot 'setup.log'
Start-Transcript -LiteralPath $log -Append | Out-Null
try {
    if (!(Test-Path -LiteralPath $cli)) {
        $asset = "arduino-cli_${cliVersion}_Windows_64bit.zip"
        $release = "https://github.com/arduino/arduino-cli/releases/download/v$cliVersion"
        $archive = Join-Path $toolsRoot $asset
        $checksumContent = (Invoke-WebRequest "$release/$cliVersion-checksums.txt").Content
        $checksums = if ($checksumContent -is [byte[]]) {
            [Text.Encoding]::UTF8.GetString($checksumContent)
        } else { [string]$checksumContent }
        $checksumLine = @($checksums -split "`n" | Where-Object { $_.Trim().EndsWith($asset) })
        if ($checksumLine.Count -ne 1) { throw 'CLI checksum entry is missing or ambiguous' }
        $expected = ($checksumLine[0].Trim() -split '\s+')[0]
        Invoke-WebRequest "$release/$asset" -OutFile $archive
        if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expected) {
            throw 'Arduino CLI archive checksum mismatch'
        }
        Expand-Archive -LiteralPath $archive -DestinationPath $cliRoot
    }
    $dataDir = (Join-Path $toolsRoot 'arduino-data').Replace('\', '/')
    $downloadDir = (Join-Path $toolsRoot 'arduino-downloads').Replace('\', '/')
    $userDir = (Join-Path $toolsRoot 'arduino-user').Replace('\', '/')
    $configText = @"
board_manager:
  additional_urls:
    - https://espressif.github.io/arduino-esp32/package_esp32_index.json
directories:
  data: '$dataDir'
  downloads: '$downloadDir'
  user: '$userDir'
"@
    Set-Content -LiteralPath $config -Value $configText -Encoding utf8
    function Invoke-Arduino {
        & $cli --config-file $config @args
        if ($LASTEXITCODE -ne 0) { throw "Arduino CLI failed ($LASTEXITCODE): $args" }
    }
    $version = (& $cli version --format json | ConvertFrom-Json).VersionString
    if ($version -ne $cliVersion) { throw "Unexpected Arduino CLI version: $version" }
    Invoke-Arduino core update-index
    Invoke-Arduino core install "esp32:esp32@$coreVersion"
    foreach ($library in $libraries) { Invoke-Arduino lib install $library }
    $cores = (& $cli --config-file $config core list --format json | ConvertFrom-Json)
    if ($LASTEXITCODE -ne 0) { throw 'Could not list installed cores' }
    $installedLibraries = (& $cli --config-file $config lib list --format json | ConvertFrom-Json)
    if ($LASTEXITCODE -ne 0) { throw 'Could not list installed libraries' }
    $coreSummary = @($cores.platforms | Select-Object id, installed_version)
    if (!($coreSummary | Where-Object { $_.id -eq 'esp32:esp32' -and $_.installed_version -eq $coreVersion })) {
        throw 'Installed ESP32 core does not match the pinned version'
    }
    $librarySummary = @($installedLibraries.installed_libraries | ForEach-Object {
        [ordered]@{ name = $_.library.name; version = $_.library.version; path = $_.library.install_dir }
    })
    foreach ($requested in $libraries) {
        $name, $expectedVersion = $requested -split '@'
        # PubSubClient's library.properties says 2.8; the official index says 2.8.0.
        $match = @($librarySummary | Where-Object {
            $_.name -eq $name -and ($_.version -replace '(\.0)+$', '') -eq ($expectedVersion -replace '(\.0)+$', '')
        })
        if ($match.Count -ne 1) { throw "Installed library does not match pin: $requested" }
    }
    $boardFile = Join-Path $evidenceRoot 'board-details.json'
    & $cli --config-file $config board details --fqbn esp32:esp32:esp32doit-devkit-v1 --format json |
        Set-Content -LiteralPath $boardFile -Encoding utf8
    if ($LASTEXITCODE -ne 0) { throw 'ESP32 DevKit V1 board definition is unavailable' }
    $compiler = Join-Path $toolsRoot 'arduino-data\packages\esp32\tools\esp-x32\2302\bin\xtensa-esp32-elf-g++.exe'
    $compilerVersion = & $compiler --version
    if ($LASTEXITCODE -ne 0) { throw 'ESP32 compiler could not execute' }
    $report = [ordered]@{
        checked_at = [DateTimeOffset]::UtcNow.ToString('o')
        status = 'TOOLCHAIN_PREPARED_FIRMWARE_NOT_COMPILED'
        cli = $cli; cli_version = $version; config = $config
        core = "esp32:esp32@$coreVersion"; fqbn = 'esp32:esp32:esp32doit-devkit-v1'
        requested_libraries = $libraries; installed_cores = $coreSummary; installed_libraries = $librarySummary
        cli_sha256 = (Get-FileHash -LiteralPath $cli -Algorithm SHA256).Hash.ToLowerInvariant()
        compiler = $compiler; compiler_version = $compilerVersion
        source_sha256 = (Get-FileHash (Join-Path $projectRoot 'firmware\sketch.ino') -Algorithm SHA256).Hash.ToLowerInvariant()
        sources = @('https://docs.arduino.cc/arduino-cli/configuration/', 'https://docs.espressif.com/projects/arduino-esp32/en/latest/installing.html')
    }
    $report | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath (Join-Path $evidenceRoot 'prepared.json') -Encoding utf8
    Write-Output 'TOOLCHAIN_PREPARED: compiler and board metadata checked; firmware not compiled.'
} finally {
    Stop-Transcript | Out-Null
}
