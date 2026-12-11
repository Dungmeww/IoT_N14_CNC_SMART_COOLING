param([string]$Workspace = 'C:\IoT-CNC') # Khai báo và kiểm kiểu các tham số mà tệp lệnh nhận vào.
$ErrorActionPreference = 'Stop' # Dừng xử lý ngay khi có lỗi để không tiếp tục với dữ liệu chưa được xác minh.
Add-Type -AssemblyName System.Windows.Forms.DataVisualization # Nạp kiểu .NET hoặc thư viện Windows cần cho bước xử lý.
Add-Type -AssemblyName System.Drawing # Nạp kiểu .NET hoặc thư viện Windows cần cho bước xử lý.
$culture = [System.Globalization.CultureInfo]::InvariantCulture # Lưu hoặc cập nhật culture cho các bước xử lý tiếp theo.
# Historical figures describe this exact boot. Never connect later boots on
# the same uptime axis or silently relabel new runs as the old BOOST evidence.
$samples = @(Import-Csv -LiteralPath (Join-Path $Workspace 'THERMAL_TEST.csv') | Where-Object { $_.boot_id -eq 'b9709a93' }) # Xác định samples bằng các thành phần đường dẫn đã chọn.
$outputDir = Join-Path $Workspace 'wokwi-cooling\evidence\acceptance-20261127' # Xác định outputDir bằng các thành phần đường dẫn đã chọn.
New-Item -ItemType Directory -Path $outputDir -Force | Out-Null # Tạo thư mục hoặc tệp tại đường dẫn đã xác định.
function Number([string]$value) { [double]::Parse($value, $culture) } # Hàm Number: thực hiện bước xử lý tương ứng.
function Plot-Window([string]$FileName, [string]$Title, [double]$From, [double]$To, [double]$MinT, [double]$MaxT) { # Hàm Plot-Window: thực hiện bước xử lý tương ứng.
    $chart = New-Object System.Windows.Forms.DataVisualization.Charting.Chart # Lưu hoặc cập nhật chart cho các bước xử lý tiếp theo.
    try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
        $chart.Width = 1800; $chart.Height = 1100 # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
        $chart.BackColor = [System.Drawing.Color]::White # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
        $chart.AntiAliasing = 'All' # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
        $titleItem = $chart.Titles.Add($Title) # Lưu hoặc cập nhật titleItem cho các bước xử lý tiếp theo.
        $titleItem.Font = New-Object System.Drawing.Font('Segoe UI', 20) # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
        $subtitle = $chart.Titles.Add('Actual ESP32 Wokwi Serial samples | boot b9709a93 | not synthetic data') # Lưu hoặc cập nhật subtitle cho các bước xử lý tiếp theo.
        $subtitle.Font = New-Object System.Drawing.Font('Segoe UI', 11) # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
        foreach ($spec in @(@('Temperature', $MinT, $MaxT, 'Temperature (C)'), @('PWM', 0, 255, 'Fan PWM raw'))) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
            $area = New-Object System.Windows.Forms.DataVisualization.Charting.ChartArea($spec[0]) # Lưu hoặc cập nhật area cho các bước xử lý tiếp theo.
            $area.AxisX.Minimum = $From; $area.AxisX.Maximum = $To # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
            $area.AxisX.Title = 'ESP32 simulation uptime (seconds)' # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
            $area.AxisY.Minimum = $spec[1]; $area.AxisY.Maximum = $spec[2] # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
            $area.AxisY.Title = $spec[3] # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
            $area.AxisX.LabelStyle.Font = New-Object System.Drawing.Font('Segoe UI', 11) # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
            $area.AxisY.LabelStyle.Font = New-Object System.Drawing.Font('Segoe UI', 11) # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
            $area.AxisX.MajorGrid.LineColor = [System.Drawing.Color]::FromArgb(230, 235, 240) # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
            $area.AxisY.MajorGrid.LineColor = [System.Drawing.Color]::FromArgb(230, 235, 240) # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
            $chart.ChartAreas.Add($area) # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        $chart.ChartAreas['Temperature'].Position.Auto = $false # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        $chart.ChartAreas['Temperature'].Position.X = 5; $chart.ChartAreas['Temperature'].Position.Y = 15 # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        $chart.ChartAreas['Temperature'].Position.Width = 90; $chart.ChartAreas['Temperature'].Position.Height = 43 # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        $chart.ChartAreas['PWM'].Position.Auto = $false # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        $chart.ChartAreas['PWM'].Position.X = 5; $chart.ChartAreas['PWM'].Position.Y = 62 # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        $chart.ChartAreas['PWM'].Position.Width = 90; $chart.ChartAreas['PWM'].Position.Height = 28 # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        $legend = New-Object System.Windows.Forms.DataVisualization.Charting.Legend # Lưu hoặc cập nhật legend cho các bước xử lý tiếp theo.
        $legend.Docking = 'Bottom'; $legend.Font = New-Object System.Drawing.Font('Segoe UI', 12) # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
        $chart.Legends.Add($legend) # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        foreach ($spec in @(@('DS18B20 read by ESP32', 'Temperature', 'sensor_temperature', '#0c9192'), @('Firmware thermal model', 'Temperature', 'model_temperature', '#527bb7'), @('Applied PWM', 'PWM', 'pwm_raw', '#ec6b32'))) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
            $series = New-Object System.Windows.Forms.DataVisualization.Charting.Series($spec[0]) # Lưu hoặc cập nhật series cho các bước xử lý tiếp theo.
            $series.ChartArea = $spec[1]; $series.ChartType = 'Line' # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
            $series.Color = [System.Drawing.ColorTranslator]::FromHtml($spec[3]); $series.BorderWidth = 3 # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
            $series.MarkerStyle = 'Circle'; $series.MarkerSize = 4 # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
            if ($spec[2] -eq 'pwm_raw') { $series.ChartType = 'StepLine' } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            if ($spec[2] -eq 'model_temperature') { $series.BorderDashStyle = 'Dash' } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            foreach ($row in $samples) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
                $seconds = (Number $row.uptime_ms) / 1000 # Lưu hoặc cập nhật seconds cho các bước xử lý tiếp theo.
                if ($seconds -lt $From -or $seconds -gt $To) { continue } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
                if ([string]::IsNullOrWhiteSpace($row.($spec[2]))) { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
                    $index = $series.Points.AddXY($seconds, 0) # Lưu hoặc cập nhật index cho các bước xử lý tiếp theo.
                    $series.Points[$index].IsEmpty = $true # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
                } else { [void]$series.Points.AddXY($seconds, (Number $row.($spec[2])) ) } # Xử lý nhánh thay thế khi điều kiện phía trước không đạt.
            } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
            $chart.Series.Add($series) # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        if ($MaxT -ge 60) { # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            foreach ($threshold in @(60, 57)) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
                $line = New-Object System.Windows.Forms.DataVisualization.Charting.StripLine # Lưu hoặc cập nhật line cho các bước xử lý tiếp theo.
                $line.IntervalOffset = $threshold; $line.BorderColor = [System.Drawing.Color]::FromArgb(175, 80, 70) # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
                $line.BorderDashStyle = 'Dash'; $line.BorderWidth = 1 # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
                $chart.ChartAreas['Temperature'].AxisY.StripLines.Add($line) # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
            } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        $path = Join-Path $outputDir $FileName # Xác định đường dẫn bằng các thành phần đường dẫn đã chọn.
        $chart.SaveImage($path, [System.Windows.Forms.DataVisualization.Charting.ChartImageFormat]::Png) # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        Write-Output $path # Xuất kết quả metadata hoặc trạng thái cho tiến trình gọi.
    } finally { $chart.Dispose() } # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
Plot-Window 'THERMAL_OVERVIEW.png' 'CNC Smart Cooling - measured sensor, thermal model and PWM' 0 390 25 65 # Gọi Plot-Window để thực hiện bước kiểm tra hoặc thao tác đã chọn.
Plot-Window 'BOOST10_DETAIL.png' 'BOOST 10 s - 50 W CNC load, sensor feedback' 26 42 39 47 # Gọi Plot-Window để thực hiện bước kiểm tra hoặc thao tác đã chọn.
Plot-Window 'BOOST60_DETAIL.png' 'BOOST 60 s - 50 W CNC load, sensor feedback' 85 152 35 48 # Gọi Plot-Window để thực hiện bước kiểm tra hoặc thao tác đã chọn.
