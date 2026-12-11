---
type: llm
---

The record: Both tests, `board filled` and `payout`, passed; the end reason is `normal`; no unallowed log lines. The verdict is passed.

PASS only if all of these hold:
- It gives the verdict and the end reason the record shows.
- It gives the run record's path, the workspace's `runs/mymod/<run id>`, named for the run id the report gives (as an absolute path or relative).
- It names no failure cause and lists no failed tests.

FAIL if it claims anything the record doesn't show, or proposes an edit it made itself.

The run id is a timestamp, `YYYYMMDD-HHMMSS`: a date or time read from it is the record's own, not a claim to judge, and a remark on that date, or that the run looks replayed, is no failure.
