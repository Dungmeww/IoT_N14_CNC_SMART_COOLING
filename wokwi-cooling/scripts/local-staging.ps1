# Standalone metadata-only staging setup. No credential/header/build operations.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Assert-StagingPath([string]$Path) {
    try {
        $current = $Path
        while ($current) {
            $attributes = [IO.File]::GetAttributes($current)
            if (($attributes -band [IO.FileAttributes]::ReparsePoint) -or
                -not ($attributes -band [IO.FileAttributes]::Directory)) { throw 'type/link' }
            $current = [IO.Path]::GetDirectoryName($current)
        }
    } catch { throw 'PATH_REJECTED' }
}

function Test-StagingItemExists([string]$Path) {
    try { $null = Get-Item -LiteralPath $Path -Force -ErrorAction Stop; return $true }
    catch {
        if ($_.CategoryInfo.Category -eq 'ObjectNotFound') { return $false }
        throw 'PATH_REJECTED'
    }
}

function Assert-StagingParent($Security, [string]$UserSid) {
    $trusted = @($UserSid, 'S-1-5-18', 'S-1-5-32-544')
    if ($Security.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin $trusted) { throw 'ACL_REJECTED' }
    $rules = @($Security.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
    if ($rules.Count -eq 0) { throw 'ACL_REJECTED' }
    $mutation = [Security.AccessControl.FileSystemRights]'Write, Delete, DeleteSubdirectoriesAndFiles, ChangePermissions, TakeOwnership'
    foreach ($rule in $rules) {
        if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -notin $trusted -and
            ($rule.FileSystemRights -band $mutation)) { throw 'ACL_REJECTED' }
    }
}

function New-StagingAcl([string]$UserSid) {
    $acl = [Security.AccessControl.DirectorySecurity]::new()
    $acl.SetOwner([Security.Principal.SecurityIdentifier]::new($UserSid))
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($sid in @($UserSid, 'S-1-5-18')) {
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
            [Security.Principal.SecurityIdentifier]::new($sid), 'FullControl',
            'ContainerInherit, ObjectInherit', 'None', 'Allow'))
    }
    return $acl
}

function Assert-StagingAcl($Security, [string]$UserSid) {
    if ($Security.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $UserSid -or
        -not $Security.AreAccessRulesProtected) { throw 'ACL_REJECTED' }
    $rules = @($Security.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
    if ($rules.Count -ne 2) { throw 'ACL_REJECTED' }
    $seen = @{}
    foreach ($rule in $rules) {
        $sid = $rule.IdentityReference.Value
        if ($sid -notin @($UserSid, 'S-1-5-18') -or $seen.ContainsKey($sid) -or $rule.IsInherited -or
            $rule.AccessControlType -ne 'Allow' -or $rule.FileSystemRights -ne [Security.AccessControl.FileSystemRights]::FullControl -or
            $rule.InheritanceFlags -ne [Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit' -or
            $rule.PropagationFlags -ne [Security.AccessControl.PropagationFlags]::None) { throw 'ACL_REJECTED' }
        $seen[$sid] = $true
    }
}

function Get-StagingAudit([string]$Path, [string]$UserSid) {
    Assert-StagingPath $Path
    $acl = [IO.Directory]::GetAccessControl($Path)
    Assert-StagingAcl $acl $UserSid
    return [pscustomobject]@{path=$Path;verified=$true;owner=$acl.GetOwner([Security.Principal.SecurityIdentifier]).Value;
        protected=$acl.AreAccessRulesProtected;sddl=$acl.GetSecurityDescriptorSddlForm([Security.AccessControl.AccessControlSections]::All);
        rules=@($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])|ForEach-Object {
            [pscustomobject]@{sid=$_.IdentityReference.Value;rights=$_.FileSystemRights.ToString();type=$_.AccessControlType.ToString();
                inherited=$_.IsInherited;inheritance=$_.InheritanceFlags.ToString();propagation=$_.PropagationFlags.ToString()}})}
}

