# Non-secret fixtures only. Never changes the existing account files or ACLs.
Set-StrictMode -Version Latest # Bật kiểm tra PowerShell nghiêm ngặt để phát hiện biến hoặc thuộc tính không hợp lệ.
$ErrorActionPreference = 'Stop' # Dừng xử lý ngay khi có lỗi để không tiếp tục với dữ liệu chưa được xác minh.
. (Join-Path $PSScriptRoot '..\scripts\read-mqtt-dpapi.ps1') # Hoàn thiện tham số, điều kiện hoặc cấu trúc dữ liệu của bước xử lý.
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value # Lưu hoặc cập nhật mã tài khoản Windows cho các bước xử lý tiếp theo.
$checks = 0 # Lưu hoặc cập nhật checks cho các bước xử lý tiếp theo.
function Private-Acl([bool]$Directory = $false) { # Hàm Private-Acl: thực hiện bước xử lý tương ứng.
    $acl = if ($Directory) { [Security.AccessControl.DirectorySecurity]::new() } else { [Security.AccessControl.FileSecurity]::new() } # Lưu hoặc cập nhật danh sách quyền truy cập cho các bước xử lý tiếp theo.
    $acl.SetOwner([Security.Principal.SecurityIdentifier]::new($sid)) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    $acl.SetAccessRuleProtection($true, $false) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    foreach ($identity in @($sid, 'S-1-5-18')) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        $rule = if ($Directory) { # Lưu hoặc cập nhật rule cho các bước xử lý tiếp theo.
            [Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($identity), 'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow') # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
        } else { # Xử lý nhánh thay thế khi điều kiện phía trước không đạt.
            [Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($identity), 'FullControl', 'Allow') # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        $acl.AddAccessRule($rule) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    return $acl # Trả kết quả cho hàm gọi và kết thúc nhánh hiện tại.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
function Expect-Rejection([scriptblock]$Action, [string]$Code) { # Hàm Expect-Rejection: thực hiện bước xử lý tương ứng.
    $rejected = $false # Lưu hoặc cập nhật rejected cho các bước xử lý tiếp theo.
    try { & $Action } catch { $rejected = $_.Exception.Message -eq $Code } # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
    if (-not $rejected) { throw 'Check failed (details redacted)' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $script:checks++ # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
$fixture = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) ('IoT-CNC\provider-check-' + [Guid]::NewGuid().ToString('N')) # Xác định fixture bằng các thành phần đường dẫn đã chọn.
$junction = Join-Path $fixture 'link' # Xác định junction bằng các thành phần đường dẫn đã chọn.
try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
    $valid = Private-Acl # Lưu hoặc cập nhật valid cho các bước xử lý tiếp theo.
    Assert-PrivateAcl $valid $sid; $checks++ # Gọi Assert-PrivateAcl để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $bad = Private-Acl; $bad.SetOwner([Security.Principal.SecurityIdentifier]::new('S-1-5-18')) # Lưu hoặc cập nhật bad cho các bước xử lý tiếp theo.
    Expect-Rejection { Assert-PrivateAcl $bad $sid } 'ACL_REJECTED' # Gọi Expect-Rejection để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $bad = Private-Acl; $bad.SetAccessRuleProtection($false, $false) # Dùng DPAPI của Windows để xử lý bộ đệm đăng nhập trong phạm vi tài khoản hiện tại.
    Expect-Rejection { Assert-PrivateAcl $bad $sid } 'ACL_REJECTED' # Gọi Expect-Rejection để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $bad = Private-Acl # Lưu hoặc cập nhật bad cho các bước xử lý tiếp theo.
    $bad.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'), 'Read', 'Allow')) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    Expect-Rejection { Assert-PrivateAcl $bad $sid } 'ACL_REJECTED' # Gọi Expect-Rejection để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $bad = Private-Acl # Lưu hoặc cập nhật bad cho các bước xử lý tiếp theo.
    $bad.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($sid), 'Write', 'Deny')) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    Expect-Rejection { Assert-PrivateAcl $bad $sid } 'ACL_REJECTED' # Gọi Expect-Rejection để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $parent = Private-Acl $true # Lưu hoặc cập nhật parent cho các bước xử lý tiếp theo.
    $parent.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'), 'Read', 'Allow')) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    Assert-StorageParentAcl $parent $sid; $checks++ # Gọi Assert-StorageParentAcl để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $parent.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'), 'Write', 'Allow')) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    Expect-Rejection { Assert-StorageParentAcl $parent $sid } 'ACL_REJECTED' # Gọi Expect-Rejection để thực hiện bước kiểm tra hoặc thao tác đã chọn.

    $directory = Join-Path $fixture 'IoT-CNC\mosquitto\client-secrets' # Xác định directory bằng các thành phần đường dẫn đã chọn.
    $null = New-Item -ItemType Directory -Path $directory # Lưu hoặc cập nhật null cho các bước xử lý tiếp theo.
    foreach ($d in @($fixture, (Join-Path $fixture 'IoT-CNC'), (Join-Path $fixture 'IoT-CNC\mosquitto'), $directory)) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        [IO.Directory]::SetAccessControl($d, (Private-Acl $true)) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $file = Join-Path $directory 'sample.bin' # Xác định đường dẫn tệp bằng các thành phần đường dẫn đã chọn.
    [IO.File]::WriteAllBytes($file, [byte[]]::new(256)) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    [IO.File]::SetAccessControl($file, (Private-Acl)) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    Assert-SecretPath $file $file; $checks++ # Gọi Assert-SecretPath để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    Expect-Rejection { Assert-SecretPath $file (Join-Path $directory 'other.bin') } 'PATH_REJECTED' # Gọi Expect-Rejection để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    Expect-Rejection { Assert-SecretPath (Join-Path $directory 'missing.bin') (Join-Path $directory 'missing.bin') } 'PATH_REJECTED' # Gọi Expect-Rejection để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    Expect-Rejection { Assert-SecretPath $directory $directory } 'PATH_REJECTED' # Gọi Expect-Rejection để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $null = New-Item -ItemType Junction -Path $junction -Target $directory # Lưu hoặc cập nhật null cho các bước xử lý tiếp theo.
    $linkedFile = Join-Path $junction 'sample.bin' # Xác định linkedFile bằng các thành phần đường dẫn đã chọn.
    Expect-Rejection { Assert-SecretPath $linkedFile $linkedFile } 'PATH_REJECTED' # Gọi Expect-Rejection để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    # With correct metadata, non-DPAPI bytes fail at Unprotect. With a broad
    # DACL, the same file is rejected earlier, before blob reading/decryption.
    Expect-Rejection { Read-CheckedDpapi $file $file $fixture } 'DPAPI_REJECTED' # Gọi Expect-Rejection để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $bad = Private-Acl # Lưu hoặc cập nhật bad cho các bước xử lý tiếp theo.
    $bad.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'), 'Read', 'Allow')) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    [IO.File]::SetAccessControl($file, $bad) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    Expect-Rejection { Read-CheckedDpapi $file $file $fixture } 'ACL_REJECTED' # Gọi Expect-Rejection để thực hiện bước kiểm tra hoặc thao tác đã chọn.
} catch { # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
    [Console]::Error.Write(('DPAPI metadata checks failed (details redacted); completed:' + $checks)) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    exit 1 # Kết thúc tiến trình với mã kết quả quy định.
} finally { # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
    # Remove only this unique fixture, never the private account directory.
    $approvedParent = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'IoT-CNC' # Xác định approvedParent bằng các thành phần đường dẫn đã chọn.
    if ([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($fixture)) -ne $approvedParent -or # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        [IO.Path]::GetFileName($fixture) -notmatch '^provider-check-[0-9a-f]{32}$') { throw 'Cleanup boundary rejected' } # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    if (Test-Path -LiteralPath $junction) { [IO.Directory]::Delete($junction) } # Kiểm sự tồn tại của đường dẫn trước khi đọc, tạo hoặc dọn tài nguyên.
    if (Test-Path -LiteralPath $fixture) { Remove-Item -LiteralPath $fixture -Recurse -Force } # Kiểm sự tồn tại của đường dẫn trước khi đọc, tạo hoặc dọn tài nguyên.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
[Console]::Out.WriteLine(('CHECKS_PASS:' + $checks + ';FIXTURE_REMOVED:' + (-not [IO.Directory]::Exists($fixture)))) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
