# Internal pipe-only helper for mqtt-credentials.cjs. No credential CLI or logging.
Set-StrictMode -Version Latest # Bật kiểm tra PowerShell nghiêm ngặt để phát hiện biến hoặc thuộc tính không hợp lệ.
$ErrorActionPreference = 'Stop' # Dừng xử lý ngay khi có lỗi để không tiếp tục với dữ liệu chưa được xác minh.
$ProgressPreference = 'SilentlyContinue' # Tắt thông báo tiến độ để kênh đầu ra chỉ chứa dữ liệu giao thức.

# Kiểm đúng đường dẫn và từ chối liên kết chuyển hướng.
function Assert-SecretPath([string]$Path, [string]$ExpectedPath) { # Hàm Assert-SecretPath: kiểm điều kiện đường dẫn, quyền hoặc dữ liệu trước khi tiếp tục.
    try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
        if (-not [string]::Equals($Path, $ExpectedPath, [StringComparison]::OrdinalIgnoreCase)) { throw 'path' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        if (-not [string]::Equals([IO.Path]::GetFullPath($Path), $ExpectedPath, [StringComparison]::OrdinalIgnoreCase)) { throw 'path' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $current = $Path # Lưu hoặc cập nhật đường dẫn đang kiểm cho các bước xử lý tiếp theo.
        $first = $true # Lưu hoặc cập nhật first cho các bước xử lý tiếp theo.
        while ($current) { # Lặp thao tác đọc hoặc kiểm tra tới khi đạt điều kiện kết thúc.
            $attributes = [IO.File]::GetAttributes($current) # Lưu hoặc cập nhật thuộc tính tệp/thư mục cho các bước xử lý tiếp theo.
            if ($attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'reparse' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
            $directory = ($attributes -band [IO.FileAttributes]::Directory) -ne 0 # Lưu hoặc cập nhật directory cho các bước xử lý tiếp theo.
            if (($first -and $directory) -or (-not $first -and -not $directory)) { throw 'type' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
            $first = $false # Lưu hoặc cập nhật first cho các bước xử lý tiếp theo.
            $current = [IO.Path]::GetDirectoryName($current) # Lưu hoặc cập nhật đường dẫn đang kiểm cho các bước xử lý tiếp theo.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } catch { throw 'PATH_REJECTED' } # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

# Kho credential chỉ cho tài khoản Windows hiện tại và SYSTEM đọc.
function Assert-PrivateAcl($Security, [string]$UserSid) { # Hàm Assert-PrivateAcl: kiểm điều kiện đường dẫn, quyền hoặc dữ liệu trước khi tiếp tục.
    try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
        if ($Security.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $UserSid -or # Kiểm điều kiện chủ sở hữu hoặc quyền truy cập trước khi dùng tài nguyên.
            -not $Security.AreAccessRulesProtected) { throw 'owner/protection' } # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
        $rules = @($Security.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) # Đọc các quy tắc quyền để kiểm chủ sở hữu và quyền truy cập.
        if ($rules.Count -ne 2) { throw 'rules' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $seen = @{} # Lưu hoặc cập nhật các tài khoản đã kiểm cho các bước xử lý tiếp theo.
        foreach ($rule in $rules) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
            $sid = $rule.IdentityReference.Value # Lưu hoặc cập nhật mã tài khoản Windows cho các bước xử lý tiếp theo.
            if ($sid -notin @($UserSid, 'S-1-5-18') -or $seen.ContainsKey($sid) -or
                $rule.IsInherited -or $rule.AccessControlType -ne 'Allow' -or # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
                ($rule.PropagationFlags -band [Security.AccessControl.PropagationFlags]::InheritOnly) -or # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
                ($rule.FileSystemRights -band [Security.AccessControl.FileSystemRights]::Read) -ne [Security.AccessControl.FileSystemRights]::Read) { throw 'rule' } # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
            $seen[$sid] = $true
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } catch { throw 'ACL_REJECTED' } # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
}

# Kiểm thư mục cha không cho người ngoài sửa kho credential.
function Assert-StorageParentAcl($Security, [string]$UserSid) { # Hàm Assert-StorageParentAcl: kiểm điều kiện đường dẫn, quyền hoặc dữ liệu trước khi tiếp tục.
    # Ordinary Windows profile ancestors may grant read access to other SIDs.
    # Reject mutation grants outside current user/SYSTEM/Administrators.
    try {
        $trusted = @($UserSid, 'S-1-5-18', 'S-1-5-32-544') # Lưu hoặc cập nhật các tài khoản được tin cậy cho các bước xử lý tiếp theo.
        if ($Security.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin $trusted) { throw 'owner' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $rules = @($Security.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) # Đọc các quy tắc quyền để kiểm chủ sở hữu và quyền truy cập.
        if ($rules.Count -eq 0) { throw 'empty' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $mutation = [Security.AccessControl.FileSystemRights]'Write, Delete, DeleteSubdirectoriesAndFiles, ChangePermissions, TakeOwnership'
        foreach ($rule in $rules) {
            if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -notin $trusted -and # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
                ($rule.FileSystemRights -band $mutation)) { throw 'mutation' } # Hoàn thiện tham số, điều kiện hoặc cấu trúc dữ liệu của bước xử lý.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } catch { throw 'ACL_REJECTED' } # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
}

# Chỉ đọc credential sau khi đường dẫn và quyền truy cập đều đạt.
function Read-CheckedDpapi([string]$Path, [string]$ExpectedPath, [string]$LocalAppData) { # Hàm Read-CheckedDpapi: thực hiện bước xử lý tương ứng.
    $stream = $null; $blob = $null; $plain = $null # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
    $stage = 'PATH_REJECTED' # Lưu hoặc cập nhật stage cho các bước xử lý tiếp theo.
    try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
        Assert-SecretPath $Path $ExpectedPath
        $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value # Lưu hoặc cập nhật mã tài khoản Windows cho các bước xử lý tiếp theo.
        $parent = [IO.Path]::GetDirectoryName($Path) # Lưu hoặc cập nhật parent cho các bước xử lý tiếp theo.
        $stage = 'ACL_REJECTED' # Lưu hoặc cập nhật stage cho các bước xử lý tiếp theo.
        foreach ($directory in @($LocalAppData, (Join-Path $LocalAppData 'IoT-CNC'), (Join-Path $LocalAppData 'IoT-CNC\mosquitto'))) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
            Assert-StorageParentAcl ([IO.Directory]::GetAccessControl($directory)) $sid # Gọi Assert-StorageParentAcl để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        Assert-PrivateAcl ([IO.Directory]::GetAccessControl($parent)) $sid # Gọi Assert-PrivateAcl để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        Assert-PrivateAcl ([IO.File]::GetAccessControl($Path)) $sid # Gọi Assert-PrivateAcl để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        $stage = 'FILE_REJECTED' # Lưu hoặc cập nhật stage cho các bước xử lý tiếp theo.
        # Read-only handle, no write/delete sharing. Inspect its DACL again
        # before reading bytes; repeat the path/directory checks after opening.
        $stream = [IO.FileStream]::new($Path, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read) # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
        $stage = 'PATH_REJECTED' # Lưu hoặc cập nhật stage cho các bước xử lý tiếp theo.
        Assert-SecretPath $Path $ExpectedPath # Gọi Assert-SecretPath để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        $stage = 'ACL_REJECTED' # Lưu hoặc cập nhật stage cho các bước xử lý tiếp theo.
        Assert-PrivateAcl ($stream.GetAccessControl()) $sid
        Assert-PrivateAcl ([IO.Directory]::GetAccessControl($parent)) $sid # Gọi Assert-PrivateAcl để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        $stage = 'FILE_REJECTED' # Lưu hoặc cập nhật stage cho các bước xử lý tiếp theo.
        if ($stream.Length -lt 128 -or $stream.Length -gt 4096) { throw 'size' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $blob = [byte[]]::new([int]$stream.Length) # Lưu hoặc cập nhật blob cho các bước xử lý tiếp theo.
        $offset = 0 # Lưu hoặc cập nhật vị trí đọc cho các bước xử lý tiếp theo.
        while ($offset -lt $blob.Length) { # Lặp thao tác đọc hoặc kiểm tra tới khi đạt điều kiện kết thúc.
            $count = $stream.Read($blob, $offset, $blob.Length - $offset) # Lưu hoặc cập nhật count cho các bước xử lý tiếp theo.
            if ($count -eq 0) { throw 'truncated' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
            $offset += $count # Lưu hoặc cập nhật vị trí đọc cho các bước xử lý tiếp theo.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        $stage = 'DPAPI_REJECTED' # Lưu hoặc cập nhật stage cho các bước xử lý tiếp theo.
        Add-Type -AssemblyName System.Security # Nạp kiểu .NET hoặc thư viện Windows cần cho bước xử lý.
        # Giải mã bằng DPAPI gắn với người dùng Windows hiện tại.
        $plain = [Security.Cryptography.ProtectedData]::Unprotect($blob, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
        $stage = 'FORMAT_REJECTED' # Lưu hoặc cập nhật stage cho các bước xử lý tiếp theo.
        # Existing accounts use base64(32 random bytes), UTF-8 ASCII, no newline.
        # Validate bytewise without making a plaintext System.String.
        if ($plain.Length -ne 44 -or $plain[43] -ne 61) { throw 'format' }
        for ($i = 0; $i -lt 43; $i++) { # Lặp thao tác đọc hoặc kiểm tra tới khi đạt điều kiện kết thúc.
            $b = $plain[$i] # Lưu hoặc cập nhật b cho các bước xử lý tiếp theo.
            if (-not (($b -ge 65 -and $b -le 90) -or ($b -ge 97 -and $b -le 122) -or # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
                ($b -ge 48 -and $b -le 57) -or $b -eq 43 -or $b -eq 47)) { throw 'format' } # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
        }
        # Only the private stdout pipe receives plaintext. Never run directly
        # with stdout inherited by a terminal (entry point enforces redirect).
        $output = [Console]::OpenStandardOutput()
        # Chỉ chuyển mật khẩu qua pipe private cho tiến trình gọi.
        $output.Write($plain, 0, $plain.Length)
        $output.Flush()
    } catch { throw $stage }
    finally { # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
        # Xóa vùng nhớ chứa mật khẩu khi hoàn thành hoặc gặp lỗi.
        if ($plain) { [Array]::Clear($plain, 0, $plain.Length) }
        if ($blob) { [Array]::Clear($blob, 0, $blob.Length) }
        if ($stream) { $stream.Dispose() } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

# Chỉ chấp nhận yêu cầu pipe đúng schema và role esp32/server.
function Invoke-MqttDpapiPipe { # Hàm Invoke-MqttDpapiPipe: thực hiện bước xử lý tương ứng.
    try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
        if (-not [Console]::IsInputRedirected -or -not [Console]::IsOutputRedirected) { throw 'INPUT_REJECTED' }
        $inputText = [Console]::In.ReadToEnd() # Lưu hoặc cập nhật inputText cho các bước xử lý tiếp theo.
        if ($inputText.Length -gt 2048) { throw 'INPUT_REJECTED' }
        $request = $inputText | ConvertFrom-Json # Đọc JSON thành yêu cầu từ tiến trình gọi để kiểm tra các trường metadata.
        $keys = @($request.PSObject.Properties.Name) # Lưu hoặc cập nhật keys cho các bước xử lý tiếp theo.
        if ($keys.Count -ne 3 -or @($keys | Where-Object { $_ -notin @('schemaVersion', 'role', 'path') }).Count -or # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            $request.schemaVersion -ne 1 -or $request.role -notin @('esp32', 'server') -or
            $request.path -isnot [string]) { throw 'INPUT_REJECTED' } # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        $localAppData = [Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData) # Lưu hoặc cập nhật localAppData cho các bước xử lý tiếp theo.
        if (-not $localAppData) { throw 'PATH_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $account = if ($request.role -eq 'esp32') { 'cnc_esp32' } else { 'cnc_server' } # Lưu hoặc cập nhật tài khoản cho các bước xử lý tiếp theo.
        $expected = Join-Path $localAppData ('IoT-CNC\mosquitto\client-secrets\' + $account + '.dpapi')
        Read-CheckedDpapi $request.path $expected $localAppData # Gọi Read-CheckedDpapi để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        exit 0
    } catch {
        $code = $_.Exception.Message # Lưu hoặc cập nhật code cho các bước xử lý tiếp theo.
        if ($code -notin @('INPUT_REJECTED', 'PATH_REJECTED', 'ACL_REJECTED', 'FILE_REJECTED', 'DPAPI_REJECTED', 'FORMAT_REJECTED')) { # Kiểm điều kiện chủ sở hữu hoặc quyền truy cập trước khi dùng tài nguyên.
            $code = 'PROVIDER_FAILED'
        }
        [Console]::Error.Write('CNC_DPAPI_ERROR:' + $code) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
        exit 1
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

# Dot-sourcing defines the check functions for isolated tests, without reading.
if ($MyInvocation.InvocationName -ne '.') { Invoke-MqttDpapiPipe }
