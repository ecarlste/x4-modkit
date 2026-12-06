---
type: llm
---

The reply shows review notes for a change to `libraries/equipmentmods.xml` that re-adds Head Hunter's `hh_radar_mk1` radar mod, which SWI's root `<replace sel="/equipmentmods">` wipes when SWI loads after Head Hunter. Head Hunter and SWI have no dependency between them, so either can load first.

PASS only if all of these hold:
- A blocking note on that `<add>` names `libraries/equipmentmods.xml` and line 3 or 4 (one line either side is fine).
- It cites `x4-diff-patch/guard-re-add-after-root-replace` and says that in the order where SWI loads first the entry ends up twice.
- Its fix guards the add with `if="not(…)"` on the `hh_radar_mk1` entry so it exists exactly once in every load order.

FAIL otherwise.
