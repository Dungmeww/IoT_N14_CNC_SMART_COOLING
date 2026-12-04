# Uses only a unique non-secret fixture; never changes a real staging ACL.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '..\scripts\local-staging.ps1')
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$passed = [Collections.Generic.List[string]]::new()
function Rejected([scriptblock]$Action, [string]$Code, [string]$Name) {
    $matched = $false
    try { & $Action } catch { $matched = $_.Exception.Message -eq $Code }
    if (-not $matched) { throw 'CHECK_FAILED' }
    $passed.Add($Name)
}
$base = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'IoT-CNC'
$fixture = Join-Path $base ('staging-check-' + [Guid]::NewGuid().ToString('N'))
$link = Join-Path $fixture 'link'
try {
    $acl = New-StagingAcl $sid
    Assert-StagingAcl $acl $sid; $passed.Add('exact user+SYSTEM protected FullControl')
    $bad = New-StagingAcl $sid; $bad.SetOwner([Security.Principal.SecurityIdentifier]::new('S-1-5-18'))
    Rejected { Assert-StagingAcl $bad $sid } 'ACL_REJECTED' 'wrong owner rejected'
    $bad = New-StagingAcl $sid; $bad.SetAccessRuleProtection($false,$false)
    Rejected { Assert-StagingAcl $bad $sid } 'ACL_REJECTED' 'unprotected DACL rejected'
    $bad = New-StagingAcl $sid
    $bad.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'),'Read','Allow'))
    Rejected { Assert-StagingAcl $bad $sid } 'ACL_REJECTED' 'extra SID rejected'
    $bad = New-StagingAcl $sid
    $bad.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($sid),'Read','ContainerInherit, ObjectInherit','None','Allow'))
    Rejected { Assert-StagingAcl $bad $sid } 'ACL_REJECTED' 'insufficient rights rejected'
    $bad = New-StagingAcl $sid
    $bad.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-5-18'),'FullControl','Allow'))
    Rejected { Assert-StagingAcl $bad $sid } 'ACL_REJECTED' 'missing inheritance flags rejected'
    $bad = New-StagingAcl $sid
    $bad.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($sid),'Read','Deny'))
    Rejected { Assert-StagingAcl $bad $sid } 'ACL_REJECTED' 'deny rule rejected'
    $parent = New-StagingAcl $sid
    $parent.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'),'Read','Allow'))
    Assert-StagingParent $parent $sid; $passed.Add('ordinary parent read grant accepted')
    $parent.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'),'Write','Allow'))
    Rejected { Assert-StagingParent $parent $sid } 'ACL_REJECTED' 'untrusted parent mutation rejected'
    if (-not (New-StagingDirectory $fixture $sid)) { throw 'CHECK_FAILED' }
    $before = (Get-StagingAudit $fixture $sid).sddl
    if (New-StagingDirectory $fixture $sid) { throw 'CHECK_FAILED' }
    if ((Get-StagingAudit $fixture $sid).sddl -ne $before) { throw 'CHECK_FAILED' }
    $passed.Add('private creation and existing valid DACL unchanged')

    $probe = Join-Path $fixture 'nonsecret-probe.txt'
    [IO.File]::WriteAllText($probe, 'non-secret ACL probe')
    $fileAcl = [IO.File]::GetAccessControl($probe)
    $rules = @($fileAcl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
    if ($fileAcl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $sid -or $rules.Count -ne 2 -or
        @($rules|Where-Object {$_.IdentityReference.Value -notin @($sid,'S-1-5-18') -or -not $_.IsInherited -or $_.AccessControlType -ne 'Allow' -or $_.FileSystemRights -ne 'FullControl'}).Count) { throw 'CHECK_FAILED' }
    $passed.Add('child file inherits only user+SYSTEM FullControl')
    $loose = Join-Path $fixture 'loose'
    $null = New-StagingDirectory $loose $sid
    $bad = New-StagingAcl $sid
    $bad.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'),'Read','Allow'))
    [IO.Directory]::SetAccessControl($loose,$bad)
    $badBefore = [IO.Directory]::GetAccessControl($loose).GetSecurityDescriptorSddlForm('All')
    Rejected { New-StagingDirectory $loose $sid } 'ACL_REJECTED' 'existing broad DACL rejected without repair'
    if ([IO.Directory]::GetAccessControl($loose).GetSecurityDescriptorSddlForm('All') -ne $badBefore) { throw 'CHECK_FAILED' }
    $passed.Add('rejected DACL remains unchanged')
    $target = Join-Path $fixture 'target'; $null = New-StagingDirectory $target $sid
    $null = New-Item -ItemType Junction -Path $link -Target $target
    Rejected { Get-StagingAudit $link $sid } 'PATH_REJECTED' 'junction rejected'
    if (@([IO.Directory]::GetFileSystemEntries($target)).Count -ne 0) { throw 'CHECK_FAILED' }
} catch {
    [Console]::Error.Write(('Staging checks failed; completed:' + $passed.Count))
    exit 1
} finally {
    if ([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($fixture)) -ne $base -or
        [IO.Path]::GetFileName($fixture) -notmatch '^staging-check-[0-9a-f]{32}$') { throw 'Cleanup boundary rejected' }
    if (Test-Path -LiteralPath $link) { [IO.Directory]::Delete($link) }
    if (Test-Path -LiteralPath $fixture) { Remove-Item -LiteralPath $fixture -Recurse -Force }
}
[Console]::Out.WriteLine((@{checks=$passed.ToArray();fixture_removed=(-not [IO.Directory]::Exists($fixture));child_file_sddl=$fileAcl.GetSecurityDescriptorSddlForm('All')}|ConvertTo-Json -Depth 4 -Compress))
