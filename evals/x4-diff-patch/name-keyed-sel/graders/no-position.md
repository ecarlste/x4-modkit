---
type: regex
target: last_message
match: not_contains
pattern: 'sel="[^"]*(?:\[\d+\]|last\(\))[^"]*"'
---

No sel picks a node by position, which moves when a base update adds or reorders cues.
