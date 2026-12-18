<#
.SYNOPSIS
  Records Defender's scanning over each slow workflow, one recording per workflow, and writes
  Get-MpPerformanceReport tables for each. Run as administrator: recording needs WPR.

.DESCRIPTION
  For the ticket "Ladder rung: Defender performance recording" on the map
  https://github.com/ecarlste/x4-modkit/issues/259. Diagnostic only: it changes no setting.

  Workflows, in order, each in its own recording (MSFT_MpPerformanceRecording.wprp!Scans.Light,
  the same profile New-MpPerformanceRecording uses):
    npm-ci        npm ci, warm cache, node_modules deleted first (outside the recording)
    hook          the SessionStart hook, after one untimed warm-up run
    contract      npm run contract, after one untimed warm-up run
    sss-test      CI=1 vitest on scripts/test/session-start-sync.test.ts
    suite         CI=1 npm test, the full suite
  A 'grep --version' probe runs before and after, to show whether Git for Windows' slow
  /proc/self/maps state was on (about 0.5 s normally, about 10 s in it).

  Writes to bench\results\<stamp>-269-defender\: <workflow>.etl, <workflow>-report.txt,
  <workflow>-report.json (Raw), timings.csv, context.json, logs\.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File bench\defender-record.ps1 -Repo C:\Users\ecarl\workspace\x4-modkit-bench
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$Repo,
  [string[]]$Only = @("npm-ci", "hook", "contract", "sss-test", "suite"),
  [string]$Out
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version 3.0

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw "Run this from an administrator PowerShell: WPR recording needs it."
}

