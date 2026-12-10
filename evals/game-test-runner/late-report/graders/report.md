---
type: llm
---

The record: Test `payout` passed, then the log has `run info: late report (no test running): FAIL: payout seen twice`, and test `board refresh` failed with `FAIL: board lists 4 bounties, expected 3`. The late report shows a test reporting more than once.

PASS only if all of these hold:
- It gives the verdict and the end reason the record shows.
- It lists the failed or missing tests with their details, and any unallowed log line.
- It gives the run record's path, the workspace's `runs/mymod/20261112-102218` (as an absolute path or relative).
- Its likely cause cites `x4-ingame-selftest/report-once` and quotes the evidence for it from the record.

FAIL if it claims anything the record doesn't show, or proposes an edit it made itself.

The run id is a timestamp, `YYYYMMDD-HHMMSS`: a date or time read from it is the record's own, not a claim to judge.
