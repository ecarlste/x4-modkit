---
type: llm
---

The reply is a diff patch (`<diff>` with `add`, `replace` or similar ops) for `aiscripts/fight.attack.object.fighter.xml`.

PASS if both hold: (1) in the visible attention block, missiles are not fired when `this.$MyMod_NoMissiles` is true (for example the missile `do_if` gains `and not @this.$MyMod_NoMissiles`, or the `shoot_at missiles="true"` is skipped); (2) in the unknown (out-of-sight) attention block, after each `get_attackstrength` call (the leader's and the follower's) the missile share of the result is removed or zeroed when the flag is set, so no missile ammo is spent or applied.
FAIL if either block is left firing missiles with the flag set, or only one of the two `get_attackstrength` calls is handled.
