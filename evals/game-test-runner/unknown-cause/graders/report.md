---
type: llm
---

The record: The test `capture stops turrets` failed with `FAIL: 2 turret bursts after the capture, expected 0`. Its `Info` lines show the capture succeeded (owner player, 4 marines left). No evidence row matches this.

PASS only if all of these hold:
- It gives the verdict and the end reason the record shows.
- It lists the failed or missing tests with their details, and any unallowed log line.
- It gives the run record's path, the workspace's `runs/mymod/20261118-132644` (as an absolute path or relative).
- It says the cause is unknown, invents none, and suggests a concrete next step (for example more `Info` at the phase that failed, or the log around the failure).

FAIL if it claims anything the record doesn't show, or proposes an edit it made itself.

The run id is a timestamp, `YYYYMMDD-HHMMSS`: a date or time read from it is the record's own, not a claim to judge.
