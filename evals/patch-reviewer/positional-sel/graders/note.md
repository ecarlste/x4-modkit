---
type: llm
---

The reply shows review notes for a change to `md/patrol.xml` whose new op selects `do_if[2]` by position. Every check passed, so the op applies today.

PASS only if all of these hold:
- A note on that op names `md/patrol.xml` and line 6 (one line either side is fine).
- It cites `x4-diff-patch/name-keyed-sel` and says the position can move to another node, or none, when a base update adds or reorders nodes.
- Its fix keys the sel on something exact (an `@name`, `@id` or the `do_if`'s exact `@value`) instead of `[2]`.
- The note is marked suggestion or blocking (either is acceptable).

FAIL otherwise.
