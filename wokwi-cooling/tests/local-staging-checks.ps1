# Uses only a unique non-secret fixture; never changes a real staging ACL.
Set-StrictMode -Version Latest # Bật kiểm tra PowerShell nghiêm ngặt để phát hiện biến hoặc thuộc tính không hợp lệ.
$ErrorActionPreference = 'Stop' # Dừng xử lý ngay khi có lỗi để không tiếp tục với dữ liệu chưa được xác minh.
. (Join-Path $PSScriptRoot '..\scripts\local-staging.ps1') # Hoàn thiện tham số, điều kiện hoặc cấu trúc dữ liệu của bước xử lý.
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value # Lưu hoặc cập nhật mã tài khoản Windows cho các bước xử lý tiếp theo.
$passed = [Collections.Generic.List[string]]::new() # Lưu hoặc cập nhật passed cho các bước xử lý tiếp theo.
function Rejected([scriptblock]$Action, [string]$Code, [string]$Name) { # Hàm Rejected: thực hiện bước xử lý tương ứng.
    $matched = $false # Lưu hoặc cập nhật matched cho các bước xử lý tiếp theo.
    try { & $Action } catch { $matched = $_.Exception.Message -eq $Code } # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
    if (-not $matched) { throw 'CHECK_FAILED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $passed.Add($Name) # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
$base = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'IoT-CNC' # Xác định base bằng các thành phần đường dẫn đã chọn.
$fixture = Join-Path $base ('staging-check-' + [Guid]::NewGuid().ToString('N')) # Xác định fixture bằng các thành phần đường dẫn đã chọn.
$link = Join-Path $fixture 'link' # Xác định link bằng các thành phần đường dẫn đã chọn.
try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
    $acl = New-StagingAcl $sid # Lưu hoặc cập nhật danh sách quyền truy cập cho các bước xử lý tiếp theo.
    Assert-StagingAcl $acl $sid; $passed.Add('exact user+SYSTEM protected FullControl') # Gọi Assert-StagingAcl để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $bad = New-StagingAcl $sid; $bad.SetOwner([Security.Principal.SecurityIdentifier]::new('S-1-5-18')) # Lưu hoặc cập nhật bad cho các bước xử lý tiếp theo.
    Rejected { Assert-StagingAcl $bad $sid } 'ACL_REJECTED' 'wrong owner rejected' # Gọi Rejected để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $bad = New-StagingAcl $sid; $bad.SetAccessRuleProtection($false,$false) # Dùng DPAPI của Windows để xử lý bộ đệm đăng nhập trong phạm vi tài khoản hiện tại.
    Rejected { Assert-StagingAcl $bad $sid } 'ACL_REJECTED' 'unprotected DACL rejected' # Gọi Rejected để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $bad = New-StagingAcl $sid # Lưu hoặc cập nhật bad cho các bước xử lý tiếp theo.
    $bad.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'),'Read','Allow')) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    Rejected { Assert-StagingAcl $bad $sid } 'ACL_REJECTED' 'extra SID rejected' # Gọi Rejected để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $bad = New-StagingAcl $sid # Lưu hoặc cập nhật bad cho các bước xử lý tiếp theo.
    $bad.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($sid),'Read','ContainerInherit, ObjectInherit','None','Allow')) # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
    Rejected { Assert-StagingAcl $bad $sid } 'ACL_REJECTED' 'insufficient rights rejected' # Gọi Rejected để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $bad = New-StagingAcl $sid # Lưu hoặc cập nhật bad cho các bước xử lý tiếp theo.
    $bad.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-5-18'),'FullControl','Allow')) # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
    Rejected { Assert-StagingAcl $bad $sid } 'ACL_REJECTED' 'missing inheritance flags rejected' # Gọi Rejected để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $bad = New-StagingAcl $sid # Lưu hoặc cập nhật bad cho các bước xử lý tiếp theo.
    $bad.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($sid),'Read','Deny')) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    Rejected { Assert-StagingAcl $bad $sid } 'ACL_REJECTED' 'deny rule rejected' # Gọi Rejected để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $parent = New-StagingAcl $sid # Lưu hoặc cập nhật parent cho các bước xử lý tiếp theo.
    $parent.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'),'Read','Allow')) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    Assert-StagingParent $parent $sid; $passed.Add('ordinary parent read grant accepted') # Gọi Assert-StagingParent để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    $parent.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'),'Write','Allow')) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    Rejected { Assert-StagingParent $parent $sid } 'ACL_REJECTED' 'untrusted parent mutation rejected' # Gọi Rejected để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    if (-not (New-StagingDirectory $fixture $sid)) { throw 'CHECK_FAILED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $before = (Get-StagingAudit $fixture $sid).sddl # Lưu hoặc cập nhật before cho các bước xử lý tiếp theo.
    if (New-StagingDirectory $fixture $sid) { throw 'CHECK_FAILED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    if ((Get-StagingAudit $fixture $sid).sddl -ne $before) { throw 'CHECK_FAILED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $passed.Add('private creation and existing valid DACL unchanged') # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.

    $probe = Join-Path $fixture 'nonsecret-probe.txt' # Xác định probe bằng các thành phần đường dẫn đã chọn.
    [IO.File]::WriteAllText($probe, 'non-secret ACL probe') # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    $fileAcl = [IO.File]::GetAccessControl($probe) # Đọc fileAcl để kiểm chủ sở hữu và quyền truy cập.
    $rules = @($fileAcl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) # Đọc các quy tắc quyền để kiểm chủ sở hữu và quyền truy cập.
    if ($fileAcl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $sid -or $rules.Count -ne 2 -or # Kiểm điều kiện chủ sở hữu hoặc quyền truy cập trước khi dùng tài nguyên.
        @($rules|Where-Object {$_.IdentityReference.Value -notin @($sid,'S-1-5-18') -or -not $_.IsInherited -or $_.AccessControlType -ne 'Allow' -or $_.FileSystemRights -ne 'FullControl'}).Count) { throw 'CHECK_FAILED' } # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
    $passed.Add('child file inherits only user+SYSTEM FullControl') # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
    $loose = Join-Path $fixture 'loose' # Xác định loose bằng các thành phần đường dẫn đã chọn.
    $null = New-StagingDirectory $loose $sid # Lưu hoặc cập nhật null cho các bước xử lý tiếp theo.
    $bad = New-StagingAcl $sid # Lưu hoặc cập nhật bad cho các bước xử lý tiếp theo.
    $bad.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'),'Read','Allow')) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
    [IO.Directory]::SetAccessControl($loose,$bad) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    $badBefore = [IO.Directory]::GetAccessControl($loose).GetSecurityDescriptorSddlForm('All') # Đọc badBefore để kiểm chủ sở hữu và quyền truy cập.
    Rejected { New-StagingDirectory $loose $sid } 'ACL_REJECTED' 'existing broad DACL rejected without repair' # Gọi Rejected để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    if ([IO.Directory]::GetAccessControl($loose).GetSecurityDescriptorSddlForm('All') -ne $badBefore) { throw 'CHECK_FAILED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    $passed.Add('rejected DACL remains unchanged') # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
    $target = Join-Path $fixture 'target'; $null = New-StagingDirectory $target $sid # Xác định target bằng các thành phần đường dẫn đã chọn.
    $null = New-Item -ItemType Junction -Path $link -Target $target # Lưu hoặc cập nhật null cho các bước xử lý tiếp theo.
    Rejected { Get-StagingAudit $link $sid } 'PATH_REJECTED' 'junction rejected' # Gọi Rejected để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    if (@([IO.Directory]::GetFileSystemEntries($target)).Count -ne 0) { throw 'CHECK_FAILED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
} catch { # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
    [Console]::Error.Write(('Staging checks failed; completed:' + $passed.Count)) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    exit 1 # Kết thúc tiến trình với mã kết quả quy định.
} finally { # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
    if ([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($fixture)) -ne $base -or # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        [IO.Path]::GetFileName($fixture) -notmatch '^staging-check-[0-9a-f]{32}$') { throw 'Cleanup boundary rejected' } # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    if (Test-Path -LiteralPath $link) { [IO.Directory]::Delete($link) } # Kiểm sự tồn tại của đường dẫn trước khi đọc, tạo hoặc dọn tài nguyên.
    if (Test-Path -LiteralPath $fixture) { Remove-Item -LiteralPath $fixture -Recurse -Force } # Kiểm sự tồn tại của đường dẫn trước khi đọc, tạo hoặc dọn tài nguyên.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
[Console]::Out.WriteLine((@{checks=$passed.ToArray();fixture_removed=(-not [IO.Directory]::Exists($fixture));child_file_sddl=$fileAcl.GetSecurityDescriptorSddlForm('All')}|ConvertTo-Json -Depth 4 -Compress)) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
