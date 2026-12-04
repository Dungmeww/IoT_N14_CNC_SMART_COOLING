# Directory/source preparation and scoped header copy only. Never a compiler.
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
. (Join-Path $PSScriptRoot 'temporary-mqtt-header.ps1')
$script:copyCreated=$false; $script:copyRemoved=$false

function Get-CompileContext([string]$BuildId,[string]$ExpectedRoot) {
    if ($BuildId -cnotmatch '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$') { throw 'PATH_REJECTED' }
    $appData=[Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)
    $root=Join-Path $appData 'IoT-CNC\profiles\local'
    if (-not [string]::Equals($ExpectedRoot,$root,[StringComparison]::OrdinalIgnoreCase)) { throw 'PATH_REJECTED' }
    $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    foreach ($parent in @($appData,(Join-Path $appData 'IoT-CNC'),(Join-Path $appData 'IoT-CNC\profiles'))) {
        Assert-StagingPath $parent; Assert-StagingParent ([IO.Directory]::GetAccessControl($parent)) $sid
    }
    $build=Join-Path (Join-Path $root 'builds') $BuildId
    $source=Join-Path $build 'firmware'; $stage=Join-Path $build 'sketch'
    foreach ($directory in @($root,(Join-Path $root 'builds'),$build,$source)) { $null=Get-StagingAudit $directory $sid }
    return @{sid=$sid;build=$build;source=$source;stage=$stage;
        working=@('sketch','build','cache','temp','logs','downloads'|ForEach-Object {Join-Path $build $_});
        sourceHeader=(Join-Path $source 'mqtt_private.h');stagedHeader=(Join-Path $stage 'mqtt_private.h')}
}

function Read-CompileInput([string]$Path,[string]$Sid,[switch]$Header) {
    $stream=$null; $bytes=$null; $complete=$false
    try {
        Assert-StagingPath ([IO.Path]::GetDirectoryName($Path))
        $attributes=[IO.File]::GetAttributes($Path)
        if (($attributes -band [IO.FileAttributes]::ReparsePoint) -or ($attributes -band [IO.FileAttributes]::Directory)) { throw 'PATH_REJECTED' }
        # ShareWrite permits reading the source while its scoped owner keeps
        # the private header's ReadWrite handle open with ShareRead.
        $stream=[IO.FileStream]::new($Path,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::ReadWrite)
        $acl=$stream.GetAccessControl()
        if ($Header) { Assert-HeaderAcl $acl $Sid }
        else {
            $rules=@($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
            if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $Sid -or $rules.Count -ne 2 -or
                @($rules|Where-Object {$_.IdentityReference.Value -notin @($Sid,'S-1-5-18') -or $_.AccessControlType -ne 'Allow' -or $_.FileSystemRights -ne 'FullControl'}).Count) { throw 'ACL_REJECTED' }
        }
        $limit=if ($Header) {512} else {1048576}
        if ($stream.Length -lt 1 -or $stream.Length -gt $limit) { throw 'INPUT_REJECTED' }
        $bytes=[byte[]]::new([int]$stream.Length); $offset=0
        while ($offset -lt $bytes.Length) {
            $n=$stream.Read($bytes,$offset,$bytes.Length-$offset)
            if ($n -eq 0) { throw 'INPUT_REJECTED' }; $offset+=$n
        }
        if ($Header) { Assert-HeaderBytes $bytes }
        $complete=$true; return ,$bytes
    } finally {
        if ($stream) { $stream.Dispose() }
        if (-not $complete -and $bytes) { [Array]::Clear($bytes,0,$bytes.Length) }
    }
}

function Write-CompileFile([string]$Path,[string]$Sid,[byte[]]$Bytes) {
    $stream=$null; $readback=$null; $created=$false; $complete=$false
    try {
        $null=Get-StagingAudit ([IO.Path]::GetDirectoryName($Path)) $Sid
        if (Test-StagingItemExists $Path) { throw 'COPY_EXISTS' }
        $stream=[IO.FileStream]::new($Path,[IO.FileMode]::CreateNew,[Security.AccessControl.FileSystemRights]'Read, Write',
            [IO.FileShare]::Read,4096,[IO.FileOptions]::None,(New-HeaderAcl $Sid))
        $created=$true; Assert-HeaderAcl ($stream.GetAccessControl()) $Sid
        $stream.Write($Bytes,0,$Bytes.Length); $stream.Flush($true); $stream.Position=0
        $readback=[byte[]]::new($Bytes.Length); $offset=0
        while ($offset -lt $readback.Length) {
            $n=$stream.Read($readback,$offset,$readback.Length-$offset)
            if ($n -eq 0) { throw 'VERIFY_FAILED' }; $offset+=$n
        }
        if ($stream.Length -ne $Bytes.Length) { throw 'VERIFY_FAILED' }
        for ($i=0;$i -lt $Bytes.Length;$i++) { if ($Bytes[$i] -ne $readback[$i]) { throw 'VERIFY_FAILED' } }
        Assert-HeaderAcl ($stream.GetAccessControl()) $Sid
        $complete=$true; return $stream
    } finally {
        if ($readback) { [Array]::Clear($readback,0,$readback.Length) }
        if (-not $complete) {
            if ($stream) { $stream.Dispose() }
            if ($created) {
                try {
                    [IO.File]::Delete($Path)
                    if (Test-StagingItemExists $Path) {throw 'still exists'}
                } catch {throw 'CLEANUP_FAILED'}
            }
        }
    }
}

