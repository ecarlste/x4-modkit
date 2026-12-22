<#
.SYNOPSIS
  Times x4-modkit's development workflows on native Windows, the same way every time.

.DESCRIPTION
  The bench for the map "Make x4-modkit's own development fast on native Windows" (#259).
  Every ladder rung is measured with this script, so each one compares with the baseline.

  Each workflow runs as a child process started from this PowerShell process (no cmd.exe or
  PowerShell pipeline in between), timed with a Stopwatch from just before the start to its
  exit, with stdout and stderr captured to a log after the clock stops. The SessionStart hook
  runs in Git for Windows' bash, as Claude Code runs it.

  Writes results.csv (workflow,run,ms,exit), context.json, vitest/<run>.json and logs/ to the
  output folder, then runs summarize.mjs to print a Markdown summary and save it as summary.md.

  It never touches an X4 profile: it strips the X4_MODKIT_* and X4MK_* variables from its
  environment, and refuses to start if any variable mentions the user's own profile, 91000001.

.PARAMETER Repo
  The clone to time. It must be clean and on a branch. When that branch is main, it must be
  at origin/main, because the SessionStart hook fast-forwards it.

.PARAMETER Runs
  Timed runs of each quick workflow and probe. Default 10.

.PARAMETER SlowRuns
  Timed runs of the test suite and npm ci. Default 5.

.PARAMETER Warmup
  Untimed runs of each workflow before its timed runs. Default 1.

.PARAMETER Only
  The groups to time: npm-ci, probes, git, hook, typecheck, contract, test, git-write.
  Default all of them, in that order.

.PARAMETER Out
  The output folder. Default results\<yyyyMMdd-HHmmss>[-<Label>] next to this script.

.PARAMETER Label
  A short name for this run, such as the rung ("power-plan"), saved in context.json.

.PARAMETER Git
  The git to time. Default whichever git.exe is first on PATH (Git for Windows' cmd\git.exe).

.PARAMETER Bash
  The bash that runs the hook and the bash probe. Default Git for Windows' bin\bash.exe.

.EXAMPLE
  .\bench.ps1 -Repo C:\Users\me\workspace\x4-modkit-bench -Label baseline

.EXAMPLE
  .\bench.ps1 -Repo C:\Users\me\workspace\x4-modkit-bench -Runs 2 -SlowRuns 1 -Warmup 0 -Label check
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$Repo,
  [int]$Runs = 10,
  [int]$SlowRuns = 5,
  [int]$Warmup = 1,
  [string[]]$Only = @("npm-ci", "probes", "git", "hook", "typecheck", "contract", "test", "git-write"),
  [string]$Out,
  [string]$Label = "",
  [string]$Git,
  [string]$Bash
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version 3.0

$Repo = (Resolve-Path $Repo).Path
if (-not $Out) {
  $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
  $Out = Join-Path $PSScriptRoot ("results\" + $stamp + $(if ($Label) { "-$Label" } else { "" }))
}
New-Item -ItemType Directory -Force $Out, (Join-Path $Out "logs"), (Join-Path $Out "vitest") | Out-Null
$Out = (Resolve-Path $Out).Path
if ($Out.StartsWith($Repo + "\", [StringComparison]::OrdinalIgnoreCase)) { throw "The output folder must be outside the clone: $Out" }

function Find-Exe([string]$name) {
  $cmd = Get-Command $name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $cmd) { throw "$name is not on PATH" }
  $cmd.Source
}
if (-not $Git) { $Git = Find-Exe "git.exe" }
if (-not $Bash) {
  # Git for Windows' root holds bin\bash.exe. Git is in its cmd folder, or, started from Git Bash, deeper (ucrt64\bin).
  $gitRoot = Split-Path $Git
  while ($gitRoot -and -not (Test-Path (Join-Path $gitRoot "bin\bash.exe"))) { $gitRoot = Split-Path $gitRoot }
  if (-not $gitRoot) { throw "No bin\bash.exe in any folder above ${Git}: pass -Bash" }
  $Bash = Join-Path $gitRoot "bin\bash.exe"
}
if (-not (Test-Path $Bash)) { throw "No bash at ${Bash}: pass -Bash" }
$Node = Find-Exe "node.exe"
# Started through WSL interop, PATH may lack the GitHub CLI that a Windows session has; the hook calls gh off main.
if (-not (Get-Command gh.exe -ErrorAction SilentlyContinue) -and (Test-Path "$env:ProgramFiles\GitHub CLI\gh.exe")) {
  $env:PATH += ";$env:ProgramFiles\GitHub CLI"
}
$Npm = Find-Exe "npm.cmd"

# Keep the tests and the runner away from any real install or profile.
Get-ChildItem env: | Where-Object { $_.Name -like "X4_MODKIT_*" -or $_.Name -like "X4MK_*" } |
  ForEach-Object { Remove-Item "env:$($_.Name)" }
$profileVar = Get-ChildItem env: | Where-Object { "$($_.Value)" -match "91000001" } | Select-Object -First 1
if ($profileVar) { throw "Environment variable $($profileVar.Name) mentions profile 91000001, the user's own playthrough. Unset it first." }

$results = Join-Path $Out "results.csv"
"workflow,run,ms,exit" | Set-Content -Encoding UTF8 $results

# Quotes one argument the way CommandLineToArgvW and the MSVC runtime read it back.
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

$script:logIndex = 0
# Runs one command and returns its exit code and elapsed milliseconds. Untimed setup goes outside this.
function Invoke-Once([string]$file, [string[]]$arguments, [hashtable]$set = @{}, [string[]]$unset = @(), [string]$log) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $file
  $psi.Arguments = ($arguments | ForEach-Object { Quote-Arg $_ }) -join " "
  $psi.WorkingDirectory = $Repo
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.RedirectStandardInput = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  foreach ($k in $unset) { if ($psi.EnvironmentVariables.ContainsKey($k)) { $psi.EnvironmentVariables.Remove($k) } }
  foreach ($k in $set.Keys) { $psi.EnvironmentVariables[$k] = $set[$k] }
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $p = [Diagnostics.Process]::Start($psi)
  $p.StandardInput.Close()
  $stdout = $p.StandardOutput.ReadToEndAsync()
  $stderr = $p.StandardError.ReadToEndAsync()
  $p.WaitForExit()
  $sw.Stop()
  $code = $p.ExitCode
  # A grandchild that keeps the pipes open (a daemon, say) mustn't hang the bench.
  $text = "> $file $($psi.Arguments)`r`n"
  if ($stdout.Wait(10000)) { $text += $stdout.Result } else { $text += "[stdout still open after exit]`r`n" }
  if ($stderr.Wait(10000)) { $text += $stderr.Result } else { $text += "[stderr still open after exit]`r`n" }
  if ($log) { Set-Content -Encoding UTF8 -Path $log -Value $text }
  [pscustomobject]@{ Code = $code; Ms = $sw.Elapsed.TotalMilliseconds }
}

function Slug([string]$s) { ($s -replace '[^A-Za-z0-9]+', '-').Trim('-').ToLower() }

# Times one workflow: $warmup untimed runs, then $n timed runs, each preceded by $before (untimed).
function Measure-Workflow([string]$name, [int]$n, [string]$file, [string[]]$arguments,
  [hashtable]$set = @{}, [string[]]$unset = @(), [scriptblock]$before = $null, [scriptblock]$after = $null) {
  for ($i = 1; $i -le $Warmup; $i++) {
    if ($before) { & $before 0 }
    $r = Invoke-Once $file $arguments $set $unset (Join-Path $Out ("logs\" + (Slug $name) + "-warmup$i.log"))
    if ($after) { & $after 0 }
  }
  $failed = 0
  for ($i = 1; $i -le $n; $i++) {
    if ($before) { & $before $i }
    $r = Invoke-Once $file $arguments $set $unset (Join-Path $Out ("logs\" + (Slug $name) + "-$i.log"))
    if ($after) { & $after $i }
    "$name,$i,$([math]::Round($r.Ms, 1)),$($r.Code)" | Add-Content -Encoding UTF8 $results
    if ($r.Code -ne 0) { $failed++ }
  }
  $line = "{0,-40} {1} run(s)" -f $name, $n
  if ($failed) { $line += ", $failed FAILED (see logs)" }
  Write-Host $line
}

# Untimed git, for setup and checks.
function G {
  # Git's warnings on stderr aren't errors here.
  $ErrorActionPreference = "Continue"
  (& $Git -C $Repo @args 2>&1 | ForEach-Object { "$_" }) -join "`n"
}
function Assert-Clean([string]$when) {
  $dirty = (G status --porcelain).Trim()
  if ($dirty) { throw "The clone has uncommitted files $when; the bench needs a clean tree:`n$dirty" }
}

# Preflight: a clean clone on a branch, and on main only when main is at origin/main.
$branch = (G branch --show-current).Trim()
if (-not $branch) { throw "The clone is on a detached HEAD; switch it to a branch" }
Assert-Clean "before the bench"
# A clone checked out before .gitattributes forced LF keeps CRLF files that git calls unchanged, and the contract
# gate and the hook then fail or behave differently. Renormalize first.
$crlf = @((G ls-files --eol) -split "`n" | Where-Object { $_ -match "w/crlf" }).Count
if ($crlf) { throw "$crlf tracked file(s) have CRLF line endings on disk. Renormalize with 'git rm -r --cached -q .' then 'git reset --hard'" }
G fetch --quiet --prune origin | Out-Null
$head = (G rev-parse HEAD).Trim()
if ($branch -eq "main") {
  $originMain = (G rev-parse origin/main).Trim()
  if ($head -ne $originMain) { throw "main is at $head but origin/main is at $originMain, and the hook would fast-forward it mid-bench: run 'git merge --ff-only origin/main' first" }
}

# Context: what every rung's numbers depend on. Nothing here is timed.
function Try-Run([scriptblock]$b) { try { (& $b | Out-String).Trim() } catch { "unavailable: $($_.Exception.Message)" } }
function Drive-Of([string]$path) {
  if (-not $path) { return $null }
  $root = [IO.Path]::GetPathRoot($path)
  $info = @{ path = $path; drive = $root }
  try { $d = New-Object IO.DriveInfo $root; $info.fs = $d.DriveFormat; $info.freeGB = [math]::Round($d.AvailableFreeSpace / 1GB, 1) } catch {}
  $info.devDrive = Try-Run { fsutil devdrv query $root.TrimEnd('\') }
  $info
}
$npmCache = (& $Npm config get cache 2>$null | Out-String).Trim()
$cv = Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion"
$context = [ordered]@{
  label = $Label
  date = (Get-Date).ToString("o")
  platform = "windows"
  computer = $env:COMPUTERNAME
  windows = "$($cv.DisplayVersion) build $($cv.CurrentBuild).$($cv.UBR)"
  cpu = (Get-ItemProperty "HKLM:\HARDWARE\DESCRIPTION\System\CentralProcessor\0").ProcessorNameString.Trim()
  memory = Try-Run { Get-CimInstance Win32_PhysicalMemory -OperationTimeoutSec 60 | ForEach-Object { "$([math]::Round($_.Capacity / 1GB)) GB at $($_.ConfiguredClockSpeed) MT/s" } }
  powerPlan = Try-Run { powercfg /getactivescheme }
  defender = Try-Run { Get-MpComputerStatus | Select-Object RealTimeProtectionEnabled, BehaviorMonitorEnabled, AMProductVersion | Format-List }
  defenderExclusions = Try-Run { $p = Get-MpPreference; "paths: $($p.ExclusionPath -join '; ')`nprocesses: $($p.ExclusionProcess -join '; ')" }
  repo = $Repo
  commit = $head
  branch = $branch
  worktrees = @((G worktree list --porcelain) -split "`n" | Where-Object { $_ -like "worktree *" }).Count
  drives = [ordered]@{ repo = Drive-Of $Repo; temp = Drive-Of $env:TEMP; npmCache = Drive-Of $npmCache; compileCache = Drive-Of $env:NODE_COMPILE_CACHE }
  env = [ordered]@{ TEMP = $env:TEMP; TMP = $env:TMP; NODE_COMPILE_CACHE = $env:NODE_COMPILE_CACHE; npm_config_cache = $env:npm_config_cache; LC_ALL = $env:LC_ALL }
  tools = [ordered]@{
    node = (& $Node --version).Trim(); nodePath = $Node
    npm = (& $Npm --version).Trim(); npmPath = $Npm
    git = (& $Git --version).Trim(); gitPath = $Git
    bash = $Bash
    gh = Try-Run { (& gh --version | Select-Object -First 1) }
    powershell = $PSVersionTable.PSVersion.ToString()
  }
  gitConfig = Try-Run { & $Git -C $Repo config --show-origin --list | Where-Object { $_ -notmatch "remote\.|branch\.|user\.|credential" } }
  runs = [ordered]@{ runs = $Runs; slowRuns = $SlowRuns; warmup = $Warmup; only = $Only }
}
$context | ConvertTo-Json -Depth 6 | Set-Content -Encoding UTF8 (Join-Path $Out "context.json")
Write-Host "Bench of $Repo at $($head.Substring(0, 7)) on '$branch', results in $Out"

$ci = @{ CI = "1" }

if ($Only -contains "npm-ci") {
  # A warm npm cache, a clean node_modules: the warm-up runs fill the cache; deleting node_modules is untimed.
  $clean = { param($i) if (Test-Path (Join-Path $Repo "node_modules")) { cmd /c "rmdir /s /q `"$(Join-Path $Repo 'node_modules')`"" } }
  if ($Warmup -lt 1) { Invoke-Once $Npm @("ci") @{} @() (Join-Path $Out "logs\npm-ci-cache-fill.log") | Out-Null }
  Measure-Workflow "npm ci" $SlowRuns $Npm @("ci") -before $clean
} elseif (-not (Test-Path (Join-Path $Repo "node_modules"))) {
  throw "The clone has no node_modules; include npm-ci or run npm ci first"
}

if ($Only -contains "probes") {
  # Start cost, split into process creation (node -e 0, bash -c :, git --version) and module loading (the runner CLI).
  Measure-Workflow "probe: node -e 0" $Runs $Node @("-e", "0") -unset @("NODE_COMPILE_CACHE")
  $runnerHelp = @("--conditions=x4-modkit-source", "packages/runner/src/bin.ts", "--help")
  Measure-Workflow "probe: runner --help (no compile cache)" $Runs $Node $runnerHelp -unset @("NODE_COMPILE_CACHE")
  $cacheDir = Join-Path $Out "compile-cache"
  Invoke-Once $Node $runnerHelp @{ NODE_COMPILE_CACHE = $cacheDir } @() (Join-Path $Out "logs\compile-cache-fill.log") | Out-Null
  Measure-Workflow "probe: runner --help (warm compile cache)" $Runs $Node $runnerHelp @{ NODE_COMPILE_CACHE = $cacheDir }
  Measure-Workflow "probe: bash -c :" $Runs $Bash @("-c", ":")
  Measure-Workflow "probe: git --version" $Runs $Git @("--version")
}

if ($Only -contains "git") {
  Measure-Workflow "git status" $Runs $Git @("status")
  Measure-Workflow "git log" $Runs $Git @("log", "-50", "--oneline")
  Measure-Workflow "git diff" $Runs $Git @("diff", "--stat", "HEAD~20", "HEAD")
  Measure-Workflow "git worktree list" $Runs $Git @("worktree", "list", "--porcelain")
  Measure-Workflow "git fetch" $Runs $Git @("fetch", "--quiet", "--prune", "origin")
}

if ($Only -contains "hook") {
  # As .claude/settings.json runs it. Forward slashes, as git prints the clone's path.
  $hookCmd = '"$CLAUDE_PROJECT_DIR"/.claude/hooks/session-start-sync.sh'
  Measure-Workflow "SessionStart hook" $Runs $Bash @("-c", $hookCmd) @{ CLAUDE_PROJECT_DIR = ($Repo -replace '\\', '/') }
  $now = (G rev-parse HEAD).Trim()
  if ($now -ne $head) { Write-Warning "The hook moved HEAD from $head to ${now}: later workflows ran at a different commit" }
}

if ($Only -contains "typecheck") { Measure-Workflow "npm run typecheck" $Runs $Npm @("run", "typecheck") }
if ($Only -contains "contract") { Measure-Workflow "npm run contract" $Runs $Npm @("run", "contract") }

if ($Only -contains "test") {
  # Each timed run writes Vitest's JSON report for per-file times; warm-ups write to the logs folder.
  for ($i = 1; $i -le $Warmup; $i++) {
    Invoke-Once $Npm @("test", "--", "--reporter=default") $ci @() (Join-Path $Out "logs\npm-test-warmup$i.log") | Out-Null
  }
  $failed = 0
  for ($i = 1; $i -le $SlowRuns; $i++) {
    $json = Join-Path $Out "vitest\$i.json"
    $r = Invoke-Once $Npm @("test", "--", "--reporter=default", "--reporter=json", "--outputFile.json=$json") $ci @() (Join-Path $Out "logs\npm-test-$i.log")
    "npm test,$i,$([math]::Round($r.Ms, 1)),$($r.Code)" | Add-Content -Encoding UTF8 $results
    if ($r.Code -ne 0) { $failed++ }
  }
  Write-Host ("{0,-40} {1} run(s){2}" -f "npm test", $SlowRuns, $(if ($failed) { ", $failed FAILED (see logs)" } else { "" }))
}

if ($Only -contains "git-write") {
  Assert-Clean "after the read-only workflows"
  # git commit, on a throwaway branch: each run commits a one-line change to a scratch file.
  $scratch = "bench-$(Get-Date -Format 'yyyyMMddHHmmss')"
  G switch --quiet -c $scratch | Out-Null
  try {
    $stage = { param($i) [IO.File]::WriteAllText((Join-Path $Repo "bench-scratch.txt"), "run $i $(Get-Random)`n"); G add bench-scratch.txt | Out-Null }
    Measure-Workflow "git commit" $Runs $Git @("commit", "--quiet", "-m", "bench") -before $stage
  } finally {
    G switch --quiet --force $branch | Out-Null
    G branch -D $scratch | Out-Null
    if (Test-Path (Join-Path $Repo "bench-scratch.txt")) { Remove-Item (Join-Path $Repo "bench-scratch.txt") }
  }
  # git switch, between the branch and 10 commits back, alternating; it always ends on the branch.
  $back = (G rev-parse HEAD~10).Trim()
  try {
    for ($i = 1; $i -le $Warmup; $i++) {
      Invoke-Once $Git @("switch", "--quiet", "--detach", $back) | Out-Null
      Invoke-Once $Git @("switch", "--quiet", $branch) | Out-Null
    }
    $failed = 0
    for ($i = 1; $i -le $Runs; $i++) {
      $target = if ($i % 2 -eq 1) { @("switch", "--quiet", "--detach", $back) } else { @("switch", "--quiet", $branch) }
      $r = Invoke-Once $Git $target @{} @() (Join-Path $Out "logs\git-switch-$i.log")
      "git switch,$i,$([math]::Round($r.Ms, 1)),$($r.Code)" | Add-Content -Encoding UTF8 $results
      if ($r.Code -ne 0) { $failed++ }
    }
    Write-Host ("{0,-40} {1} run(s){2}" -f "git switch", $Runs, $(if ($failed) { ", $failed FAILED (see logs)" } else { "" }))
  } finally {
    G switch --quiet $branch | Out-Null
  }
}

Write-Host ""
& $Node (Join-Path $PSScriptRoot "summarize.mjs") $Out
