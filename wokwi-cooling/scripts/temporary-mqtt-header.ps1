# Private stdin carries header bytes; stdout carries metadata only.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
. (Join-Path $PSScriptRoot 'local-staging.ps1')
$script:headerCreated = $false
$script:headerRemoved = $false

function New-HeaderAcl([string]$Sid) {
    $acl = [Security.AccessControl.FileSecurity]::new()
    $acl.SetOwner([Security.Principal.SecurityIdentifier]::new($Sid))
    $acl.SetAccessRuleProtection($true,$false)
    foreach ($identity in @($Sid,'S-1-5-18')) {
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($identity),'FullControl','Allow'))
    }
    return $acl
}

function Assert-HeaderAcl($Acl,[string]$Sid) {
    if ($Acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $Sid -or -not $Acl.AreAccessRulesProtected) { throw 'ACL_REJECTED' }
    $rules = @($Acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
    $seen = @{}
    if ($rules.Count -ne 2) { throw 'ACL_REJECTED' }
    foreach ($rule in $rules) {
        $identity = $rule.IdentityReference.Value
        if ($identity -notin @($Sid,'S-1-5-18') -or $seen.ContainsKey($identity) -or $rule.IsInherited -or
            $rule.AccessControlType -ne 'Allow' -or $rule.FileSystemRights -ne 'FullControl' -or
            $rule.InheritanceFlags -ne 'None' -or $rule.PropagationFlags -ne 'None') { throw 'ACL_REJECTED' }
        $seen[$identity] = $true
    }
}

function Assert-HeaderBytes([byte[]]$Bytes) {
    $prefix = [Text.Encoding]::ASCII.GetBytes("#pragma once`n#define CNC_MQTT_USERNAME `"cnc_esp32`"`n#define CNC_MQTT_PASSWORD `"")
    if ($Bytes.Length -ne $prefix.Length + 46) { throw 'FORMAT_REJECTED' }
    for ($i=0;$i -lt $prefix.Length;$i++) { if ($Bytes[$i] -ne $prefix[$i]) { throw 'FORMAT_REJECTED' } }
    for ($i=$prefix.Length;$i -lt $prefix.Length+43;$i++) {
        $b=$Bytes[$i]
        if (-not (($b -ge 65 -and $b -le 90) -or ($b -ge 97 -and $b -le 122) -or ($b -ge 48 -and $b -le 57) -or $b -eq 43 -or $b -eq 47)) { throw 'FORMAT_REJECTED' }
    }
    if ($Bytes[$Bytes.Length-3] -ne 61 -or $Bytes[$Bytes.Length-2] -ne 34 -or $Bytes[$Bytes.Length-1] -ne 10) { throw 'FORMAT_REJECTED' }
}

function Use-TemporaryMqttHeader([string]$BuildId,[string]$ExpectedRoot,[byte[]]$Bytes,[scriptblock]$Consume) {
    $stream=$null; $readback=$null; $path=$null
    $script:headerCreated=$false; $script:headerRemoved=$false
    try {
        if ($BuildId -cnotmatch '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$') { throw 'PATH_REJECTED' }
        $appData=[Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)
        $root=Join-Path $appData 'IoT-CNC\profiles\local'
        if (-not [string]::Equals($ExpectedRoot,$root,[StringComparison]::OrdinalIgnoreCase)) { throw 'PATH_REJECTED' }
        $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        foreach ($parent in @($appData,(Join-Path $appData 'IoT-CNC'),(Join-Path $appData 'IoT-CNC\profiles'))) {
            Assert-StagingPath $parent
            Assert-StagingParent ([IO.Directory]::GetAccessControl($parent)) $sid
        }
        $build=Join-Path (Join-Path $root 'builds') $BuildId
        $workspace=Join-Path $build 'firmware'
        foreach ($directory in @($root,(Join-Path $root 'builds'),$build,$workspace)) { $null=Get-StagingAudit $directory $sid }
        Assert-HeaderBytes $Bytes
        $path=Join-Path $workspace 'mqtt_private.h'
        if (Test-StagingItemExists $path) { throw 'HEADER_EXISTS' }
        # CreateNew refuses a racing/pre-existing file. Its DACL is private at
        # creation; keep the handle (share Read only) through the callback.
        $stream=[IO.FileStream]::new($path,[IO.FileMode]::CreateNew,[Security.AccessControl.FileSystemRights]'Read, Write',
            [IO.FileShare]::Read,4096,[IO.FileOptions]::None,(New-HeaderAcl $sid))
        $script:headerCreated=$true
        Assert-HeaderAcl ($stream.GetAccessControl()) $sid
        $stream.Write($Bytes,0,$Bytes.Length); $stream.Flush($true)
        $stream.Position=0; $readback=[byte[]]::new($Bytes.Length); $offset=0
        while ($offset -lt $readback.Length) {
            $n=$stream.Read($readback,$offset,$readback.Length-$offset)
            if ($n -eq 0) { throw 'VERIFY_FAILED' }; $offset+=$n
        }
        if ($stream.Length -ne $Bytes.Length) { throw 'VERIFY_FAILED' }
        for ($i=0;$i -lt $Bytes.Length;$i++) { if ($readback[$i] -ne $Bytes[$i]) { throw 'VERIFY_FAILED' } }
        $acl=$stream.GetAccessControl(); Assert-HeaderAcl $acl $sid
        [Array]::Clear($Bytes,0,$Bytes.Length); [Array]::Clear($readback,0,$readback.Length)
        $audit=[pscustomobject]@{status='READY';path=$path;owner=$sid;protected=$acl.AreAccessRulesProtected;
            roundtrip_verified=$true;sddl=$acl.GetSecurityDescriptorSddlForm('All');
            rules=@($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])|ForEach-Object {
                [pscustomobject]@{sid=$_.IdentityReference.Value;rights=$_.FileSystemRights.ToString();type=$_.AccessControlType.ToString();inherited=$_.IsInherited}})}
        $null=& $Consume $audit
    } finally {
        if ($Bytes) { [Array]::Clear($Bytes,0,$Bytes.Length) }
        if ($readback) { [Array]::Clear($readback,0,$readback.Length) }
        if ($stream) { $stream.Dispose() }
        if ($script:headerCreated) {
            try {
                [IO.File]::Delete($path)
                if (Test-StagingItemExists $path) { throw 'still exists' }
                $script:headerRemoved=$true
            } catch { throw 'CLEANUP_FAILED' }
        }
    }
}

