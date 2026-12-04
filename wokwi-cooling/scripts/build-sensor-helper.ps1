$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
$output=Join-Path $projectRoot '.tools\vscode-sensor-helper.exe'
$framework=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $output) | Out-Null
& (Join-Path $framework 'csc.exe') /nologo /target:exe "/out:$output" `
    "/reference:$framework\WPF\UIAutomationClient.dll" `
    "/reference:$framework\WPF\UIAutomationTypes.dll" `
    "/reference:$framework\WPF\WindowsBase.dll" `
    /reference:System.Web.Extensions.dll (Join-Path $PSScriptRoot 'vscode-sensor-helper.cs')
if($LASTEXITCODE -ne 0){throw 'Standalone sensor helper build failed'}
Write-Output "HELPER_BUILT: $output"
