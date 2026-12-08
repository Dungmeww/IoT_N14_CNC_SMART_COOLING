# Internal pipe-only helper for mqtt-credentials.cjs. No credential CLI or logging.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# Kiểm đúng đường dẫn và từ chối liên kết chuyển hướng.
function Assert-SecretPath([string]$Path, [string]$ExpectedPath) {
    try {
        if (-not [string]::Equals($Path, $ExpectedPath, [StringComparison]::OrdinalIgnoreCase)) { throw 'path' }
        if (-not [string]::Equals([IO.Path]::GetFullPath($Path), $ExpectedPath, [StringComparison]::OrdinalIgnoreCase)) { throw 'path' }
        $current = $Path
        $first = $true
        while ($current) {
            $attributes = [IO.File]::GetAttributes($current)
            if ($attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'reparse' }
            $directory = ($attributes -band [IO.FileAttributes]::Directory) -ne 0
            if (($first -and $directory) -or (-not $first -and -not $directory)) { throw 'type' }
            $first = $false
            $current = [IO.Path]::GetDirectoryName($current)
        }
    } catch { throw 'PATH_REJECTED' }
}

# Kho credential chỉ cho tài khoản Windows hiện tại và SYSTEM đọc.
function Assert-PrivateAcl($Security, [string]$UserSid) {
    try {
        if ($Security.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $UserSid -or
            -not $Security.AreAccessRulesProtected) { throw 'owner/protection' }
        $rules = @($Security.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
        if ($rules.Count -ne 2) { throw 'rules' }
        $seen = @{}
        foreach ($rule in $rules) {
            $sid = $rule.IdentityReference.Value
            if ($sid -notin @($UserSid, 'S-1-5-18') -or $seen.ContainsKey($sid) -or
                $rule.IsInherited -or $rule.AccessControlType -ne 'Allow' -or
                ($rule.PropagationFlags -band [Security.AccessControl.PropagationFlags]::InheritOnly) -or
                ($rule.FileSystemRights -band [Security.AccessControl.FileSystemRights]::Read) -ne [Security.AccessControl.FileSystemRights]::Read) { throw 'rule' }
            $seen[$sid] = $true
        }
    } catch { throw 'ACL_REJECTED' }
}

# Kiểm thư mục cha không cho người ngoài sửa kho credential.
function Assert-StorageParentAcl($Security, [string]$UserSid) {
    # Ordinary Windows profile ancestors may grant read access to other SIDs.
    # Reject mutation grants outside current user/SYSTEM/Administrators.
    try {
        $trusted = @($UserSid, 'S-1-5-18', 'S-1-5-32-544')
        if ($Security.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin $trusted) { throw 'owner' }
        $rules = @($Security.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
        if ($rules.Count -eq 0) { throw 'empty' }
        $mutation = [Security.AccessControl.FileSystemRights]'Write, Delete, DeleteSubdirectoriesAndFiles, ChangePermissions, TakeOwnership'
        foreach ($rule in $rules) {
            if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -notin $trusted -and
                ($rule.FileSystemRights -band $mutation)) { throw 'mutation' }
        }
    } catch { throw 'ACL_REJECTED' }
}

# Chỉ đọc credential sau khi đường dẫn và quyền truy cập đều đạt.
function Read-CheckedDpapi([string]$Path, [string]$ExpectedPath, [string]$LocalAppData) {
    $stream = $null; $blob = $null; $plain = $null
    $stage = 'PATH_REJECTED'
    try {
        Assert-SecretPath $Path $ExpectedPath
        $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        $parent = [IO.Path]::GetDirectoryName($Path)
        $stage = 'ACL_REJECTED'
        foreach ($directory in @($LocalAppData, (Join-Path $LocalAppData 'IoT-CNC'), (Join-Path $LocalAppData 'IoT-CNC\mosquitto'))) {
            Assert-StorageParentAcl ([IO.Directory]::GetAccessControl($directory)) $sid
        }
        Assert-PrivateAcl ([IO.Directory]::GetAccessControl($parent)) $sid
        Assert-PrivateAcl ([IO.File]::GetAccessControl($Path)) $sid
        $stage = 'FILE_REJECTED'
        # Read-only handle, no write/delete sharing. Inspect its DACL again
        # before reading bytes; repeat the path/directory checks after opening.
        $stream = [IO.FileStream]::new($Path, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
        $stage = 'PATH_REJECTED'
        Assert-SecretPath $Path $ExpectedPath
        $stage = 'ACL_REJECTED'
        Assert-PrivateAcl ($stream.GetAccessControl()) $sid
        Assert-PrivateAcl ([IO.Directory]::GetAccessControl($parent)) $sid
        $stage = 'FILE_REJECTED'
        if ($stream.Length -lt 128 -or $stream.Length -gt 4096) { throw 'size' }
        $blob = [byte[]]::new([int]$stream.Length)
        $offset = 0
        while ($offset -lt $blob.Length) {
            $count = $stream.Read($blob, $offset, $blob.Length - $offset)
            if ($count -eq 0) { throw 'truncated' }
            $offset += $count
        }
        $stage = 'DPAPI_REJECTED'
        Add-Type -AssemblyName System.Security
        # Giải mã bằng DPAPI gắn với người dùng Windows hiện tại.
        $plain = [Security.Cryptography.ProtectedData]::Unprotect($blob, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
        $stage = 'FORMAT_REJECTED'
        # Existing accounts use base64(32 random bytes), UTF-8 ASCII, no newline.
        # Validate bytewise without making a plaintext System.String.
        if ($plain.Length -ne 44 -or $plain[43] -ne 61) { throw 'format' }
        for ($i = 0; $i -lt 43; $i++) {
            $b = $plain[$i]
            if (-not (($b -ge 65 -and $b -le 90) -or ($b -ge 97 -and $b -le 122) -or
                ($b -ge 48 -and $b -le 57) -or $b -eq 43 -or $b -eq 47)) { throw 'format' }
        }
        # Only the private stdout pipe receives plaintext. Never run directly
        # with stdout inherited by a terminal (entry point enforces redirect).
        $output = [Console]::OpenStandardOutput()
        # Chỉ chuyển mật khẩu qua pipe private cho tiến trình gọi.
        $output.Write($plain, 0, $plain.Length)
        $output.Flush()
    } catch { throw $stage }
    finally {
        # Xóa vùng nhớ chứa mật khẩu khi hoàn thành hoặc gặp lỗi.
        if ($plain) { [Array]::Clear($plain, 0, $plain.Length) }
        if ($blob) { [Array]::Clear($blob, 0, $blob.Length) }
        if ($stream) { $stream.Dispose() }
    }
}

# Chỉ chấp nhận yêu cầu pipe đúng schema và role esp32/server.
function Invoke-MqttDpapiPipe {
    try {
        if (-not [Console]::IsInputRedirected -or -not [Console]::IsOutputRedirected) { throw 'INPUT_REJECTED' }
        $inputText = [Console]::In.ReadToEnd()
        if ($inputText.Length -gt 2048) { throw 'INPUT_REJECTED' }
        $request = $inputText | ConvertFrom-Json
        $keys = @($request.PSObject.Properties.Name)
        if ($keys.Count -ne 3 -or @($keys | Where-Object { $_ -notin @('schemaVersion', 'role', 'path') }).Count -or
            $request.schemaVersion -ne 1 -or $request.role -notin @('esp32', 'server') -or
            $request.path -isnot [string]) { throw 'INPUT_REJECTED' }
        $localAppData = [Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)
        if (-not $localAppData) { throw 'PATH_REJECTED' }
        $account = if ($request.role -eq 'esp32') { 'cnc_esp32' } else { 'cnc_server' }
        $expected = Join-Path $localAppData ('IoT-CNC\mosquitto\client-secrets\' + $account + '.dpapi')
        Read-CheckedDpapi $request.path $expected $localAppData
        exit 0
    } catch {
        $code = $_.Exception.Message
        if ($code -notin @('INPUT_REJECTED', 'PATH_REJECTED', 'ACL_REJECTED', 'FILE_REJECTED', 'DPAPI_REJECTED', 'FORMAT_REJECTED')) {
            $code = 'PROVIDER_FAILED'
        }
        [Console]::Error.Write('CNC_DPAPI_ERROR:' + $code)
        exit 1
    }
}

# Dot-sourcing defines the check functions for isolated tests, without reading.
if ($MyInvocation.InvocationName -ne '.') { Invoke-MqttDpapiPipe }
