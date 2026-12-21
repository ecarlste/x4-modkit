# Elevated: start a kernel process-start trace, wait for the stop file, then stop it. Changes nothing else.
param([string]$Dir = 'X:\temp\claude\s\694590381006\scratchpad\procs')
New-Item -ItemType Directory -Force $Dir | Out-Null
Start-Transcript -Path "$Dir\trace.txt" -Force | Out-Null
logman start x4procs -p Microsoft-Windows-Kernel-Process 0x10 -ets -o "$Dir\procs.etl" -bs 1024 -nb 64 256
New-Item -ItemType File -Force "$Dir\started" | Out-Null
$t0 = Get-Date
while (-not (Test-Path "$Dir\stop") -and ((Get-Date) - $t0).TotalMinutes -lt 30) { Start-Sleep -Milliseconds 500 }
logman stop x4procs -ets
New-Item -ItemType File -Force "$Dir\stopped" | Out-Null
Stop-Transcript | Out-Null
