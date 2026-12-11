# Standalone metadata-only staging setup. No credential/header/build operations.
Set-StrictMode -Version Latest # Bật kiểm tra PowerShell nghiêm ngặt để phát hiện biến hoặc thuộc tính không hợp lệ.
$ErrorActionPreference = 'Stop' # Dừng xử lý ngay khi có lỗi để không tiếp tục với dữ liệu chưa được xác minh.
$ProgressPreference = 'SilentlyContinue' # Tắt thông báo tiến độ để kênh đầu ra chỉ chứa dữ liệu giao thức.

function Assert-StagingPath([string]$Path) { # Hàm Assert-StagingPath: kiểm điều kiện đường dẫn, quyền hoặc dữ liệu trước khi tiếp tục.
    try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
        $current = $Path # Lưu hoặc cập nhật đường dẫn đang kiểm cho các bước xử lý tiếp theo.
        while ($current) { # Lặp thao tác đọc hoặc kiểm tra tới khi đạt điều kiện kết thúc.
            $attributes = [IO.File]::GetAttributes($current) # Lưu hoặc cập nhật thuộc tính tệp/thư mục cho các bước xử lý tiếp theo.
            if (($attributes -band [IO.FileAttributes]::ReparsePoint) -or # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
                -not ($attributes -band [IO.FileAttributes]::Directory)) { throw 'type/link' } # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
            $current = [IO.Path]::GetDirectoryName($current) # Lưu hoặc cập nhật đường dẫn đang kiểm cho các bước xử lý tiếp theo.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } catch { throw 'PATH_REJECTED' } # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function Test-StagingItemExists([string]$Path) { # Hàm Test-StagingItemExists: kiểm điều kiện đường dẫn, quyền hoặc dữ liệu trước khi tiếp tục.
    try { $null = Get-Item -LiteralPath $Path -Force -ErrorAction Stop; return $true } # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
    catch { # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
        if ($_.CategoryInfo.Category -eq 'ObjectNotFound') { return $false } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        throw 'PATH_REJECTED' # Dừng thao tác và phát lỗi để nơi gọi xử lý.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function Assert-StagingParent($Security, [string]$UserSid) { # Hàm Assert-StagingParent: kiểm điều kiện đường dẫn, quyền hoặc dữ liệu trước khi tiếp tục.
    $trusted = @($UserSid, 'S-1-5-18', 'S-1-5-32-544') # Lưu hoặc cập nhật các tài khoản được tin cậy cho các bước xử lý tiếp theo.
    if ($Security.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin $trusted) { throw 'ACL_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $rules = @($Security.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) # Đọc các quy tắc quyền để kiểm chủ sở hữu và quyền truy cập.
    if ($rules.Count -eq 0) { throw 'ACL_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $mutation = [Security.AccessControl.FileSystemRights]'Write, Delete, DeleteSubdirectoriesAndFiles, ChangePermissions, TakeOwnership' # Lưu hoặc cập nhật nhóm quyền có thể thay đổi dữ liệu cho các bước xử lý tiếp theo.
    foreach ($rule in $rules) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -notin $trusted -and # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            ($rule.FileSystemRights -band $mutation)) { throw 'ACL_REJECTED' } # Hoàn thiện tham số, điều kiện hoặc cấu trúc dữ liệu của bước xử lý.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function New-StagingAcl([string]$UserSid) { # Hàm New-StagingAcl: tạo tài nguyên riêng theo cấu hình đã kiểm tra.
    $acl = [Security.AccessControl.DirectorySecurity]::new() # Lưu hoặc cập nhật danh sách quyền truy cập cho các bước xử lý tiếp theo.
    $acl.SetOwner([Security.Principal.SecurityIdentifier]::new($UserSid)) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    $acl.SetAccessRuleProtection($true, $false) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    foreach ($sid in @($UserSid, 'S-1-5-18')) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new( # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
            [Security.Principal.SecurityIdentifier]::new($sid), 'FullControl', # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
            'ContainerInherit, ObjectInherit', 'None', 'Allow')) # Hoàn thiện tham số, điều kiện hoặc cấu trúc dữ liệu của bước xử lý.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    return $acl # Trả kết quả cho hàm gọi và kết thúc nhánh hiện tại.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function Assert-StagingAcl($Security, [string]$UserSid) { # Hàm Assert-StagingAcl: kiểm điều kiện đường dẫn, quyền hoặc dữ liệu trước khi tiếp tục.
    if ($Security.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $UserSid -or # Kiểm điều kiện chủ sở hữu hoặc quyền truy cập trước khi dùng tài nguyên.
        -not $Security.AreAccessRulesProtected) { throw 'ACL_REJECTED' } # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
    $rules = @($Security.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) # Đọc các quy tắc quyền để kiểm chủ sở hữu và quyền truy cập.
    if ($rules.Count -ne 2) { throw 'ACL_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $seen = @{} # Lưu hoặc cập nhật các tài khoản đã kiểm cho các bước xử lý tiếp theo.
    foreach ($rule in $rules) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        $sid = $rule.IdentityReference.Value # Lưu hoặc cập nhật mã tài khoản Windows cho các bước xử lý tiếp theo.
        if ($sid -notin @($UserSid, 'S-1-5-18') -or $seen.ContainsKey($sid) -or $rule.IsInherited -or # Kiểm điều kiện chủ sở hữu hoặc quyền truy cập trước khi dùng tài nguyên.
            $rule.AccessControlType -ne 'Allow' -or $rule.FileSystemRights -ne [Security.AccessControl.FileSystemRights]::FullControl -or # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
            $rule.InheritanceFlags -ne [Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit' -or # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
            $rule.PropagationFlags -ne [Security.AccessControl.PropagationFlags]::None) { throw 'ACL_REJECTED' } # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
        $seen[$sid] = $true # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function Get-StagingAudit([string]$Path, [string]$UserSid) { # Hàm Get-StagingAudit: đọc metadata và kết quả xác minh.
    Assert-StagingPath $Path # Gọi Assert-StagingPath để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $acl = [IO.Directory]::GetAccessControl($Path) # Đọc danh sách quyền truy cập để kiểm chủ sở hữu và quyền truy cập.
    Assert-StagingAcl $acl $UserSid # Gọi Assert-StagingAcl để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    return [pscustomobject]@{path=$Path;verified=$true;owner=$acl.GetOwner([Security.Principal.SecurityIdentifier]).Value; # Trả kết quả cho hàm gọi và kết thúc nhánh hiện tại.
        protected=$acl.AreAccessRulesProtected;sddl=$acl.GetSecurityDescriptorSddlForm([Security.AccessControl.AccessControlSections]::All); # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
        rules=@($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])|ForEach-Object { # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
            [pscustomobject]@{sid=$_.IdentityReference.Value;rights=$_.FileSystemRights.ToString();type=$_.AccessControlType.ToString(); # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
                inherited=$_.IsInherited;inheritance=$_.InheritanceFlags.ToString();propagation=$_.PropagationFlags.ToString()}})} # Đặt trường metadata hoặc thuộc tính cấu hình tương ứng.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function New-StagingDirectory([string]$Path, [string]$UserSid, [switch]$Exclusive) { # Hàm New-StagingDirectory: tạo tài nguyên riêng theo cấu hình đã kiểm tra.
    if (Test-StagingItemExists $Path) { # Kiểm sự tồn tại của đường dẫn trước khi đọc, tạo hoặc dọn tài nguyên.
        if ($Exclusive) { throw 'STAGING_EXISTS' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $null = Get-StagingAudit $Path $UserSid # Lưu hoặc cập nhật null cho các bước xử lý tiếp theo.
        return $false # Verify only: never repair/tighten an existing directory. | Trả kết quả cho hàm gọi và kết thúc nhánh hiện tại.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    Assert-StagingPath ([IO.Path]::GetDirectoryName($Path)) # Gọi Assert-StagingPath để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    # Win32 creates one directory with its security descriptor and atomically
    # fails if another caller won the name; .NET CreateDirectory reuses it.
    if (-not ('CncPrivateDirectoryNative' -as [type])) { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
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
'@ # Hoàn thiện tham số, điều kiện hoặc cấu trúc dữ liệu của bước xử lý.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $security = (New-StagingAcl $UserSid).GetSecurityDescriptorBinaryForm() # Lưu hoặc cập nhật security cho các bước xử lý tiếp theo.
    $result = [CncPrivateDirectoryNative]::Create($Path, $security) # Lưu hoặc cập nhật kết quả cho các bước xử lý tiếp theo.
    if ($result -in @(80,183)) { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        if ($Exclusive) { throw 'STAGING_EXISTS' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $null = Get-StagingAudit $Path $UserSid # Lưu hoặc cập nhật null cho các bước xử lý tiếp theo.
        return $false # Trả kết quả cho hàm gọi và kết thúc nhánh hiện tại.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    if ($result -ne 0) { throw 'STAGING_FAILED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $null = Get-StagingAudit $Path $UserSid # Lưu hoặc cập nhật null cho các bước xử lý tiếp theo.
    return $true # Trả kết quả cho hàm gọi và kết thúc nhánh hiện tại.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.

function Invoke-LocalStaging { # Hàm Invoke-LocalStaging: thực hiện bước xử lý tương ứng.
    try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
        if (-not [Console]::IsInputRedirected -or -not [Console]::IsOutputRedirected) { throw 'INPUT_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $text = [Console]::In.ReadToEnd() # Lưu hoặc cập nhật text cho các bước xử lý tiếp theo.
        if ($text.Length -gt 2048) { throw 'INPUT_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $request = $text | ConvertFrom-Json # Đọc JSON thành yêu cầu từ tiến trình gọi để kiểm tra các trường metadata.
        $keys = @($request.PSObject.Properties.Name) # Lưu hoặc cập nhật keys cho các bước xử lý tiếp theo.
        if ($keys.Count -ne 4 -or @($keys|Where-Object {$_ -notin @('schemaVersion','operation','buildId','expectedRoot')}).Count -or # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            $request.schemaVersion -ne 1 -or $request.operation -notin @('create','inspect') -or # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
            $request.expectedRoot -isnot [string]) { throw 'INPUT_REJECTED' } # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        if ($null -ne $request.buildId -and ($request.buildId -isnot [string] -or $request.buildId -cnotmatch '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$')) { throw 'INPUT_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        if ($request.operation -eq 'create' -and $null -eq $request.buildId) { throw 'INPUT_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $appData = [Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData) # Lưu hoặc cập nhật appData cho các bước xử lý tiếp theo.
        $base = Join-Path $appData 'IoT-CNC' # Xác định base bằng các thành phần đường dẫn đã chọn.
        $profiles = Join-Path $base 'profiles' # Xác định profiles bằng các thành phần đường dẫn đã chọn.
        $root = Join-Path $profiles 'local' # Xác định thư mục gốc bằng các thành phần đường dẫn đã chọn.
        $builds = Join-Path $root 'builds' # Xác định builds bằng các thành phần đường dẫn đã chọn.
        if (-not [string]::Equals($request.expectedRoot, $root, [StringComparison]::OrdinalIgnoreCase)) { throw 'PATH_REJECTED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value # Lưu hoặc cập nhật mã tài khoản Windows cho các bước xử lý tiếp theo.
        foreach ($parent in @($appData, $base)) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
            Assert-StagingPath $parent # Gọi Assert-StagingPath để thực hiện bước kiểm tra hoặc thao tác đã chọn.
            Assert-StagingParent ([IO.Directory]::GetAccessControl($parent)) $sid # Gọi Assert-StagingParent để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        $paths = @($root, $builds) # Lưu hoặc cập nhật paths cho các bước xử lý tiếp theo.
        if ($null -ne $request.buildId) { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            $build = Join-Path $builds $request.buildId # Xác định build bằng các thành phần đường dẫn đã chọn.
            $paths += @($build, (Join-Path $build 'firmware')) # Xác định paths bằng các thành phần đường dẫn đã chọn.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        $created = @() # Lưu hoặc cập nhật các tài nguyên vừa tạo cho các bước xử lý tiếp theo.
        if ($request.operation -eq 'create') { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            # Refuse an existing ID before creating/changing anything.
            if (Test-StagingItemExists $build) { throw 'STAGING_EXISTS' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
            if (Test-StagingItemExists $profiles) { # Kiểm sự tồn tại của đường dẫn trước khi đọc, tạo hoặc dọn tài nguyên.
                Assert-StagingPath $profiles # Gọi Assert-StagingPath để thực hiện bước kiểm tra hoặc thao tác đã chọn.
                Assert-StagingParent ([IO.Directory]::GetAccessControl($profiles)) $sid # Gọi Assert-StagingParent để thực hiện bước kiểm tra hoặc thao tác đã chọn.
            } elseif (New-StagingDirectory $profiles $sid) { $created += $profiles } # Hoàn thiện tham số, điều kiện hoặc cấu trúc dữ liệu của bước xử lý.
            foreach ($directory in $paths) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
                $exclusive = $directory -eq $build -or $directory -eq (Join-Path $build 'firmware') # Xác định exclusive bằng các thành phần đường dẫn đã chọn.
                if (New-StagingDirectory $directory $sid -Exclusive:$exclusive) { $created += $directory } # Kiểm điều kiện chủ sở hữu hoặc quyền truy cập trước khi dùng tài nguyên.
            } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        $audits = @($paths|ForEach-Object {Get-StagingAudit $_ $sid}) # Lưu hoặc cập nhật audits cho các bước xử lý tiếp theo.
        [Console]::Out.WriteLine((@{schemaVersion=1;operation=$request.operation;verified=$true;created=$created;directories=$audits}|ConvertTo-Json -Depth 6 -Compress)) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
        exit 0 # Kết thúc tiến trình với mã kết quả quy định.
    } catch { # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
        $code = $_.Exception.Message # Lưu hoặc cập nhật code cho các bước xử lý tiếp theo.
        if ($code -notin @('INPUT_REJECTED','PATH_REJECTED','ACL_REJECTED','STAGING_EXISTS')) { $code = 'STAGING_FAILED' } # Kiểm điều kiện chủ sở hữu hoặc quyền truy cập trước khi dùng tài nguyên.
        [Console]::Error.Write('CNC_STAGING_ERROR:' + $code) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
        exit 1 # Kết thúc tiến trình với mã kết quả quy định.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
if ($MyInvocation.InvocationName -ne '.') { Invoke-LocalStaging } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