function Get-CompileFileAudit($Stream,[string]$Path,[string]$Sid) {
    $acl=$Stream.GetAccessControl(); Assert-HeaderAcl $acl $Sid
    return [pscustomobject]@{path=$Path;owner=$Sid;protected=$true;roundtrip_verified=$true;
        sddl=$acl.GetSecurityDescriptorSddlForm('All');rules=@($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])|ForEach-Object {
            [pscustomobject]@{sid=$_.IdentityReference.Value;rights=$_.FileSystemRights.ToString();type=$_.AccessControlType.ToString();inherited=$_.IsInherited}})}
}

function Prepare-CompileWorkingDirs($Context) {
    $names=@('sketch.ino','diagram.json','libraries.txt')
    foreach ($path in @($Context.working)+@((Join-Path $Context.build 'manifest.json'),(Join-Path $Context.build 'arduino-cli.yaml'),$Context.sourceHeader)) {
        if (Test-StagingItemExists $path) { throw 'WORKING_EXISTS' }
    }
    # Validate every source first; no directory is created for a bad input.
    foreach ($name in $names) {
        $bytes=Read-CompileInput (Join-Path $Context.source $name) $Context.sid
        [Array]::Clear($bytes,0,$bytes.Length)
    }
    foreach ($directory in $Context.working) { $null=New-StagingDirectory $directory $Context.sid -Exclusive }
    $files=@()
    foreach ($name in $names) {
        $bytes=$null; $stream=$null
        try {
            $bytes=Read-CompileInput (Join-Path $Context.source $name) $Context.sid
            $target=Join-Path $Context.stage $name
            $stream=Write-CompileFile $target $Context.sid $bytes
            $files+=Get-CompileFileAudit $stream $target $Context.sid
        } finally { if ($stream) {$stream.Dispose()}; if ($bytes) {[Array]::Clear($bytes,0,$bytes.Length)} }
    }
    return @{status='WORKING_DIRS_PREPARED_NOT_BUILD_READY';directories=@($Context.working|ForEach-Object {Get-StagingAudit $_ $Context.sid});sourceFiles=$files;configWritten=$false;compilerCalled=$false}
}

function Use-StagedHeaderCopy($Context,[scriptblock]$Consume) {
    $bytes=$null; $stream=$null; $script:copyCreated=$false; $script:copyRemoved=$false
    try {
        foreach ($directory in $Context.working) { $null=Get-StagingAudit $directory $Context.sid }
        if (Test-StagingItemExists $Context.stagedHeader) { throw 'COPY_EXISTS' }
        $bytes=Read-CompileInput $Context.sourceHeader $Context.sid -Header
        $stream=Write-CompileFile $Context.stagedHeader $Context.sid $bytes
        $script:copyCreated=$true; [Array]::Clear($bytes,0,$bytes.Length)
        $audit=Get-CompileFileAudit $stream $Context.stagedHeader $Context.sid
        $null=& $Consume $audit
    } finally {
        if ($bytes) {[Array]::Clear($bytes,0,$bytes.Length)}
        if ($stream) {$stream.Dispose()}
        if ($script:copyCreated) {
            try {
                [IO.File]::Delete($Context.stagedHeader)
                if (Test-StagingItemExists $Context.stagedHeader) {throw 'still exists'}
                $script:copyRemoved=$true
            } catch {throw 'CLEANUP_FAILED'}
        }
    }
}

function Invoke-CompileLocalStaging {
    $exitCode=0; $copyMode=$false
    try {
        if (-not [Console]::IsInputRedirected -or -not [Console]::IsOutputRedirected) {throw 'INPUT_REJECTED'}
        $line=[Console]::In.ReadLine()
        if (-not $line -or $line.Length -gt 2048) {throw 'INPUT_REJECTED'}
        $request=$line|ConvertFrom-Json; $keys=@($request.PSObject.Properties.Name)
        if ($keys.Count -ne 4 -or @($keys|Where-Object {$_ -notin @('schemaVersion','operation','buildId','expectedRoot')}).Count -or
            $request.schemaVersion -ne 1 -or $request.operation -notin @('prepare','copy-header')) {throw 'INPUT_REJECTED'}
        $context=Get-CompileContext $request.buildId $request.expectedRoot
        if ($request.operation -eq 'prepare') {
            $result=Prepare-CompileWorkingDirs $context
            [Console]::Out.WriteLine(($result|ConvertTo-Json -Depth 6 -Compress))
        } else {
            $copyMode=$true
            Use-StagedHeaderCopy $context {
                param($audit)
                [Console]::Out.WriteLine((@{status='READY';audit=$audit}|ConvertTo-Json -Depth 5 -Compress));[Console]::Out.Flush()
                $null=[Console]::In.Read()
            }
        }
    } catch {
        $code=$_.Exception.Message
        if ($code -notin @('PATH_REJECTED','ACL_REJECTED','INPUT_REJECTED','WORKING_EXISTS','COPY_EXISTS','FORMAT_REJECTED','VERIFY_FAILED','CLEANUP_FAILED')) {$code='STAGING_FAILED'}
        [Console]::Error.Write('CNC_COMPILE_STAGING_ERROR:'+$code);$exitCode=1
    } finally {
        if ($copyMode) {[Console]::Out.WriteLine((@{status='CLOSED';created=$script:copyCreated;removed=$script:copyRemoved}|ConvertTo-Json -Compress))}
    }
    exit $exitCode
}
if ($MyInvocation.InvocationName -ne '.') {Invoke-CompileLocalStaging}
