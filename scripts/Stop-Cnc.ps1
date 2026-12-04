$ErrorActionPreference = 'Stop'
$cncRoot = Split-Path -Parent $PSScriptRoot
$cncRed = Join-Path $cncRoot 'node_modules\node-red\red.js'
$cncRuntime = Join-Path $cncRoot 'runtime'
$cncTargets = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object {
    $_.CommandLine -and $_.CommandLine.Contains($cncRed) -and $_.CommandLine.Contains("--userDir $cncRuntime ")
})
if ($cncTargets.Count -eq 0) { Write-Output 'Khong tim thay Node-RED cua do an. Khong dung tien trinh khac.'; exit 0 }
foreach ($cncTarget in $cncTargets) {
    Write-Output "Dung rieng Node-RED CNC PID $($cncTarget.ProcessId)"
    & node.exe -e 'process.kill(Number(process.argv[1]))' ([string]$cncTarget.ProcessId)
}
