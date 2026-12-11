$ErrorActionPreference = 'Stop' # Dừng xử lý ngay khi có lỗi để không tiếp tục với dữ liệu chưa được xác minh.
$cncRoot = Split-Path -Parent $PSScriptRoot # Xác định cncRoot bằng các thành phần đường dẫn đã chọn.
$cncRed = Join-Path $cncRoot 'node_modules\node-red\red.js' # Xác định cncRed bằng các thành phần đường dẫn đã chọn.
$cncRuntime = Join-Path $cncRoot 'runtime' # Xác định cncRuntime bằng các thành phần đường dẫn đã chọn.
$cncTargets = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { # Lưu hoặc cập nhật cncTargets cho các bước xử lý tiếp theo.
    $_.CommandLine -and $_.CommandLine.Contains($cncRed) -and $_.CommandLine.Contains("--userDir $cncRuntime ") # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
}) # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
if ($cncTargets.Count -eq 0) { Write-Output 'Khong tim thay Node-RED cua do an. Khong dung tien trinh khac.'; exit 0 } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
foreach ($cncTarget in $cncTargets) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
    Write-Output "Dung rieng Node-RED CNC PID $($cncTarget.ProcessId)" # Xuất kết quả metadata hoặc trạng thái cho tiến trình gọi.
    & node.exe -e 'process.kill(Number(process.argv[1]))' ([string]$cncTarget.ProcessId) # Chạy công cụ đã chọn với các tham số quy định.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
