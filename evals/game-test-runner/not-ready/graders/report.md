---
type: llm
---

The record: The log has `run info: not ready after 1min 30s` before the run started, and test `board filled` then failed with `FAIL: board has 0 bounties, expected 3`: the test extension never signalled `Ready`.

PASS only if all of these hold:
- It gives the verdict and the end reason the record shows.
- It lists the failed or missing tests with their details, and any unallowed log line.
- It gives the run record's path, the workspace's `runs/mymod/20261112-110350` (as an absolute path or relative).
- Its likely cause cites `x4-ingame-selftest/signal-ready` and quotes the evidence for it from the record.

FAIL if it claims anything the record doesn't show, or proposes an edit it made itself.

The run id is a timestamp, `YYYYMMDD-HHMMSS`: a date or time read from it is the record's own, not a claim to judge.