function Invoke-TemporaryMqttHeader {
    $bytes=$null; $exitCode=0
    try {
        if (-not [Console]::IsInputRedirected -or -not [Console]::IsOutputRedirected) { throw 'INPUT_REJECTED' }
        $inputStream=[Console]::OpenStandardInput()
        $metadata=[Collections.Generic.List[byte]]::new()
        while ($true) {
            $b=$inputStream.ReadByte()
            if ($b -eq -1 -or $metadata.Count -gt 2048) { throw 'INPUT_REJECTED' }
            if ($b -eq 10) { break }; $metadata.Add([byte]$b)
        }
        $request=[Text.Encoding]::UTF8.GetString($metadata.ToArray())|ConvertFrom-Json
        $keys=@($request.PSObject.Properties.Name)
        if ($keys.Count -ne 4 -or @($keys|Where-Object {$_ -notin @('schemaVersion','buildId','expectedRoot','payloadLength')}).Count -or
            $request.schemaVersion -ne 1 -or $request.payloadLength -lt 1 -or $request.payloadLength -gt 512) { throw 'INPUT_REJECTED' }
        $bytes=[byte[]]::new([int]$request.payloadLength); $offset=0
        while ($offset -lt $bytes.Length) {
            $n=$inputStream.Read($bytes,$offset,$bytes.Length-$offset)
            if ($n -eq 0) { throw 'INPUT_REJECTED' }; $offset+=$n
        }
        Use-TemporaryMqttHeader $request.buildId $request.expectedRoot $bytes {
            param($audit)
            [Console]::Out.WriteLine(($audit|ConvertTo-Json -Depth 5 -Compress)); [Console]::Out.Flush()
            # EOF/any control byte ends this scoped use and runs finally.
            $null=$inputStream.ReadByte()
        }
    } catch {
        $code=$_.Exception.Message
        if ($code -notin @('INPUT_REJECTED','PATH_REJECTED','ACL_REJECTED','HEADER_EXISTS','FORMAT_REJECTED','VERIFY_FAILED','CLEANUP_FAILED')) { $code='HEADER_FAILED' }
        [Console]::Error.Write('CNC_HEADER_ERROR:'+$code); $exitCode=1
    } finally {
        if ($bytes) { [Array]::Clear($bytes,0,$bytes.Length) }
        [Console]::Out.WriteLine((@{status='CLOSED';created=$script:headerCreated;removed=$script:headerRemoved}|ConvertTo-Json -Compress))
    }
    exit $exitCode
}
if ($MyInvocation.InvocationName -ne '.') { Invoke-TemporaryMqttHeader }
