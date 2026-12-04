# Node-RED Local's DPAPI credentialSecret only. Never handles MQTT passwords.
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
. (Join-Path $PSScriptRoot 'temporary-mqtt-header.ps1')
$raw=$null;$blob=$null;$clear=$null;$output=$null;$stream=$null
try {
    if (-not [Console]::IsInputRedirected -or -not [Console]::IsOutputRedirected) {throw 'INPUT_REJECTED'}
    $line=[Console]::In.ReadToEnd()
    if ($line.Length -gt 2048) {throw 'INPUT_REJECTED'}
    $request=$line|ConvertFrom-Json;$keys=@($request.PSObject.Properties.Name)
    if ($keys.Count -ne 3 -or @($keys|Where-Object {$_ -notin @('schemaVersion','operation','expectedRoot')}).Count -or
        $request.schemaVersion -ne 1 -or $request.operation -notin @('prepare','read')) {throw 'INPUT_REJECTED'}
    $appData=[Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)
    $root=Join-Path $appData 'IoT-CNC\profiles\local';$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    if (-not [string]::Equals($root,$request.expectedRoot,[StringComparison]::OrdinalIgnoreCase)) {throw 'PATH_REJECTED'}
    foreach($parent in @($appData,(Join-Path $appData 'IoT-CNC'),(Join-Path $appData 'IoT-CNC\profiles'))) {
        Assert-StagingPath $parent;Assert-StagingParent ([IO.Directory]::GetAccessControl($parent)) $sid
    }
    $null=Get-StagingAudit $root $sid
    $runtime=Join-Path $root 'runtime';$logs=Join-Path $root 'logs';$key=Join-Path $root 'node-red-key.dpapi'
    if($request.operation -eq 'prepare'){
        $null=New-StagingDirectory $runtime $sid;$null=New-StagingDirectory $logs $sid
    }
    $dirs=@(Get-StagingAudit $runtime $sid;Get-StagingAudit $logs $sid)
    Add-Type -AssemblyName System.Security
    $created=$false
    if(-not (Test-StagingItemExists $key)){
        if($request.operation -ne 'prepare'){throw 'KEY_MISSING'}
        # Never replace a lost key for an existing encrypted credential store.
        if(Test-StagingItemExists (Join-Path $runtime 'flows_cred.json')){throw 'KEY_MISSING'}
        $raw=[byte[]]::new(32);$rng=[Security.Cryptography.RandomNumberGenerator]::Create()
        try{$rng.GetBytes($raw)}finally{$rng.Dispose()}
        $blob=[Security.Cryptography.ProtectedData]::Protect($raw,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
        $stream=[IO.FileStream]::new($key,[IO.FileMode]::CreateNew,[Security.AccessControl.FileSystemRights]'Read, Write',
            [IO.FileShare]::Read,4096,[IO.FileOptions]::None,(New-HeaderAcl $sid))
        Assert-HeaderAcl ($stream.GetAccessControl()) $sid
        $stream.Write($blob,0,$blob.Length);$stream.Flush($true);$stream.Dispose();$stream=$null;$created=$true
    }
    $attr=[IO.File]::GetAttributes($key)
    if(($attr -band [IO.FileAttributes]::Directory) -or ($attr -band [IO.FileAttributes]::ReparsePoint)){throw 'PATH_REJECTED'}
    $stream=[IO.FileStream]::new($key,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
    $acl=$stream.GetAccessControl();Assert-HeaderAcl $acl $sid
    if($stream.Length -lt 128 -or $stream.Length -gt 4096){throw 'KEY_REJECTED'}
    $blob=[byte[]]::new([int]$stream.Length);$offset=0
    while($offset -lt $blob.Length){$n=$stream.Read($blob,$offset,$blob.Length-$offset);if($n -eq 0){throw 'KEY_REJECTED'};$offset+=$n}
    $clear=[Security.Cryptography.ProtectedData]::Unprotect($blob,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
    if($clear.Length -ne 32){throw 'KEY_REJECTED'}
    if($request.operation -eq 'read'){
        $output=[Text.Encoding]::ASCII.GetBytes([Convert]::ToBase64String($clear));$pipe=[Console]::OpenStandardOutput();$pipe.Write($output,0,$output.Length);$pipe.Flush()
    }else{
        [Console]::Out.WriteLine((@{status='LOCAL_NODE_RED_STORAGE_READY';keyCreated=$created;keyPath=$key;keyProtected=$true;
            keySddl=$acl.GetSecurityDescriptorSddlForm('All');directories=$dirs}|ConvertTo-Json -Depth 6 -Compress))
    }
    exit 0
}catch{[Console]::Error.Write('Local Node-RED key operation failed (redacted)');exit 1}
finally{
    if($stream){$stream.Dispose()}
    foreach($bytes in @($raw,$blob,$clear,$output)){if($null -ne $bytes){[Array]::Clear($bytes,0,$bytes.Length)}}
}
