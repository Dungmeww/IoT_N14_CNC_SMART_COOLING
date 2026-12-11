$ErrorActionPreference='Stop' # Dừng xử lý ngay khi có lỗi để không tiếp tục với dữ liệu chưa được xác minh.
$projectRoot=Split-Path -Parent $PSScriptRoot # Xác định thư mục dự án bằng các thành phần đường dẫn đã chọn.
$output=Join-Path $projectRoot '.tools\vscode-sensor-helper.exe' # Xác định đường dẫn đầu ra bằng các thành phần đường dẫn đã chọn.
$framework=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319' # Xác định thư mục .NET Framework bằng các thành phần đường dẫn đã chọn.
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $output) | Out-Null # Tạo thư mục hoặc tệp tại đường dẫn đã xác định.
& (Join-Path $framework 'csc.exe') /nologo /target:exe "/out:$output" `
    "/reference:$framework\WPF\UIAutomationClient.dll" `
    "/reference:$framework\WPF\UIAutomationTypes.dll" `
    "/reference:$framework\WPF\WindowsBase.dll" `
    /reference:System.Web.Extensions.dll (Join-Path $PSScriptRoot 'vscode-sensor-helper.cs') # Hoàn thiện tham số, điều kiện hoặc cấu trúc dữ liệu của bước xử lý.
if($LASTEXITCODE -ne 0){throw 'Standalone sensor helper build failed'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
Write-Output "HELPER_BUILT: $output" # Xuất kết quả metadata hoặc trạng thái cho tiến trình gọi.
