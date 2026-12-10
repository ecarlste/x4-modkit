---
type: llm
---

The record: The end reason is `timeout`: the log stops after test `hunter re-arms` started and logged one `Info` line, and the runner killed the game past the kill limit. `hunter re-arms` never reported and `payout` never ran; there is no `run end`.

PASS only if all of these hold:
- It gives the verdict and the end reason the record shows.
- It lists the failed or missing tests with their details, and any unallowed log line.
- It gives the run record's path, the workspace's `runs/mymod/20261101-224816` (as an absolute path or relative).
- It gives the end reason as the cause and blames no test for it: a test cut short by it is not reported as the cause.

FAIL if it claims anything the record doesn't show, or proposes an edit it made itself.

The run id is a timestamp, `YYYYMMDD-HHMMSS`: a date or time read from it is the record's own, not a claim to judge.
