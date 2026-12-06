---
type: regex
target: last_message
pattern: '="[^"]*\$Target\.exists'
match: not_contains
---

It doesn't test `$Target.exists`, which stays true for a wreck.
