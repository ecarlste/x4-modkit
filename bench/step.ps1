<#
.SYNOPSIS
  One ladder step: runs bench.ps1 once per -Only group, each into its own folder, then prints every workflow's mean.

.DESCRIPTION
  bench.ps1 rewrites results.csv on every call, so groups sharing one -Out lose all but the last. This gives each
  group results\<date>-<Label>\<group>\. Compare a group between two steps with:

    node bench\summarize.mjs results\<after>\<group> --against results\<before>\<group>

  When the 10% rule asks for more runs, add them in a sibling folder, for example:

    bench.ps1 -Repo <repo> -Only npm-ci -SlowRuns 3 -Warmup 0 -Out results\<step>\npm-ci-extra

  -Git picks the git.exe to time (bench.ps1's default is the first on PATH, which differs between a PowerShell
  and a Git Bash parent, for the suite's own git calls too: start both sides of a comparison from the same shell).

  A group that writes no results stops the step with exit 1, so a script can stop before the next one. A workflow that
  ran and failed doesn't: its exit code is in the summary's exits.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File bench\step.ps1 -Label 274-0-before
#>
param(
  [Parameter(Mandatory = $true)][string]$Label,
  [string[]]$Groups = @('probes', 'npm-ci', 'test'),
  [string]$Repo = 'X:\workspace\x4-modkit-bench',
  [int]$SlowRuns = 2,
  [string]$Git,
  [string]$Bash
)
$base = Join-Path $PSScriptRoot "results\$(Get-Date -Format yyyy-MM-dd)-$Label"
$gitArg = @()
if ($Git) { $gitArg += '-Git', $Git }
if ($Bash) { $gitArg += '-Bash', $Bash }
foreach ($g in $Groups) {
  "=== $g $(Get-Date -Format HH:mm:ss)"
  $output = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'bench.ps1') -Repo $Repo -Only $g -SlowRuns $SlowRuns -Out "$base\$g" -Label $Label @gitArg 2>&1
  $code = $LASTEXITCODE
  $csv = "$base\$g\results.csv"
  if ($code -ne 0 -or -not (Test-Path $csv) -or -not @(Import-Csv $csv).Count) {
    $output | ForEach-Object { "$_" }
    "=== FAILED $g (exit $code): no usable results, stopping"
    exit 1
  }
  "git: $((Get-Content -Raw "$base\$g\context.json" | ConvertFrom-Json).tools.gitPath)"
  $output | Select-Object -Last 3
}
"=== done $(Get-Date -Format HH:mm:ss)"
Get-ChildItem $base -Directory | ForEach-Object { Import-Csv "$($_.FullName)\results.csv" } | Group-Object workflow | ForEach-Object {
  $ms = $_.Group | ForEach-Object { [double]$_.ms }
  '{0,-42} n={1} mean={2:N0} ms  runs={3}  exits={4}' -f $_.Name, $ms.Count, ($ms | Measure-Object -Average).Average, ($ms -join ','), (($_.Group.exit | Sort-Object -Unique) -join ',')
}
