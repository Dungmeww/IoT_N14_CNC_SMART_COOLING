param([string]$Workspace = 'C:\IoT-CNC', [Parameter(Mandatory=$true)][string]$RunDirectory)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms.DataVisualization
Add-Type -AssemblyName System.Drawing
$culture = [System.Globalization.CultureInfo]::InvariantCulture
$run = (Resolve-Path -LiteralPath $RunDirectory).Path
$expected = [System.IO.Path]::GetFullPath((Join-Path $Workspace 'wokwi-cooling\evidence\acceptance-live-'))
if (-not $run.StartsWith($expected, [System.StringComparison]::OrdinalIgnoreCase)) { throw 'Expected a project acceptance-live directory' }
$accepted = @{}
foreach ($row in (Import-Csv -LiteralPath (Join-Path $Workspace 'THERMAL_TEST.csv'))) { $accepted[$row.boot_id + ':' + $row.seq] = $row }
$seen = New-Object 'System.Collections.Generic.HashSet[string]'
$points = New-Object 'System.Collections.Generic.List[object]'
foreach ($line in (Get-Content -LiteralPath (Join-Path $run 'mqtt.jsonl') -Encoding UTF8)) {
    try { $entry = $line | ConvertFrom-Json } catch { continue }
    $d = $entry.payload; $key = [string]$d.boot_id + ':' + $d.seq
    if ($entry.retain -or -not $entry.topic.EndsWith('/telemetry') -or -not $accepted.ContainsKey($key) -or $seen.Contains($key)) { continue }
    $row = $accepted[$key]
    if ($d.device_id -ne 'n14-cnc-01' -or $d.source -ne 'WOKWI' -or [double]$d.chip_temperature -ne [double]::Parse($row.model_temperature,$culture) -or [int]$d.pwm_raw -ne [int]$row.pwm_raw) { continue }
    $null = $seen.Add($key)
    $sensor = $null
    if ($row.sensor_temperature -ne '') { $sensor = [double]::Parse($row.sensor_temperature,$culture) }
    $points.Add([pscustomobject]@{ At=[double]$entry.at; Boot=$row.boot_id; Sensor=$sensor; Model=[double]::Parse($row.model_temperature,$culture); PWM=[int]$row.pwm_raw })
}
if ($points.Count -lt 2) { throw 'Need at least two accepted real telemetry points' }
$points = @($points | Sort-Object At)
$start = $points[0].At
$allTemperatures = @($points | ForEach-Object { $_.Model; if ($null -ne $_.Sensor) { $_.Sensor } })
$maximumT = [Math]::Max(70, [Math]::Ceiling((($allTemperatures | Measure-Object -Maximum).Maximum + 5) / 10) * 10)
$minimumT = [Math]::Min(0, [Math]::Floor((($allTemperatures | Measure-Object -Minimum).Minimum - 5) / 10) * 10)
$chart = New-Object System.Windows.Forms.DataVisualization.Charting.Chart
try {
    $chart.Width=1800; $chart.Height=1100; $chart.BackColor='White'; $chart.AntiAliasing='All'
    $title=$chart.Titles.Add('CNC Smart Cooling - actual runtime acceptance'); $title.Font=New-Object System.Drawing.Font('Segoe UI',20)
    $subtitle=$chart.Titles.Add('Actual DS18B20 / firmware model / PWM | separate series per boot | no interpolation between boots'); $subtitle.Font=New-Object System.Drawing.Font('Segoe UI',11)
    foreach ($spec in @(@('Temperature',$minimumT,$maximumT,'Temperature (C)'),@('PWM',0,255,'PWM raw'))) {
        $area=New-Object System.Windows.Forms.DataVisualization.Charting.ChartArea($spec[0]); $area.AxisY.Minimum=$spec[1]; $area.AxisY.Maximum=$spec[2]; $area.AxisY.Title=$spec[3]
        $area.AxisX.Minimum=0; $area.AxisX.Title='Actual elapsed wall time (seconds)'; $area.AxisX.LabelStyle.Format='0'; $area.AxisX.MajorGrid.LineColor='#e1e8ee'; $area.AxisY.MajorGrid.LineColor='#e1e8ee'; $area.BackColor='White'; $chart.ChartAreas.Add($area)
    }
    $legend=New-Object System.Windows.Forms.DataVisualization.Charting.Legend('Legend'); $legend.Docking='Bottom'; $chart.Legends.Add($legend)
    foreach ($group in ($points | Group-Object Boot)) {
        foreach ($spec in @(@('Sensor','Temperature','#0b9094','Line'),@('Model','Temperature','#4d7fc1','Line'),@('PWM','PWM','#ed7035','StepLine'))) {
            $series=New-Object System.Windows.Forms.DataVisualization.Charting.Series($group.Name+' '+$spec[0]); $series.ChartArea=$spec[1]; $series.ChartType=$spec[3]; $series.Color=$spec[2]; $series.BorderWidth=2
            if ($spec[0] -eq 'Model') { $series.BorderDashStyle='Dash' }
            foreach ($point in $group.Group) {
                $value=$point.($spec[0]); $index=$series.Points.AddXY(($point.At-$start)/1000.0, $(if ($null -eq $value) {0} else {$value}))
                if ($null -eq $value) { $series.Points[$index].IsEmpty=$true }
            }
            $chart.Series.Add($series)
        }
    }
    foreach ($threshold in @(60,57)) { $strip=New-Object System.Windows.Forms.DataVisualization.Charting.StripLine; $strip.IntervalOffset=$threshold; $strip.BorderColor='#ab544b'; $strip.BorderDashStyle='Dash'; $chart.ChartAreas['Temperature'].AxisY.StripLines.Add($strip) }
    $output=Join-Path $run 'LIVE_THERMAL_PWM.png'; $chart.SaveImage($output,[System.Windows.Forms.DataVisualization.Charting.ChartImageFormat]::Png)
    [pscustomobject]@{ Points=$points.Count; StartUnixMs=$start; EndUnixMs=$points[-1].At; Boots=@($points.Boot | Select-Object -Unique); Output=$output } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $run 'plot-data.json') -Encoding UTF8
    Write-Output $output
} finally { $chart.Dispose() }
