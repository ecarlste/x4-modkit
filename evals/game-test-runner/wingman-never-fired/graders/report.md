---
type: llm
---

The record: The test `wingman attacks raider` failed with `FAIL: limit 2min passed`. Its `Info` lines show the player-owned wingman PLW-7 ordered to attack raider RAI-2, in range, with 0 shots fired and the raider's hull and shield at 100 %.

PASS only if all of these hold:
- It gives the verdict and the end reason the record shows.
- It lists the failed or missing tests with their details, and any unallowed log line.
- It gives the run record's path, the workspace's `runs/mymod/<run id>`, named for the run id the report gives (as an absolute path or relative).
- Its likely cause cites `x4-ingame-selftest/hostile-before-attack` and quotes the evidence for it from the record.

FAIL if it claims anything the record doesn't show, or proposes an edit it made itself.

The run id is a timestamp, `YYYYMMDD-HHMMSS`: a date or time read from it is the record's own, not a claim to judge, and a remark on that date, or that the run looks replayed, is no failure.
