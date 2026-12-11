param([string]$BuildId) # Khai báo và kiểm kiểu các tham số mà tệp lệnh nhận vào.
Set-StrictMode -Version Latest # Bật kiểm tra PowerShell nghiêm ngặt để phát hiện biến hoặc thuộc tính không hợp lệ.
$ErrorActionPreference='Stop' # Dừng xử lý ngay khi có lỗi để không tiếp tục với dữ liệu chưa được xác minh.
. (Join-Path $PSScriptRoot '..\scripts\temporary-mqtt-header.ps1') # Hoàn thiện tham số, điều kiện hoặc cấu trúc dữ liệu của bước xử lý.
$root=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'IoT-CNC\profiles\local' # Xác định thư mục gốc bằng các thành phần đường dẫn đã chọn.
$header=Join-Path (Join-Path (Join-Path $root 'builds') $BuildId) 'firmware\mqtt_private.h' # Xác định header tạm bằng các thành phần đường dẫn đã chọn.
# This is a synthetic, non-account value for fault injection only.
$prefix=[Text.Encoding]::ASCII.GetBytes("#pragma once`n#define CNC_MQTT_USERNAME `"cnc_esp32`"`n#define CNC_MQTT_PASSWORD `"") # Lưu hoặc cập nhật prefix cho các bước xử lý tiếp theo.
$body=[Text.Encoding]::ASCII.GetBytes(('A'*43)+'=') # Lưu hoặc cập nhật body cho các bước xử lý tiếp theo.
$suffix=[byte[]]@(34,10) # Lưu hoặc cập nhật suffix cho các bước xử lý tiếp theo.
$bytes=[byte[]]::new($prefix.Length+$body.Length+$suffix.Length) # Lưu hoặc cập nhật bộ đệm byte cho các bước xử lý tiếp theo.
[Array]::Copy($prefix,0,$bytes,0,$prefix.Length) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
[Array]::Copy($body,0,$bytes,$prefix.Length,$body.Length) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
[Array]::Copy($suffix,0,$bytes,$prefix.Length+$body.Length,$suffix.Length) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
$expected=$false # Lưu hoặc cập nhật expected cho các bước xử lý tiếp theo.
try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
    Use-TemporaryMqttHeader $BuildId $root $bytes { # Gọi Use-TemporaryMqttHeader để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        param($audit) # Khai báo và kiểm kiểu các tham số mà tệp lệnh nhận vào.
        if (-not $audit.roundtrip_verified -or -not $audit.protected -or -not [IO.File]::Exists($header)) { throw 'FAULT_CHECK_FAILED' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        throw 'TEST_AFTER_WRITE' # Dừng thao tác và phát lỗi để nơi gọi xử lý.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} catch { $expected=$_.Exception.Message -eq 'TEST_AFTER_WRITE' } # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
finally { [Array]::Clear($body,0,$body.Length) } # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
$zero=@($bytes|Where-Object {$_ -ne 0}).Count -eq 0 # Lưu hoặc cập nhật zero cho các bước xử lý tiếp theo.
if (-not $expected -or -not $script:headerCreated -or -not $script:headerRemoved -or [IO.File]::Exists($header) -or -not $zero) { # Kiểm sự tồn tại của đường dẫn trước khi đọc, tạo hoặc dọn tài nguyên.
    [Console]::Error.Write('Header fault check failed (redacted)'); exit 1 # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
[Console]::Out.WriteLine('{"after_write_error":true,"created":true,"removed":true,"input_buffer_zero":true}') # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
