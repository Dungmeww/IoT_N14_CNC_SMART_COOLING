# Public CLI configuration and empty private logs only. No compiler/credential.
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
. (Join-Path $PSScriptRoot 'compile-local-staging.ps1')
try {
    if (-not [Console]::IsInputRedirected -or -not [Console]::IsOutputRedirected) {throw 'INPUT_REJECTED'}
    $text=[Console]::In.ReadToEnd()
    if ($text.Length -gt 2048) {throw 'INPUT_REJECTED'}
    $request=$text|ConvertFrom-Json;$keys=@($request.PSObject.Properties.Name)
    if ($keys.Count -ne 3 -or @($keys|Where-Object {$_ -notin @('schemaVersion','buildId','expectedRoot')}).Count -or $request.schemaVersion -ne 1) {throw 'INPUT_REJECTED'}
    $context=Get-CompileContext $request.buildId $request.expectedRoot
    foreach ($directory in $context.working) {$null=Get-StagingAudit $directory $context.sid}
    foreach ($name in @('sketch.ino','diagram.json','libraries.txt')) {
        $file=Join-Path $context.stage $name
        $attributes=[IO.File]::GetAttributes($file)
        if (($attributes -band [IO.FileAttributes]::Directory) -or ($attributes -band [IO.FileAttributes]::ReparsePoint)) {throw 'PATH_REJECTED'}
        Assert-HeaderAcl ([IO.File]::GetAccessControl($file)) $context.sid
    }
    if (@([IO.Directory]::GetFileSystemEntries($context.stage)).Count -ne 3) {throw 'STALE_WORKSPACE'}
    foreach ($directory in $context.working|Where-Object {$_ -ne $context.stage}) {
        if (@([IO.Directory]::GetFileSystemEntries($directory)).Count) {throw 'STALE_WORKSPACE'}
    }
    $config=Join-Path $context.build 'arduino-cli.yaml'
    $log=Join-Path $context.build 'logs\compile.log';$cliLog=Join-Path $context.build 'logs\cli.log'
    foreach ($file in @($config,$log,$cliLog,$context.sourceHeader,$context.stagedHeader,(Join-Path $context.build 'manifest.json'))) {
        if (Test-StagingItemExists $file) {throw 'FILE_EXISTS'}
    }
    $project=Split-Path -Parent $PSScriptRoot
    $preview=[ordered]@{
        directories=[ordered]@{data=(Join-Path $project '.tools\arduino-data');user=(Join-Path $project '.tools\arduino-user');downloads=(Join-Path $context.build 'downloads')}
        build_cache=[ordered]@{path=(Join-Path $context.build 'cache');extra_paths=@()}
        sketch=[ordered]@{always_export_binaries=$false}
        logging=[ordered]@{file=$cliLog;level='error'}
        updater=[ordered]@{enable_notification=$false}
        metrics=[ordered]@{enabled=$false}
    }
    $lines=[Collections.Generic.List[string]]::new()
    foreach ($section in $preview.GetEnumerator()) {
        $lines.Add($section.Key+':')
        foreach ($entry in $section.Value.GetEnumerator()) {
            $value=$entry.Value
            if ($value -is [string]) {$scalar=ConvertTo-Json -InputObject $value -Compress}
            elseif ($value -is [bool]) {$scalar=$value.ToString().ToLowerInvariant()}
            elseif ($value -is [array] -and $value.Count -eq 0) {$scalar='[]'}
            else {throw 'CONFIG_REJECTED'}
            $lines.Add('  '+$entry.Key+': '+$scalar)
        }
    }
    $bytes=[Text.UTF8Encoding]::new($false).GetBytes(($lines -join "`n")+"`n")
    $audits=@();$stream=$null
    try {
        $stream=Write-CompileFile $config $context.sid $bytes
        $audits+=Get-CompileFileAudit $stream $config $context.sid
    } finally {if($stream){$stream.Dispose()};[Array]::Clear($bytes,0,$bytes.Length)}
    foreach ($file in @($log,$cliLog)) {
        $stream=$null
        try {$stream=Write-CompileFile $file $context.sid ([byte[]]::new(0));$audits+=Get-CompileFileAudit $stream $file $context.sid}
        finally {if($stream){$stream.Dispose()}}
    }
    [Console]::Out.WriteLine((@{status='LOCAL_CONFIG_PREPARED_STUB_ONLY';files=$audits;configPreview=$preview;compilerCalled=$false}|ConvertTo-Json -Depth 7 -Compress))
    exit 0
} catch {
    [Console]::Error.Write('Local CLI config preparation failed (redacted)');exit 1
}
