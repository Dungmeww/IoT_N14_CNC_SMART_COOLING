param([string]$BuildId,[ValidateSet('hold','helper-fault','acl-fault')][string]$Mode='hold') # Khai báo và kiểm kiểu các tham số mà tệp lệnh nhận vào.
Set-StrictMode -Version Latest # Bật kiểm tra PowerShell nghiêm ngặt để phát hiện biến hoặc thuộc tính không hợp lệ.
$ErrorActionPreference='Stop' # Dừng xử lý ngay khi có lỗi để không tiếp tục với dữ liệu chưa được xác minh.
. (Join-Path $PSScriptRoot '..\scripts\compile-local-staging.ps1') # Hoàn thiện tham số, điều kiện hoặc cấu trúc dữ liệu của bước xử lý.
$root=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'IoT-CNC\profiles\local' # Xác định thư mục gốc bằng các thành phần đường dẫn đã chọn.
$context=Get-CompileContext $BuildId $root # Lưu hoặc cập nhật context cho các bước xử lý tiếp theo.
# Public synthetic value, unrelated to either real MQTT account.
$prefix=[Text.Encoding]::ASCII.GetBytes("#pragma once`n#define CNC_MQTT_USERNAME `"cnc_esp32`"`n#define CNC_MQTT_PASSWORD `"") # Lưu hoặc cập nhật prefix cho các bước xử lý tiếp theo.
$body=[Text.Encoding]::ASCII.GetBytes(('A'*43)+'=') # Lưu hoặc cập nhật body cho các bước xử lý tiếp theo.
$bytes=[byte[]]::new($prefix.Length+$body.Length+2) # Lưu hoặc cập nhật bộ đệm byte cho các bước xử lý tiếp theo.
[Array]::Copy($prefix,0,$bytes,0,$prefix.Length);[Array]::Copy($body,0,$bytes,$prefix.Length,$body.Length) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
$bytes[$bytes.Length-2]=34;$bytes[$bytes.Length-1]=10 # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
$faultVerified=$false; $noRepair=$true # Lưu hoặc cập nhật faultVerified cho các bước xử lý tiếp theo.
try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
    Use-TemporaryMqttHeader $BuildId $root $bytes { # Gọi Use-TemporaryMqttHeader để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        param($audit) # Khai báo và kiểm kiểu các tham số mà tệp lệnh nhận vào.
        if ($Mode -eq 'hold') { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            [Console]::Out.WriteLine((@{status='READY';audit=$audit}|ConvertTo-Json -Depth 5 -Compress));[Console]::Out.Flush() # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
            $null=[Console]::In.Read() # Lưu hoặc cập nhật null cho các bước xử lý tiếp theo.
        } elseif ($Mode -eq 'helper-fault') { # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
            $expected=$false # Lưu hoặc cập nhật expected cho các bước xử lý tiếp theo.
            try {Use-StagedHeaderCopy $context {throw 'TEST_AFTER_COPY'}} catch {$expected=$_.Exception.Message -eq 'TEST_AFTER_COPY'} # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
            if (-not $expected -or -not $script:copyCreated -or -not $script:copyRemoved -or [IO.File]::Exists($context.stagedHeader)) {throw 'FAULT_CHECK_FAILED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
            $script:faultVerified=$true # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        } else { # Xử lý nhánh thay thế khi điều kiện phía trước không đạt.
            $cache=Join-Path $context.build 'cache' # Xác định cache bằng các thành phần đường dẫn đã chọn.
            $bad=New-StagingAcl $context.sid # Lưu hoặc cập nhật bad cho các bước xử lý tiếp theo.
            $bad.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'),'Read','Allow')) # Đặt chủ sở hữu hoặc quy tắc quyền theo chính sách thư mục riêng.
            [IO.Directory]::SetAccessControl($cache,$bad) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
            $before=[IO.Directory]::GetAccessControl($cache).GetSecurityDescriptorSddlForm('All') # Đọc before để kiểm chủ sở hữu và quyền truy cập.
            $expected=$false # Lưu hoặc cập nhật expected cho các bước xử lý tiếp theo.
            try {Use-StagedHeaderCopy $context {throw 'MUST_NOT_CONSUME'}} catch {$expected=$_.Exception.Message -eq 'ACL_REJECTED'} # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
            $script:noRepair=[IO.Directory]::GetAccessControl($cache).GetSecurityDescriptorSddlForm('All') -eq $before # Tiếp tục kiểm điều kiện kiểu dữ liệu, phạm vi hoặc quyền truy cập.
            if (-not $expected -or [IO.File]::Exists($context.stagedHeader) -or -not $script:noRepair) {throw 'FAULT_CHECK_FAILED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
            $script:faultVerified=$true # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} catch {[Console]::Error.Write('Synthetic fixture failed (redacted)');exit 1} # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
finally {[Array]::Clear($body,0,$body.Length)} # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
$gone=-not [IO.File]::Exists($context.sourceHeader) -and -not [IO.File]::Exists($context.stagedHeader) # Lưu hoặc cập nhật gone cho các bước xử lý tiếp theo.
if (-not $gone -or -not $script:headerRemoved) {[Console]::Error.Write('Synthetic fixture cleanup failed');exit 1} # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
[Console]::Out.WriteLine((@{status='CLOSED';source_removed=$script:headerRemoved;both_absent=$gone;fault_verified=$faultVerified;bad_acl_unchanged=$noRepair;synthetic_only=$true}|ConvertTo-Json -Compress)) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