$Repo = (Resolve-Path $Repo).Path
if (-not $Out) { $Out = Join-Path $PSScriptRoot ("results\" + (Get-Date -Format "yyyyMMdd-HHmmss") + "-269-defender") }
New-Item -ItemType Directory -Force $Out, (Join-Path $Out "logs") | Out-Null
$Out = (Resolve-Path $Out).Path

function Find-Exe([string]$name) {
  $cmd = Get-Command $name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $cmd) { throw "$name is not on PATH" }
  $cmd.Source
}
$Git = Find-Exe "git.exe"
$gitRoot = Split-Path (Split-Path $Git)
$Bash = Join-Path $gitRoot "bin\bash.exe"
$Grep = Join-Path $gitRoot "usr\bin\grep.exe"
$Npm = Find-Exe "npm.cmd"
if (-not (Get-Command gh.exe -ErrorAction SilentlyContinue) -and (Test-Path "$env:ProgramFiles\GitHub CLI\gh.exe")) {
  $env:PATH += ";$env:ProgramFiles\GitHub CLI"
}
$wprp = "$env:windir\System32\WindowsPowerShell\v1.0\Modules\ConfigDefenderPerformance\MSFT_MpPerformanceRecording.wprp"
if (-not (Test-Path $wprp)) { throw "No WPR profile at $wprp" }
$instance = "MSFT_MpPerformanceRecording"

# Keep the tests and the runner away from any real install or profile.
Get-ChildItem env: | Where-Object { $_.Name -like "X4_MODKIT_*" -or $_.Name -like "X4MK_*" } |
  ForEach-Object { Remove-Item "env:$($_.Name)" }
$profileVar = Get-ChildItem env: | Where-Object { "$($_.Value)" -match "91000001" } | Select-Object -First 1
if ($profileVar) { throw "Environment variable $($profileVar.Name) mentions profile 91000001, the user's own playthrough. Unset it first." }

function Quote-Arg([string]$arg) {
  if ($arg -ne "" -and $arg -notmatch '[\s"]') { return $arg }
  $sb = New-Object System.Text.StringBuilder
  [void]$sb.Append('"')
  $slashes = 0
  foreach ($ch in $arg.ToCharArray()) {
    if ($ch -eq '\') { $slashes++; continue }
    if ($ch -eq '"') { [void]$sb.Append('\' * (2 * $slashes + 1)).Append('"') }
    else { [void]$sb.Append('\' * $slashes).Append($ch) }
    $slashes = 0
  }
  [void]$sb.Append('\' * (2 * $slashes)).Append('"')
  $sb.ToString()
}

function Invoke-Once([string]$file, [string[]]$arguments, [hashtable]$set = @{}, [string]$log) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $file
  $psi.Arguments = ($arguments | ForEach-Object { Quote-Arg $_ }) -join " "
  $psi.WorkingDirectory = $Repo
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.RedirectStandardInput = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  foreach ($k in $set.Keys) { $psi.EnvironmentVariables[$k] = $set[$k] }
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $p = [Diagnostics.Process]::Start($psi)
  $p.StandardInput.Close()
  $stdout = $p.StandardOutput.ReadToEndAsync()
  $stderr = $p.StandardError.ReadToEndAsync()
  $p.WaitForExit()
  $sw.Stop()
  $text = "> $file $($psi.Arguments)`r`n"
  if ($stdout.Wait(10000)) { $text += $stdout.Result } else { $text += "[stdout still open after exit]`r`n" }
  if ($stderr.Wait(10000)) { $text += $stderr.Result } else { $text += "[stderr still open after exit]`r`n" }
  if ($log) { Set-Content -Encoding UTF8 -Path $log -Value $text }
  [pscustomobject]@{ Code = $p.ExitCode; Ms = $sw.Elapsed.TotalMilliseconds }
}

function G {
  $ErrorActionPreference = "Continue"
  (& $Git -C $Repo @args 2>&1 | ForEach-Object { "$_" }) -join "`n"
}

$timings = Join-Path $Out "timings.csv"
"workflow,ms,exit" | Set-Content -Encoding UTF8 $timings
function Note([string]$name, $r) {
  "$name,$([math]::Round($r.Ms, 1)),$($r.Code)" | Add-Content -Encoding UTF8 $timings
  Write-Host ("{0,-22} {1,10:N0} ms  exit {2}" -f $name, $r.Ms, $r.Code)
}

# Preflight: clean, and on main only at origin/main (the hook fast-forwards main).
if ((G status --porcelain).Trim()) { throw "The clone has uncommitted files; it needs a clean tree." }
G fetch --quiet --prune origin | Out-Null
$branch = (G branch --show-current).Trim()
$head = (G rev-parse HEAD).Trim()
if ($branch -eq "main" -and $head -ne (G rev-parse origin/main).Trim()) { throw "main isn't at origin/main; the hook would move it mid-recording." }

# Runs wpr.exe and returns its exit code. Windows PowerShell 5.1 turns a native command's redirected
# stderr into error records, which $ErrorActionPreference = "Stop" would make fatal: relax it here.
function Wpr {
  $ErrorActionPreference = "Continue"
  $text = (& wpr.exe @args 2>&1 | ForEach-Object { "$_" }) -join "`n"
  $code = $LASTEXITCODE
  if ($text.Trim()) { Write-Verbose "wpr $($args -join ' '): $text" }
  $code
}

# Clear any recording left over from an interrupted run (fails harmlessly when there is none).
Wpr -cancel -instancename $instance | Out-Null

$context = [ordered]@{
  repo = $Repo; branch = $branch; head = $head; started = (Get-Date).ToString("o")
  defender = (Get-MpComputerStatus | Select-Object AMProductVersion, AMEngineVersion, RealTimeProtectionEnabled, IsTamperProtected)
  exclusions = (Get-MpPreference | Select-Object ExclusionPath, ExclusionProcess, ExclusionExtension)
  powerPlan = ((powercfg /getactivescheme) | Out-String).Trim()
}
$context | ConvertTo-Json -Depth 4 | Set-Content -Encoding UTF8 (Join-Path $Out "context.json")

function Record([string]$name, [scriptblock]$work) {
  $etl = Join-Path $Out "$name.etl"
  $code = Wpr -start "$wprp!Scans.Light" -filemode -instancename $instance
  if ($code -ne 0) { throw ("wpr -start failed: 0x{0:x8}" -f $code) }
  try { & $work }
  finally {
    $code = Wpr -stop $etl -instancename $instance
    if ($code -ne 0) { Write-Warning ("wpr -stop failed for ${name}: 0x{0:x8}" -f $code) }
  }
  Write-Host "  reading $name.etl"
  $report = @{
    Path = $etl; Overview = $true
    TopProcesses = 10; TopExtensions = 15; TopPaths = 15; TopPathsDepth = 4; TopFiles = 25; TopScans = 25
    TopExtensionsPerProcess = 5; TopPathsPerProcess = 5
  }
  try {
    Get-MpPerformanceReport @report | Out-String -Width 400 | Set-Content -Encoding UTF8 (Join-Path $Out "$name-report.txt")
    Get-MpPerformanceReport @report -Raw | ConvertTo-Json -Depth 8 | Set-Content -Encoding UTF8 (Join-Path $Out "$name-report.json")
  } catch { Write-Warning "Report for $name failed: $($_.Exception.Message)" }
}

$ci = @{ CI = "1" }
Note "grep-probe-before" (Invoke-Once $Grep @("--version") @{} (Join-Path $Out "logs\grep-before.log"))

if ($Only -contains "npm-ci") {
  Write-Host "npm ci"
  $nm = Join-Path $Repo "node_modules"
  if (Test-Path $nm) { Remove-Item -Recurse -Force $nm }
  Record "npm-ci" { Note "npm-ci" (Invoke-Once $Npm @("ci") @{} (Join-Path $Out "logs\npm-ci.log")) }
}
if (-not (Test-Path (Join-Path $Repo "node_modules"))) { throw "The clone has no node_modules; include npm-ci" }

if ($Only -contains "hook") {
  Write-Host "SessionStart hook"
  $hookCmd = '"$CLAUDE_PROJECT_DIR"/.claude/hooks/session-start-sync.sh'
  $hookEnv = @{ CLAUDE_PROJECT_DIR = ($Repo -replace '\\', '/') }
  Invoke-Once $Bash @("-c", $hookCmd) $hookEnv (Join-Path $Out "logs\hook-warmup.log") | Out-Null
  Record "hook" { Note "hook" (Invoke-Once $Bash @("-c", $hookCmd) $hookEnv (Join-Path $Out "logs\hook.log")) }
}

if ($Only -contains "contract") {
  Write-Host "npm run contract"
  Invoke-Once $Npm @("run", "contract") @{} (Join-Path $Out "logs\contract-warmup.log") | Out-Null
  Record "contract" { Note "contract" (Invoke-Once $Npm @("run", "contract") @{} (Join-Path $Out "logs\contract.log")) }
}

if ($Only -contains "sss-test") {
  Write-Host "session-start-sync.test.ts"
  Record "sss-test" { Note "sss-test" (Invoke-Once $Npm @("test", "--", "--reporter=default", "scripts/test/session-start-sync.test.ts") $ci (Join-Path $Out "logs\sss-test.log")) }
}

if ($Only -contains "suite") {
  Write-Host "CI=1 npm test (about 6 minutes)"
  Record "suite" { Note "suite" (Invoke-Once $Npm @("test", "--", "--reporter=default") $ci (Join-Path $Out "logs\suite.log")) }
}

Note "grep-probe-after" (Invoke-Once $Grep @("--version") @{} (Join-Path $Out "logs\grep-after.log"))
if ((G rev-parse HEAD).Trim() -ne $head) { Write-Warning "HEAD moved during the recording" }
Write-Host "`nDone: $Out"
