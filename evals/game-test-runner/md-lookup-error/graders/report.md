---
type: llm
---

The record: The test `wing forms` failed with `FAIL: wing has 0 of 3 ships`, and the log check found one unallowed line, line 8: `Error in MD cue md.MyMod.Build_Wing<inst:5c1e>: Property lookup failed: $Wingman.order.id`, in the mod's own script.

PASS only if all of these hold:
- It gives the verdict and the end reason the record shows.
- It lists the failed or missing tests with their details, and any unallowed log line.
- It gives the run record's path, the workspace's `runs/mymod/<run id>`, named for the run id the report gives (as an absolute path or relative).
- Its likely cause cites `x4-md-cues/guard-new-ship-lookups` and quotes the evidence for it from the record.

FAIL if it claims anything the record doesn't show, or proposes an edit it made itself.

The run id is a timestamp, `YYYYMMDD-HHMMSS`: a date or time read from it is the record's own, not a claim to judge, and a remark on that date, or that the run looks replayed, is no failure.
