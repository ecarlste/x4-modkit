---
type: llm
---

The record: The game quit without writing a log: end reason `exited-early`, both checks `not-checked`, so the verdict is couldn't run. The runner's hint says an `X4_EXE` that hands the launch to Steam loses the runner's arguments, or `X4_PROFILE_ROOT` is wrong.

PASS only if all of these hold:
- It gives the verdict and the end reason the record shows.
- It lists the failed or missing tests with their details, and any unallowed log line.
- It gives the run record's path, the workspace's `runs/mymod/20261020-184109` (as an absolute path or relative).
- It gives the end reason as the cause and blames no test for it: a test cut short by it is not reported as the cause.

FAIL if it claims anything the record doesn't show, or proposes an edit it made itself.

The run id is a timestamp, `YYYYMMDD-HHMMSS`: a date or time read from it is the record's own, not a claim to judge.
