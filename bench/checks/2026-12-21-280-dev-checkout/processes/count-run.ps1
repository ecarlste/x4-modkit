# Unelevated: run each workflow once while the trace runs, recording its root PID.
param([string]$Repo = 'X:\workspace\x4-modkit', [string]$Dir = 'X:\temp\claude\s\694590381006\scratchpad\procs')
$git = (Get-Command git.exe).Source
$gitRoot = Split-Path (Split-Path $git)
$bash = Join-Path $gitRoot 'bin\bash.exe'
$npm = (Get-Command npm.cmd).Source
$env:CLAUDE_PROJECT_DIR = ($Repo -replace '\\', '/')
Get-ChildItem env: | Where-Object { $_.Name -like 'X4_MODKIT_*' -or $_.Name -like 'X4MK_*' } | ForEach-Object { Remove-Item "env:$($_.Name)" }
$runs = @(
  @{ n = 'npm ci'; f = $npm; a = @('ci') },
  @{ n = 'npm run typecheck'; f = $npm; a = @('run', 'typecheck') },
  @{ n = 'npm run contract'; f = $npm; a = @('run', 'contract') },
  @{ n = 'SessionStart hook'; f = $bash; a = @('-c', '"$CLAUDE_PROJECT_DIR"/.claude/hooks/session-start-sync.sh') },
  @{ n = 'git status'; f = $git; a = @('status') },
  @{ n = 'git fetch'; f = $git; a = @('fetch', '--prune', 'origin') },
  @{ n = 'npm test'; f = $npm; a = @('test', '--', '--reporter=default'); ci = $true }
)
$out = @()
foreach ($r in $runs) {
  if ($r.ci) { $env:CI = '1' } else { Remove-Item env:CI -ErrorAction SilentlyContinue }
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $p = Start-Process -FilePath $r.f -ArgumentList $r.a -WorkingDirectory $Repo -NoNewWindow -PassThru -RedirectStandardOutput "$Dir\$($r.n -replace '\W','_').out" -RedirectStandardError "$Dir\$($r.n -replace '\W','_').err"
  $null = $p.Handle; $p.WaitForExit()
  $out += [pscustomobject]@{ workflow = $r.n; pid = $p.Id; exit = $p.ExitCode; s = [math]::Round($sw.Elapsed.TotalSeconds, 2) }
}
$out | Export-Csv -NoTypeInformation "$Dir\roots.csv"
$out | Format-Table -AutoSize | Out-String
