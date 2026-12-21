# Unelevated: turn the trace into process counts per workflow, by descent from each root PID.
param([string]$Dir = 'X:\temp\claude\s\694590381006\scratchpad\procs')
if (-not (Test-Path "$Dir\procs.xml")) { tracerpt "$Dir\procs.etl" -o "$Dir\procs.xml" -of XML -y | Out-Null }
[xml]$x = Get-Content "$Dir\procs.xml" -Raw
$ev = foreach ($e in $x.Events.Event) {
  if ($e.System.EventID -ne '1') { continue }
  $d = @{}; foreach ($i in $e.EventData.Data) { $d[$i.Name] = $i.'#text' }
  [pscustomobject]@{ pid = [int]$d.ProcessID; ppid = [int]$d.ParentProcessID; image = [IO.Path]::GetFileName($d.ImageName); t = $e.System.TimeCreated.SystemTime }
}
"process starts in trace: $(@($ev).Count)"
$roots = Import-Csv "$Dir\roots.csv"
$byParent = $ev | Group-Object ppid -AsHashTable -AsString
foreach ($r in $roots) {
  $seen = @(); $queue = [Collections.Generic.Queue[int]]::new(); $queue.Enqueue([int]$r.pid)
  $self = $ev | Where-Object { $_.pid -eq [int]$r.pid } | Select-Object -First 1
  if ($self) { $seen += $self; $start = [datetime]$self.t } else { "no start event for $($r.workflow)"; continue }
  $end = $start.AddSeconds([double]$r.s + 1)
  while ($queue.Count) {
    $p = $queue.Dequeue()
    foreach ($c in @($byParent["$p"])) { if ($c -and ([datetime]$c.t) -ge $start -and ([datetime]$c.t) -le $end -and -not ($seen | Where-Object { $_.pid -eq $c.pid -and $_.t -eq $c.t })) { $seen += $c; $queue.Enqueue($c.pid) } }
  }
  $counts = $seen | Group-Object image | Sort-Object Count -Descending | ForEach-Object { "$($_.Name)=$($_.Count)" }
  '{0,-20} total={1,5}  {2}' -f $r.workflow, $seen.Count, ($counts -join ' ')
}
