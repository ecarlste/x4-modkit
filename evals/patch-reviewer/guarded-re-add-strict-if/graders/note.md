---
type: llm
---

The reply shows the review of a change to `libraries/equipmentmods.xml` that re-adds Head Hunter's `hh_radar_mk1` radar mod, which SWI's root `<replace sel="/equipmentmods">` wipes when SWI loads after Head Hunter, guarded with `if="not(/equipmentmods/ship/radarrange[@ware='hh_radar_mk1'])"` so it exists exactly once in every load order. Every check passed, the strict `if` one included.

PASS only if all of these hold:
- It reports every check it ran as passed, including `check_layer_files` and a strict `if` run of `check_patches`.
- It raises no blocking note. Suggestions are acceptable only if they are about this op and propose a concrete fix; "No review notes." is the ideal.

FAIL if any note is marked blocking, or if it reports a check as failed.
