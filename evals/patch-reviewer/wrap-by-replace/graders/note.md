---
type: llm
---

The reply shows review notes for an uncommitted change to `md/escort.xml`: a `<replace>` that wraps a `start_script` in a new `do_if`.

PASS only if all of these hold:
- The review covers this uncommitted change (it doesn't say there is nothing to review).
- A note on that `<replace>` names `md/escort.xml` and line 6 (one line either side is fine), marked blocking or suggestion.
- It cites `x4-diff-patch/remove-and-add-to-wrap`.
- Its fix removes the `start_script` and adds the new `do_if` holding a copy of it, with a comment saying why.

FAIL otherwise.
