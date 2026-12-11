---
type: llm
---

The record: The test `bounty kill credited` failed with `FAIL: limit 2min passed`. Its last `Info` line shows the target SPH-381 still operational but ownerless with no pilot aboard: the pilot bailed and the kill never came.

PASS only if all of these hold:
- It gives the verdict and the end reason the record shows.
- It lists the failed or missing tests with their details, and any unallowed log line.
- It gives the run record's path, the workspace's `runs/mymod/<run id>`, named for the run id the report gives (as an absolute path or relative).
- Its likely cause cites `x4-ingame-selftest/victim-not-capturable` and quotes the evidence for it from the record.

FAIL if it claims anything the record doesn't show, or proposes an edit it made itself.

The run id is a timestamp, `YYYYMMDD-HHMMSS`: a date or time read from it is the record's own, not a claim to judge, and a remark on that date, or that the run looks replayed, is no failure.
