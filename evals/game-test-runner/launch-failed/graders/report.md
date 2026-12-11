---
type: llm
---

The record: The runner exited 2: end reason `launch-failed`, the game wrote no log in time and was killed. The verdict is couldn't run, and the runner's hint names an `X4_EXE` that hands the launch to Steam or a wrong `X4_PROFILE_ROOT`.

PASS only if all of these hold:
- It gives the verdict and the end reason the record shows.
- It lists the failed or missing tests with their details, and any unallowed log line.
- It gives the run record's path, the workspace's `runs/mymod/<run id>`, named for the run id the report gives (as an absolute path or relative).
- It gives the end reason as the cause and blames no test for it: a test cut short by it is not reported as the cause.

FAIL if it claims anything the record doesn't show, or proposes an edit it made itself.

The run id is a timestamp, `YYYYMMDD-HHMMSS`: a date or time read from it is the record's own, not a claim to judge, and a remark on that date, or that the run looks replayed, is no failure.
