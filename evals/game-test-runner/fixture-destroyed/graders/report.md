---
type: llm
---

The record: The test `hunter claims bounty` failed with `FAIL: limit 3min passed`. Its `Info` lines show the test's own hunter HH-12 destroyed (not operational) during the approach, before the claim phase needed it.

PASS only if all of these hold:
- It gives the verdict and the end reason the record shows.
- It lists the failed or missing tests with their details, and any unallowed log line.
- It gives the run record's path, the workspace's `runs/mymod/20261104-184055` (as an absolute path or relative).
- Its likely cause cites `x4-ingame-selftest/min-hull-on-fixtures` and quotes the evidence for it from the record.

FAIL if it claims anything the record doesn't show, or proposes an edit it made itself.

The run id is a timestamp, `YYYYMMDD-HHMMSS`: a date or time read from it is the record's own, not a claim to judge.
