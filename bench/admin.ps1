<#
.SYNOPSIS
  The bench's admin steps, run elevated behind one UAC prompt: stop Armoury Crate, add or remove Defender exclusions.

.DESCRIPTION
  Start it elevated and read its transcript back, so the user only approves the prompt:

    $a = "& 'C:\Users\ecarl\workspace\x4-modkit-benchkit\bench\admin.ps1' -Action add -Paths 'X:\workspace\x4-modkit-bench' -Out 'X:\temp\admin.txt'"
    Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-Command',$a
    Get-Content X:\temp\admin.txt

  Use -Command, not -File: through -File a list such as 'a','b' arrives as one string.

  Every call ends by listing Defender's exclusions (only an admin can read them) and the ASUS services' state.

.PARAMETER Action
  stop-asus: stop Armoury Crate's services and apps. AsusFanControlService stays, and the asus_framework processes it respawns are left alone. They all return at reboot.
  add / remove: add or remove the exclusions in -Paths and -Procs.
  list: change nothing.

.PARAMETER RemovePaths
  Path exclusions to remove before -Paths are added, to swap exclusions in one prompt.

.PARAMETER Out
  The transcript file to read back.
#>
param(
  [ValidateSet('stop-asus', 'add', 'remove', 'list')][string]$Action = 'list',
  [string[]]$Paths = @(),
  [string[]]$Procs = @(),
  [string[]]$RemovePaths = @(),
  [Parameter(Mandatory = $true)][string]$Out
)
$ErrorActionPreference = 'Continue'
Start-Transcript -Path $Out -Force | Out-Null
try {
  if ($Action -eq 'stop-asus') {
    $svcs = 'ArmouryCrateService', 'asComSvc', 'AsusCertService', 'Aura Wallpaper Service', 'ROG Live Service'
    foreach ($s in $svcs) { Stop-Service -Name $s -Force -ErrorAction Continue }
    Get-Process -Name 'ArmouryCrate*', 'AuraWallpaper*' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction Continue
  }
  if ($RemovePaths.Count) { Remove-MpPreference -ExclusionPath $RemovePaths }
  if ($Paths.Count) {
    if ($Action -eq 'add') { Add-MpPreference -ExclusionPath $Paths }
    if ($Action -eq 'remove') { Remove-MpPreference -ExclusionPath $Paths }
  }
  if ($Procs.Count) {
    if ($Action -eq 'add') { Add-MpPreference -ExclusionProcess $Procs }
    if ($Action -eq 'remove') { Remove-MpPreference -ExclusionProcess $Procs }
  }
  $p = Get-MpPreference
  "EXCLUSION PATHS: " + (($p.ExclusionPath | Where-Object { $_ }) -join '; ')
  "EXCLUSION PROCESSES: " + (($p.ExclusionProcess | Where-Object { $_ }) -join '; ')
  "EXCLUSION EXTENSIONS: " + (($p.ExclusionExtension | Where-Object { $_ }) -join '; ')
  Get-Service | Where-Object { $_.Name -match 'asus|armoury|aura|ROG' -or $_.DisplayName -match 'ASUS|Aura|ROG' } | Select-Object Name, Status | Format-Table -AutoSize | Out-String
} finally { Stop-Transcript | Out-Null }
