param([string]$BuildId,[ValidateSet('hold','helper-fault','acl-fault')][string]$Mode='hold')
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '..\scripts\compile-local-staging.ps1')
$root=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'IoT-CNC\profiles\local'
$context=Get-CompileContext $BuildId $root
# Public synthetic value, unrelated to either real MQTT account.
$prefix=[Text.Encoding]::ASCII.GetBytes("#pragma once`n#define CNC_MQTT_USERNAME `"cnc_esp32`"`n#define CNC_MQTT_PASSWORD `"")
$body=[Text.Encoding]::ASCII.GetBytes(('A'*43)+'=')
$bytes=[byte[]]::new($prefix.Length+$body.Length+2)
[Array]::Copy($prefix,0,$bytes,0,$prefix.Length);[Array]::Copy($body,0,$bytes,$prefix.Length,$body.Length)
$bytes[$bytes.Length-2]=34;$bytes[$bytes.Length-1]=10
$faultVerified=$false; $noRepair=$true
try {
    Use-TemporaryMqttHeader $BuildId $root $bytes {
        param($audit)
        if ($Mode -eq 'hold') {
            [Console]::Out.WriteLine((@{status='READY';audit=$audit}|ConvertTo-Json -Depth 5 -Compress));[Console]::Out.Flush()
            $null=[Console]::In.Read()
        } elseif ($Mode -eq 'helper-fault') {
            $expected=$false
            try {Use-StagedHeaderCopy $context {throw 'TEST_AFTER_COPY'}} catch {$expected=$_.Exception.Message -eq 'TEST_AFTER_COPY'}
            if (-not $expected -or -not $script:copyCreated -or -not $script:copyRemoved -or [IO.File]::Exists($context.stagedHeader)) {throw 'FAULT_CHECK_FAILED'}
            $script:faultVerified=$true
        } else {
            $cache=Join-Path $context.build 'cache'
            $bad=New-StagingAcl $context.sid
            $bad.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'),'Read','Allow'))
            [IO.Directory]::SetAccessControl($cache,$bad)
            $before=[IO.Directory]::GetAccessControl($cache).GetSecurityDescriptorSddlForm('All')
            $expected=$false
            try {Use-StagedHeaderCopy $context {throw 'MUST_NOT_CONSUME'}} catch {$expected=$_.Exception.Message -eq 'ACL_REJECTED'}
            $script:noRepair=[IO.Directory]::GetAccessControl($cache).GetSecurityDescriptorSddlForm('All') -eq $before
            if (-not $expected -or [IO.File]::Exists($context.stagedHeader) -or -not $script:noRepair) {throw 'FAULT_CHECK_FAILED'}
            $script:faultVerified=$true
        }
    }
} catch {[Console]::Error.Write('Synthetic fixture failed (redacted)');exit 1}
finally {[Array]::Clear($body,0,$body.Length)}
$gone=-not [IO.File]::Exists($context.sourceHeader) -and -not [IO.File]::Exists($context.stagedHeader)
if (-not $gone -or -not $script:headerRemoved) {[Console]::Error.Write('Synthetic fixture cleanup failed');exit 1}
[Console]::Out.WriteLine((@{status='CLOSED';source_removed=$script:headerRemoved;both_absent=$gone;fault_verified=$faultVerified;bad_acl_unchanged=$noRepair;synthetic_only=$true}|ConvertTo-Json -Compress))