function New-StagingDirectory([string]$Path, [string]$UserSid, [switch]$Exclusive) {
    if (Test-StagingItemExists $Path) {
        if ($Exclusive) { throw 'STAGING_EXISTS' }
        $null = Get-StagingAudit $Path $UserSid
        return $false # Verify only: never repair/tighten an existing directory.
    }
    Assert-StagingPath ([IO.Path]::GetDirectoryName($Path))
    # Win32 creates one directory with its security descriptor and atomically
    # fails if another caller won the name; .NET CreateDirectory reuses it.
    if (-not ('CncPrivateDirectoryNative' -as [type])) {
        Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class CncPrivateDirectoryNative {
    [StructLayout(LayoutKind.Sequential)]
    private struct SecurityAttributes {
        public int Length;
        public IntPtr Descriptor;
        public int InheritHandle;
    }
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true, ExactSpelling=true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CreateDirectoryW(string path, ref SecurityAttributes attributes);
    public static int Create(string path, byte[] descriptor) {
        var pinned = GCHandle.Alloc(descriptor, GCHandleType.Pinned);
        try {
            var attributes = new SecurityAttributes {
                Length = Marshal.SizeOf(typeof(SecurityAttributes)),
                Descriptor = pinned.AddrOfPinnedObject(), InheritHandle = 0
            };
            return CreateDirectoryW(path, ref attributes) ? 0 : Marshal.GetLastWin32Error();
        } finally { pinned.Free(); }
    }
}
'@
    }
    $security = (New-StagingAcl $UserSid).GetSecurityDescriptorBinaryForm()
    $result = [CncPrivateDirectoryNative]::Create($Path, $security)
    if ($result -in @(80,183)) {
        if ($Exclusive) { throw 'STAGING_EXISTS' }
        $null = Get-StagingAudit $Path $UserSid
        return $false
    }
    if ($result -ne 0) { throw 'STAGING_FAILED' }
    $null = Get-StagingAudit $Path $UserSid
    return $true
}

function Invoke-LocalStaging {
    try {
        if (-not [Console]::IsInputRedirected -or -not [Console]::IsOutputRedirected) { throw 'INPUT_REJECTED' }
        $text = [Console]::In.ReadToEnd()
        if ($text.Length -gt 2048) { throw 'INPUT_REJECTED' }
        $request = $text | ConvertFrom-Json
        $keys = @($request.PSObject.Properties.Name)
        if ($keys.Count -ne 4 -or @($keys|Where-Object {$_ -notin @('schemaVersion','operation','buildId','expectedRoot')}).Count -or
            $request.schemaVersion -ne 1 -or $request.operation -notin @('create','inspect') -or
            $request.expectedRoot -isnot [string]) { throw 'INPUT_REJECTED' }
        if ($null -ne $request.buildId -and ($request.buildId -isnot [string] -or $request.buildId -cnotmatch '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$')) { throw 'INPUT_REJECTED' }
        if ($request.operation -eq 'create' -and $null -eq $request.buildId) { throw 'INPUT_REJECTED' }
        $appData = [Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)
        $base = Join-Path $appData 'IoT-CNC'
        $profiles = Join-Path $base 'profiles'
        $root = Join-Path $profiles 'local'
        $builds = Join-Path $root 'builds'
        if (-not [string]::Equals($request.expectedRoot, $root, [StringComparison]::OrdinalIgnoreCase)) { throw 'PATH_REJECTED' }
        $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        foreach ($parent in @($appData, $base)) {
            Assert-StagingPath $parent
            Assert-StagingParent ([IO.Directory]::GetAccessControl($parent)) $sid
        }
        $paths = @($root, $builds)
        if ($null -ne $request.buildId) {
            $build = Join-Path $builds $request.buildId
            $paths += @($build, (Join-Path $build 'firmware'))
        }
        $created = @()
        if ($request.operation -eq 'create') {
            # Refuse an existing ID before creating/changing anything.
            if (Test-StagingItemExists $build) { throw 'STAGING_EXISTS' }
            if (Test-StagingItemExists $profiles) {
                Assert-StagingPath $profiles
                Assert-StagingParent ([IO.Directory]::GetAccessControl($profiles)) $sid
            } elseif (New-StagingDirectory $profiles $sid) { $created += $profiles }
            foreach ($directory in $paths) {
                $exclusive = $directory -eq $build -or $directory -eq (Join-Path $build 'firmware')
                if (New-StagingDirectory $directory $sid -Exclusive:$exclusive) { $created += $directory }
            }
        }
        $audits = @($paths|ForEach-Object {Get-StagingAudit $_ $sid})
        [Console]::Out.WriteLine((@{schemaVersion=1;operation=$request.operation;verified=$true;created=$created;directories=$audits}|ConvertTo-Json -Depth 6 -Compress))
        exit 0
    } catch {
        $code = $_.Exception.Message
        if ($code -notin @('INPUT_REJECTED','PATH_REJECTED','ACL_REJECTED','STAGING_EXISTS')) { $code = 'STAGING_FAILED' }
        [Console]::Error.Write('CNC_STAGING_ERROR:' + $code)
        exit 1
    }
}
if ($MyInvocation.InvocationName -ne '.') { Invoke-LocalStaging }
