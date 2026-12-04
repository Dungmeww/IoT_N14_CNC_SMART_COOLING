# Non-secret fixtures only. Never changes the existing account files or ACLs.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '..\scripts\read-mqtt-dpapi.ps1')
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$checks = 0
function Private-Acl([bool]$Directory = $false) {
    $acl = if ($Directory) { [Security.AccessControl.DirectorySecurity]::new() } else { [Security.AccessControl.FileSecurity]::new() }
    $acl.SetOwner([Security.Principal.SecurityIdentifier]::new($sid))
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($identity in @($sid, 'S-1-5-18')) {
        $rule = if ($Directory) {
            [Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($identity), 'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow')
        } else {
            [Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($identity), 'FullControl', 'Allow')
        }
        $acl.AddAccessRule($rule)
    }
    return $acl
}
function Expect-Rejection([scriptblock]$Action, [string]$Code) {
    $rejected = $false
    try { & $Action } catch { $rejected = $_.Exception.Message -eq $Code }
    if (-not $rejected) { throw 'Check failed (details redacted)' }
    $script:checks++
}
$fixture = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) ('IoT-CNC\provider-check-' + [Guid]::NewGuid().ToString('N'))
$junction = Join-Path $fixture 'link'
try {
    $valid = Private-Acl
    Assert-PrivateAcl $valid $sid; $checks++
    $bad = Private-Acl; $bad.SetOwner([Security.Principal.SecurityIdentifier]::new('S-1-5-18'))
    Expect-Rejection { Assert-PrivateAcl $bad $sid } 'ACL_REJECTED'
    $bad = Private-Acl; $bad.SetAccessRuleProtection($false, $false)
    Expect-Rejection { Assert-PrivateAcl $bad $sid } 'ACL_REJECTED'
    $bad = Private-Acl
    $bad.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'), 'Read', 'Allow'))
    Expect-Rejection { Assert-PrivateAcl $bad $sid } 'ACL_REJECTED'
    $bad = Private-Acl
    $bad.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($sid), 'Write', 'Deny'))
    Expect-Rejection { Assert-PrivateAcl $bad $sid } 'ACL_REJECTED'
    $parent = Private-Acl $true
    $parent.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'), 'Read', 'Allow'))
    Assert-StorageParentAcl $parent $sid; $checks++
    $parent.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'), 'Write', 'Allow'))
    Expect-Rejection { Assert-StorageParentAcl $parent $sid } 'ACL_REJECTED'

    $directory = Join-Path $fixture 'IoT-CNC\mosquitto\client-secrets'
    $null = New-Item -ItemType Directory -Path $directory
    foreach ($d in @($fixture, (Join-Path $fixture 'IoT-CNC'), (Join-Path $fixture 'IoT-CNC\mosquitto'), $directory)) {
        [IO.Directory]::SetAccessControl($d, (Private-Acl $true))
    }
    $file = Join-Path $directory 'sample.bin'
    [IO.File]::WriteAllBytes($file, [byte[]]::new(256))
    [IO.File]::SetAccessControl($file, (Private-Acl))
    Assert-SecretPath $file $file; $checks++
    Expect-Rejection { Assert-SecretPath $file (Join-Path $directory 'other.bin') } 'PATH_REJECTED'
    Expect-Rejection { Assert-SecretPath (Join-Path $directory 'missing.bin') (Join-Path $directory 'missing.bin') } 'PATH_REJECTED'
    Expect-Rejection { Assert-SecretPath $directory $directory } 'PATH_REJECTED'
    $null = New-Item -ItemType Junction -Path $junction -Target $directory
    $linkedFile = Join-Path $junction 'sample.bin'
    Expect-Rejection { Assert-SecretPath $linkedFile $linkedFile } 'PATH_REJECTED'
    # With correct metadata, non-DPAPI bytes fail at Unprotect. With a broad
    # DACL, the same file is rejected earlier, before blob reading/decryption.
    Expect-Rejection { Read-CheckedDpapi $file $file $fixture } 'DPAPI_REJECTED'
    $bad = Private-Acl
    $bad.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'), 'Read', 'Allow'))
    [IO.File]::SetAccessControl($file, $bad)
    Expect-Rejection { Read-CheckedDpapi $file $file $fixture } 'ACL_REJECTED'
} catch {
    [Console]::Error.Write(('DPAPI metadata checks failed (details redacted); completed:' + $checks))
    exit 1
} finally {
    # Remove only this unique fixture, never the private account directory.
    $approvedParent = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'IoT-CNC'
    if ([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($fixture)) -ne $approvedParent -or
        [IO.Path]::GetFileName($fixture) -notmatch '^provider-check-[0-9a-f]{32}$') { throw 'Cleanup boundary rejected' }
    if (Test-Path -LiteralPath $junction) { [IO.Directory]::Delete($junction) }
    if (Test-Path -LiteralPath $fixture) { Remove-Item -LiteralPath $fixture -Recurse -Force }
}
[Console]::Out.WriteLine(('CHECKS_PASS:' + $checks + ';FIXTURE_REMOVED:' + (-not [IO.Directory]::Exists($fixture))))
