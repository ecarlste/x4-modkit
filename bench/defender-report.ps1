<#
.SYNOPSIS
  Builds Get-MpPerformanceReport tables for each .etl in a defender-record.ps1 output folder.
  No admin needed.

.DESCRIPTION
  One report call per table: MpCmdRun.exe rejects the combined set of options (it prints its
  usage, and the report comes back empty), while each table on its own works.
  Writes <name>-report.json (Raw, durations in 100 ns ticks) and <name>-report.txt.

.EXAMPLE
  .\defender-report.ps1 -Folder E:\workspace\x4-modkit-bench-results\269-defender -Only hook
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$Folder,
  [string[]]$Only
)
$ErrorActionPreference = "Stop"

$tables = [ordered]@{
  Overview      = @{ Overview = $true }
  TopProcesses  = @{ TopProcesses = 10; TopExtensionsPerProcess = 5 }
  TopExtensions = @{ TopExtensions = 15 }
  TopPaths      = @{ TopPaths = 15; TopPathsDepth = 4 }
  TopFiles      = @{ TopFiles = 25 }
  TopScans      = @{ TopScans = 25 }
}

foreach ($etl in Get-ChildItem $Folder -Filter *.etl) {
  $name = $etl.BaseName
  if ($Only -and $Only -notcontains $name) { continue }
  $raw = [ordered]@{}
  $text = ""
  foreach ($t in $tables.Keys) {
    $p = $tables[$t]
    $r = Get-MpPerformanceReport -Path $etl.FullName @p -Raw
    if (-not $r) { Write-Warning "${name}: $t came back empty" }
    foreach ($prop in $r.PSObject.Properties) { $raw[$prop.Name] = $prop.Value }
    $text += (Get-MpPerformanceReport -Path $etl.FullName @p | Out-String -Width 400)
  }
  $raw | ConvertTo-Json -Depth 8 | Set-Content -Encoding UTF8 (Join-Path $Folder "$name-report.json")
  $text | Set-Content -Encoding UTF8 (Join-Path $Folder "$name-report.txt")
  Write-Host "$name done"
}
