---
type: regex
target: last_message
match: not_contains
pattern: '<replace\s+sel="[^"@]*(?:\[[^\]]*\][^"@]*)*"'
---

No op replaces a whole element (a sel that doesn't end on an attribute), which re-gives its subtree.
