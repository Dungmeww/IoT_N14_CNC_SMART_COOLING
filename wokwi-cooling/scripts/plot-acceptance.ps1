param([string]$Workspace = 'C:\IoT-CNC')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms.DataVisualization
Add-Type -AssemblyName System.Drawing
$culture = [System.Globalization.CultureInfo]::InvariantCulture
# Historical figures describe this exact boot. Never connect later boots on
# the same uptime axis or silently relabel new runs as the old BOOST evidence.
$samples = @(Import-Csv -LiteralPath (Join-Path $Workspace 'THERMAL_TEST.csv') | Where-Object { $_.boot_id -eq 'b9709a93' })
$outputDir = Join-Path $Workspace 'wokwi-cooling\evidence\acceptance-20261127'
New-Item -ItemType Directory -Path $outputDir -Force | Out-Null
function Number([string]$value) { [double]::Parse($value, $culture) }
function Plot-Window([string]$FileName, [string]$Title, [double]$From, [double]$To, [double]$MinT, [double]$MaxT) {
    $chart = New-Object System.Windows.Forms.DataVisualization.Charting.Chart
    try {
        $chart.Width = 1800; $chart.Height = 1100
        $chart.BackColor = [System.Drawing.Color]::White
        $chart.AntiAliasing = 'All'
        $titleItem = $chart.Titles.Add($Title)
        $titleItem.Font = New-Object System.Drawing.Font('Segoe UI', 20)
        $subtitle = $chart.Titles.Add('Actual ESP32 Wokwi Serial samples | boot b9709a93 | not synthetic data')
        $subtitle.Font = New-Object System.Drawing.Font('Segoe UI', 11)
        foreach ($spec in @(@('Temperature', $MinT, $MaxT, 'Temperature (C)'), @('PWM', 0, 255, 'Fan PWM raw'))) {
            $area = New-Object System.Windows.Forms.DataVisualization.Charting.ChartArea($spec[0])
            $area.AxisX.Minimum = $From; $area.AxisX.Maximum = $To
            $area.AxisX.Title = 'ESP32 simulation uptime (seconds)'
            $area.AxisY.Minimum = $spec[1]; $area.AxisY.Maximum = $spec[2]
            $area.AxisY.Title = $spec[3]
            $area.AxisX.LabelStyle.Font = New-Object System.Drawing.Font('Segoe UI', 11)
            $area.AxisY.LabelStyle.Font = New-Object System.Drawing.Font('Segoe UI', 11)
            $area.AxisX.MajorGrid.LineColor = [System.Drawing.Color]::FromArgb(230, 235, 240)
            $area.AxisY.MajorGrid.LineColor = [System.Drawing.Color]::FromArgb(230, 235, 240)
            $chart.ChartAreas.Add($area)
        }
        $chart.ChartAreas['Temperature'].Position.Auto = $false
        $chart.ChartAreas['Temperature'].Position.X = 5; $chart.ChartAreas['Temperature'].Position.Y = 15
        $chart.ChartAreas['Temperature'].Position.Width = 90; $chart.ChartAreas['Temperature'].Position.Height = 43
        $chart.ChartAreas['PWM'].Position.Auto = $false
        $chart.ChartAreas['PWM'].Position.X = 5; $chart.ChartAreas['PWM'].Position.Y = 62
        $chart.ChartAreas['PWM'].Position.Width = 90; $chart.ChartAreas['PWM'].Position.Height = 28
        $legend = New-Object System.Windows.Forms.DataVisualization.Charting.Legend
        $legend.Docking = 'Bottom'; $legend.Font = New-Object System.Drawing.Font('Segoe UI', 12)
        $chart.Legends.Add($legend)
        foreach ($spec in @(@('DS18B20 read by ESP32', 'Temperature', 'sensor_temperature', '#0c9192'), @('Firmware thermal model', 'Temperature', 'model_temperature', '#527bb7'), @('Applied PWM', 'PWM', 'pwm_raw', '#ec6b32'))) {
            $series = New-Object System.Windows.Forms.DataVisualization.Charting.Series($spec[0])
            $series.ChartArea = $spec[1]; $series.ChartType = 'Line'
            $series.Color = [System.Drawing.ColorTranslator]::FromHtml($spec[3]); $series.BorderWidth = 3
            $series.MarkerStyle = 'Circle'; $series.MarkerSize = 4
            if ($spec[2] -eq 'pwm_raw') { $series.ChartType = 'StepLine' }
            if ($spec[2] -eq 'model_temperature') { $series.BorderDashStyle = 'Dash' }
            foreach ($row in $samples) {
                $seconds = (Number $row.uptime_ms) / 1000
                if ($seconds -lt $From -or $seconds -gt $To) { continue }
                if ([string]::IsNullOrWhiteSpace($row.($spec[2]))) {
                    $index = $series.Points.AddXY($seconds, 0)
                    $series.Points[$index].IsEmpty = $true
                } else { [void]$series.Points.AddXY($seconds, (Number $row.($spec[2])) ) }
            }
            $chart.Series.Add($series)
        }
        if ($MaxT -ge 60) {
            foreach ($threshold in @(60, 57)) {
                $line = New-Object System.Windows.Forms.DataVisualization.Charting.StripLine
                $line.IntervalOffset = $threshold; $line.BorderColor = [System.Drawing.Color]::FromArgb(175, 80, 70)
                $line.BorderDashStyle = 'Dash'; $line.BorderWidth = 1
                $chart.ChartAreas['Temperature'].AxisY.StripLines.Add($line)
            }
        }
        $path = Join-Path $outputDir $FileName
        $chart.SaveImage($path, [System.Windows.Forms.DataVisualization.Charting.ChartImageFormat]::Png)
        Write-Output $path
    } finally { $chart.Dispose() }
}
Plot-Window 'THERMAL_OVERVIEW.png' 'CNC Smart Cooling - measured sensor, thermal model and PWM' 0 390 25 65
Plot-Window 'BOOST10_DETAIL.png' 'BOOST 10 s - 50 W CNC load, sensor feedback' 26 42 39 47
Plot-Window 'BOOST60_DETAIL.png' 'BOOST 60 s - 50 W CNC load, sensor feedback' 85 152 35 48
