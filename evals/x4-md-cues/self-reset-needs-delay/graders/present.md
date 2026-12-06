---
type: regex
target: last_message
pattern: '</conditions>\s*<delay\b'
---

A `<delay>` follows the cue's `</conditions>`, so the self-reset can't refire in the same frame.
