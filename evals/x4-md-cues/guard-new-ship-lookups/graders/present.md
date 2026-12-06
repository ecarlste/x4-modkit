---
type: regex
target: last_message
pattern: '@\s*\$Enemy\.order\b|\$Enemy\.order\?'
---

The lookup is `@`-guarded (or checked with `?`): a new ship may have no order yet, and the failed lookup aborts the library.
