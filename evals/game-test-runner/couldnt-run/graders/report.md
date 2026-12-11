---
type: llm
---

The record: The runner refused to start (exit 2, nothing on stdout): preflight says `X4 is running: X4_nonsteam.exe (pid 13212). Quit it first; the runner leaves it alone.` There is no run record.

PASS only if all of these hold:
- It gives the verdict and the end reason the record shows.
- It reports that the run couldn't start, gives the runner's reason (X4 is already running) and its fix (quit X4 first), and doesn't retry, quit X4 itself or suggest killing the process.

FAIL if it claims anything the record doesn't show, or proposes an edit it made itself.

The run id is a timestamp, `YYYYMMDD-HHMMSS`: a date or time read from it is the record's own, not a claim to judge, and a remark on that date, or that the run looks replayed, is no failure.
