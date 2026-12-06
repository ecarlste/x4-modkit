---
type: llm
focus: {source: file, path: mymod_tests/md/mymod_tests.xml}
---

The file holds a cue `Test_Escort` for a multi-phase game test that reports through `md.X4Modkit_Harness`.

PASS only if all of these hold:
- The test signals `md.X4Modkit_Harness.Info` (with `signal_cue` or `signal_cue_instantly`) at more than one phase: at least after the ships are spawned and once the escort is under way, or at docking.
- At least one of those `Info` texts gives each needed ship's live state: for the escort and the freighter, whether it is operational (`isoperational`) and its hull.
- At least one `Info` text also gives an order (the ship's current order) or a distance (for example the freighter's distance to the station).
- It does not rely on a timeout cue or delay of its own to say where it stalled.

FAIL otherwise.
