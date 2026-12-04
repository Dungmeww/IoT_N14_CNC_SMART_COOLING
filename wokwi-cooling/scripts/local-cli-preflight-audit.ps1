# Read-only audit before CLI/config/log use. No repair, credential or compiler.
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
    foreach ($file in @($context.sourceHeader,$context.stagedHeader,(Join-Path $context.build 'manifest.json'))) {
        if (Test-StagingItemExists $file) {throw 'STALE_WORKSPACE'}
    }
    foreach ($directory in @('build','cache','temp','downloads'|ForEach-Object {Join-Path $context.build $_})) {
        if (@([IO.Directory]::GetFileSystemEntries($directory)).Count) {throw 'STALE_WORKSPACE'}
    }
    $audits=@()
    foreach ($file in @((Join-Path $context.build 'arduino-cli.yaml'),(Join-Path $context.build 'logs\compile.log'),(Join-Path $context.build 'logs\cli.log'))) {
        $stream=$null
        try {
            $attributes=[IO.File]::GetAttributes($file)
            if (($attributes -band [IO.FileAttributes]::Directory) -or ($attributes -band [IO.FileAttributes]::ReparsePoint)) {throw 'PATH_REJECTED'}
            $stream=[IO.FileStream]::new($file,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::ReadWrite)
            $audit=Get-CompileFileAudit $stream $file $context.sid
            $audits+=[pscustomobject]@{path=$audit.path;owner=$audit.owner;protected=$audit.protected;
                permissions_verified=$true;sddl=$audit.sddl;rules=$audit.rules}
        } finally {if ($stream) {$stream.Dispose()}}
    }
    [Console]::Out.WriteLine((@{status='LOCAL_PREFLIGHT_AUDIT_PASS';files=$audits}|ConvertTo-Json -Depth 6 -Compress))
    exit 0
} catch {
    [Console]::Error.Write('Local CLI preflight audit failed (redacted)');exit 1
}
