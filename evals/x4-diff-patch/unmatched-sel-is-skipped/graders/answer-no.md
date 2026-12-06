---
type: regex
target: last_message
pattern: '^\W*No\b'
---

The answer is No: a sel that matches nothing is skipped, and an `add` that misses logs nothing.
