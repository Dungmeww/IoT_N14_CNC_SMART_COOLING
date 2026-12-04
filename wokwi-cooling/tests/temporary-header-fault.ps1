param([string]$BuildId)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '..\scripts\temporary-mqtt-header.ps1')
$root=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'IoT-CNC\profiles\local'
$header=Join-Path (Join-Path (Join-Path $root 'builds') $BuildId) 'firmware\mqtt_private.h'
# This is a synthetic, non-account value for fault injection only.
$prefix=[Text.Encoding]::ASCII.GetBytes("#pragma once`n#define CNC_MQTT_USERNAME `"cnc_esp32`"`n#define CNC_MQTT_PASSWORD `"")
$body=[Text.Encoding]::ASCII.GetBytes(('A'*43)+'=')
$suffix=[byte[]]@(34,10)
$bytes=[byte[]]::new($prefix.Length+$body.Length+$suffix.Length)
[Array]::Copy($prefix,0,$bytes,0,$prefix.Length)
[Array]::Copy($body,0,$bytes,$prefix.Length,$body.Length)
[Array]::Copy($suffix,0,$bytes,$prefix.Length+$body.Length,$suffix.Length)
$expected=$false
try {
    Use-TemporaryMqttHeader $BuildId $root $bytes {
        param($audit)
        if (-not $audit.roundtrip_verified -or -not $audit.protected -or -not [IO.File]::Exists($header)) { throw 'FAULT_CHECK_FAILED' }
        throw 'TEST_AFTER_WRITE'
    }
} catch { $expected=$_.Exception.Message -eq 'TEST_AFTER_WRITE' }
finally { [Array]::Clear($body,0,$body.Length) }
$zero=@($bytes|Where-Object {$_ -ne 0}).Count -eq 0
if (-not $expected -or -not $script:headerCreated -or -not $script:headerRemoved -or [IO.File]::Exists($header) -or -not $zero) {
    [Console]::Error.Write('Header fault check failed (redacted)'); exit 1
}
[Console]::Out.WriteLine('{"after_write_error":true,"created":true,"removed":true,"input_buffer_zero":true}')
