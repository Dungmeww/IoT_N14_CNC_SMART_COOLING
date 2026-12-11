param([string]$Workspace = 'C:\IoT-CNC', [Parameter(Mandatory=$true)][string]$RunDirectory) # Khai báo và kiểm kiểu các tham số mà tệp lệnh nhận vào.
$ErrorActionPreference = 'Stop' # Dừng xử lý ngay khi có lỗi để không tiếp tục với dữ liệu chưa được xác minh.
Add-Type -AssemblyName System.Windows.Forms.DataVisualization # Nạp kiểu .NET hoặc thư viện Windows cần cho bước xử lý.
Add-Type -AssemblyName System.Drawing # Nạp kiểu .NET hoặc thư viện Windows cần cho bước xử lý.
$culture = [System.Globalization.CultureInfo]::InvariantCulture # Lưu hoặc cập nhật culture cho các bước xử lý tiếp theo.
$run = (Resolve-Path -LiteralPath $RunDirectory).Path # Lưu hoặc cập nhật run cho các bước xử lý tiếp theo.
$expected = [System.IO.Path]::GetFullPath((Join-Path $Workspace 'wokwi-cooling\evidence\acceptance-live-')) # Xác định expected bằng các thành phần đường dẫn đã chọn.
if (-not $run.StartsWith($expected, [System.StringComparison]::OrdinalIgnoreCase)) { throw 'Expected a project acceptance-live directory' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
$accepted = @{} # Lưu hoặc cập nhật accepted cho các bước xử lý tiếp theo.
foreach ($row in (Import-Csv -LiteralPath (Join-Path $Workspace 'THERMAL_TEST.csv'))) { $accepted[$row.boot_id + ':' + $row.seq] = $row } # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
$seen = New-Object 'System.Collections.Generic.HashSet[string]' # Lưu hoặc cập nhật các tài khoản đã kiểm cho các bước xử lý tiếp theo.
$points = New-Object 'System.Collections.Generic.List[object]' # Lưu hoặc cập nhật points cho các bước xử lý tiếp theo.
foreach ($line in (Get-Content -LiteralPath (Join-Path $run 'mqtt.jsonl') -Encoding UTF8)) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
    try { $entry = $line | ConvertFrom-Json } catch { continue } # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
    $d = $entry.payload; $key = [string]$d.boot_id + ':' + $d.seq # Lưu hoặc cập nhật d cho các bước xử lý tiếp theo.
    if ($entry.retain -or -not $entry.topic.EndsWith('/telemetry') -or -not $accepted.ContainsKey($key) -or $seen.Contains($key)) { continue } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
    $row = $accepted[$key] # Lưu hoặc cập nhật row cho các bước xử lý tiếp theo.
    if ($d.device_id -ne 'n14-cnc-01' -or $d.source -ne 'WOKWI' -or [double]$d.chip_temperature -ne [double]::Parse($row.model_temperature,$culture) -or [int]$d.pwm_raw -ne [int]$row.pwm_raw) { continue } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
    $null = $seen.Add($key) # Lưu hoặc cập nhật null cho các bước xử lý tiếp theo.
    $sensor = $null # Lưu hoặc cập nhật sensor cho các bước xử lý tiếp theo.
    if ($row.sensor_temperature -ne '') { $sensor = [double]::Parse($row.sensor_temperature,$culture) } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
    $points.Add([pscustomobject]@{ At=[double]$entry.at; Boot=$row.boot_id; Sensor=$sensor; Model=[double]::Parse($row.model_temperature,$culture); PWM=[int]$row.pwm_raw }) # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
if ($points.Count -lt 2) { throw 'Need at least two accepted real telemetry points' } # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
$points = @($points | Sort-Object At) # Lưu hoặc cập nhật points cho các bước xử lý tiếp theo.
$start = $points[0].At # Lưu hoặc cập nhật start cho các bước xử lý tiếp theo.
$allTemperatures = @($points | ForEach-Object { $_.Model; if ($null -ne $_.Sensor) { $_.Sensor } }) # Lưu hoặc cập nhật allTemperatures cho các bước xử lý tiếp theo.
$maximumT = [Math]::Max(70, [Math]::Ceiling((($allTemperatures | Measure-Object -Maximum).Maximum + 5) / 10) * 10) # Lưu hoặc cập nhật maximumT cho các bước xử lý tiếp theo.
$minimumT = [Math]::Min(0, [Math]::Floor((($allTemperatures | Measure-Object -Minimum).Minimum - 5) / 10) * 10) # Lưu hoặc cập nhật minimumT cho các bước xử lý tiếp theo.
$chart = New-Object System.Windows.Forms.DataVisualization.Charting.Chart # Lưu hoặc cập nhật chart cho các bước xử lý tiếp theo.
try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
    $chart.Width=1800; $chart.Height=1100; $chart.BackColor='White'; $chart.AntiAliasing='All' # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
    $title=$chart.Titles.Add('CNC Smart Cooling - actual runtime acceptance'); $title.Font=New-Object System.Drawing.Font('Segoe UI',20) # Lưu hoặc cập nhật title cho các bước xử lý tiếp theo.
    $subtitle=$chart.Titles.Add('Actual DS18B20 / firmware model / PWM | separate series per boot | no interpolation between boots'); $subtitle.Font=New-Object System.Drawing.Font('Segoe UI',11) # Lưu hoặc cập nhật subtitle cho các bước xử lý tiếp theo.
    foreach ($spec in @(@('Temperature',$minimumT,$maximumT,'Temperature (C)'),@('PWM',0,255,'PWM raw'))) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        $area=New-Object System.Windows.Forms.DataVisualization.Charting.ChartArea($spec[0]); $area.AxisY.Minimum=$spec[1]; $area.AxisY.Maximum=$spec[2]; $area.AxisY.Title=$spec[3] # Lưu hoặc cập nhật area cho các bước xử lý tiếp theo.
        $area.AxisX.Minimum=0; $area.AxisX.Title='Actual elapsed wall time (seconds)'; $area.AxisX.LabelStyle.Format='0'; $area.AxisX.MajorGrid.LineColor='#e1e8ee'; $area.AxisY.MajorGrid.LineColor='#e1e8ee'; $area.BackColor='White'; $chart.ChartAreas.Add($area) # Cập nhật thuộc tính của đối tượng cấu hình hoặc trạng thái.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    $legend=New-Object System.Windows.Forms.DataVisualization.Charting.Legend('Legend'); $legend.Docking='Bottom'; $chart.Legends.Add($legend) # Lưu hoặc cập nhật legend cho các bước xử lý tiếp theo.
    foreach ($group in ($points | Group-Object Boot)) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
        foreach ($spec in @(@('Sensor','Temperature','#0b9094','Line'),@('Model','Temperature','#4d7fc1','Line'),@('PWM','PWM','#ed7035','StepLine'))) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
            $series=New-Object System.Windows.Forms.DataVisualization.Charting.Series($group.Name+' '+$spec[0]); $series.ChartArea=$spec[1]; $series.ChartType=$spec[3]; $series.Color=$spec[2]; $series.BorderWidth=2 # Lưu hoặc cập nhật series cho các bước xử lý tiếp theo.
            if ($spec[0] -eq 'Model') { $series.BorderDashStyle='Dash' } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            foreach ($point in $group.Group) { # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
                $value=$point.($spec[0]); $index=$series.Points.AddXY(($point.At-$start)/1000.0, $(if ($null -eq $value) {0} else {$value})) # Lưu hoặc cập nhật giá trị cho các bước xử lý tiếp theo.
                if ($null -eq $value) { $series.Points[$index].IsEmpty=$true } # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
            } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
            $chart.Series.Add($series) # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    foreach ($threshold in @(60,57)) { $strip=New-Object System.Windows.Forms.DataVisualization.Charting.StripLine; $strip.IntervalOffset=$threshold; $strip.BorderColor='#ab544b'; $strip.BorderDashStyle='Dash'; $chart.ChartAreas['Temperature'].AxisY.StripLines.Add($strip) } # Duyệt từng mục để kiểm tra hoặc xử lý độc lập.
    $output=Join-Path $run 'LIVE_THERMAL_PWM.png'; $chart.SaveImage($output,[System.Windows.Forms.DataVisualization.Charting.ChartImageFormat]::Png) # Xác định đường dẫn đầu ra bằng các thành phần đường dẫn đã chọn.
    [pscustomobject]@{ Points=$points.Count; StartUnixMs=$start; EndUnixMs=$points[-1].At; Boots=@($points.Boot | Select-Object -Unique); Output=$output } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $run 'plot-data.json') -Encoding UTF8 # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    Write-Output $output # Xuất kết quả metadata hoặc trạng thái cho tiến trình gọi.
} finally { $chart.Dispose() } # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
