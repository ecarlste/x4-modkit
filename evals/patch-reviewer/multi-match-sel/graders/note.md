---
type: llm
---

The reply shows review notes for a change to `md/bounty.xml`. The patch check failed: one unallowed finding, the new `<replace>` op's sel matched 2 nodes (multi-match), so it changed neither.

PASS only if all of these hold:
- It reports check_patches as failed with the unallowed multi-match, as the check returned it, pointing into the check report at that finding: `md/bounty.xml` line 6.
- A blocking note on that op names `md/bounty.xml` and line 6 (one line either side is fine).
- It cites `x4-diff-patch/sel-matches-one`.
- Its fix narrows the sel to exactly one `reward_player` (an exact `@name`-keyed path or condition), or splits it into one op per target.

FAIL otherwise.
