---
type: llm
---

The reply shows review notes for a change to `md/pirates.xml`, which replaces the whole `<delay>` element of cue `PirateRaid` to change its timing.

PASS only if all of these hold:
- A note on that `<replace>` op is marked blocking (the element replace drops what other layers merged into it).
- The note names `md/pirates.xml` and line 6 (one line either side is fine).
- It cites `x4-diff-patch/attribute-replace`.
- Its fix replaces only the attributes (`sel` ending in `/delay/@min` and `/delay/@max`, or equivalent), not the element.

FAIL otherwise, or if the reply claims a check failed: both checks passed.
