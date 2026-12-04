$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$prepared = Get-Content (Join-Path $projectRoot 'evidence\toolchain\prepared.json') -Raw | ConvertFrom-Json
if ((Get-FileHash -LiteralPath $prepared.cli -Algorithm SHA256).Hash.ToLowerInvariant() -ne $prepared.cli_sha256) {
    throw 'Arduino CLI differs from the verified toolchain'
}
$coreList = & $prepared.cli --config-file $prepared.config core list --format json | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or !($coreList.platforms | Where-Object { $_.id -eq 'esp32:esp32' -and $_.installed_version -eq '3.0.7' })) {
    throw 'Expected ESP32 core 3.0.7; run setup-toolchain.ps1'
}
$libList = & $prepared.cli --config-file $prepared.config lib list --format json | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw 'Could not verify installed libraries' }
foreach ($pin in $prepared.requested_libraries) {
    $name, $version = $pin -split '@'
    if (!($libList.installed_libraries | Where-Object {
        $_.library.name -eq $name -and ($_.library.version -replace '(\.0)+$', '') -eq ($version -replace '(\.0)+$', '')
    })) { throw "Library pin differs: $pin" }
}
$runId = [DateTimeOffset]::UtcNow.ToString('yyyyMMddTHHmmssfffZ') + '-' + [guid]::NewGuid().ToString('N').Substring(0,8)
$runRoot = Join-Path $projectRoot ".tools\firmware-builds\$runId"
$sketchRoot = Join-Path $runRoot 'sketch'
$buildRoot = Join-Path $runRoot 'build'
$evidenceRoot = Join-Path $projectRoot "evidence\firmware-build\$runId"
New-Item -ItemType Directory -Path $sketchRoot, $buildRoot, $evidenceRoot | Out-Null
$sourceFiles = @(Get-ChildItem (Join-Path $projectRoot 'firmware') -File | Where-Object { $_.Extension -in '.ino', '.h', '.json', '.txt' })
$sourceHashes = [ordered]@{}
foreach ($source in $sourceFiles) {
    $sourceHashes[$source.Name] = (Get-FileHash -LiteralPath $source.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    Copy-Item -LiteralPath $source.FullName -Destination $sketchRoot
    if ((Get-FileHash (Join-Path $sketchRoot $source.Name) -Algorithm SHA256).Hash.ToLowerInvariant() -ne $sourceHashes[$source.Name]) {
        throw 'Staged source differs from original'
    }
}
$report = [ordered]@{
    started = [DateTimeOffset]::UtcNow.ToString('o'); status = 'BUILDING'
    cli = $prepared.cli; cli_version = $prepared.cli_version; core = $prepared.core
    fqbn = $prepared.fqbn; libraries = $prepared.installed_libraries
    source_directory = (Join-Path $projectRoot 'firmware'); source_sha256 = $sourceHashes
    staged_source = $sketchRoot; build_directory = $buildRoot
    compile_log = (Join-Path $evidenceRoot 'compile.log'); runtime_tested = $false
}
$manifest = Join-Path $evidenceRoot 'manifest.json'
try {
    & $prepared.cli --config-file $prepared.config compile --fqbn $prepared.fqbn --jobs 2 --warnings default --build-path $buildRoot $sketchRoot 2>&1 |
        Tee-Object -FilePath $report.compile_log
    $report.compile_exit_code = $LASTEXITCODE
    if ($LASTEXITCODE -ne 0) { throw "Firmware compilation failed ($LASTEXITCODE); see compile.log" }
    $elf = Join-Path $buildRoot 'sketch.ino.elf'
    $bin = Join-Path $buildRoot 'sketch.ino.bin'
    if (!(Test-Path -LiteralPath $elf) -or !(Test-Path -LiteralPath $bin)) { throw 'Build did not produce both ELF and BIN' }
    $readelf = Join-Path (Split-Path -Parent $prepared.compiler) 'xtensa-esp32-elf-readelf.exe'
    & $readelf -h $elf | Set-Content (Join-Path $evidenceRoot 'elf-header.txt') -Encoding utf8
    if ($LASTEXITCODE -ne 0) { throw 'ELF header verification failed' }
    foreach ($source in $sourceFiles) {
        if ((Get-FileHash -LiteralPath $source.FullName -Algorithm SHA256).Hash.ToLowerInvariant() -ne $sourceHashes[$source.Name]) {
            throw 'Source changed during build; rebuild before using these artifacts'
        }
    }
    $report.artifacts = @(Get-ChildItem -LiteralPath $buildRoot -File | Where-Object { $_.Extension -in '.elf', '.bin' } | ForEach-Object {
        [ordered]@{ path = $_.FullName; bytes = $_.Length; sha256 = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant() }
    })
    $report.status = 'BUILD_PASS_RUNTIME_NOT_TESTED'
} catch {
    $report.status = 'BUILD_FAILED'
    $report.error = $_.Exception.Message
    throw
} finally {
    $report.finished = [DateTimeOffset]::UtcNow.ToString('o')
    $report | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $manifest -Encoding utf8
    [ordered]@{ status = $report.status; manifest = $manifest } | ConvertTo-Json |
        Set-Content (Join-Path $projectRoot 'evidence\firmware-build\latest.json') -Encoding utf8
}
Write-Output "BUILD_PASS: $manifest"
