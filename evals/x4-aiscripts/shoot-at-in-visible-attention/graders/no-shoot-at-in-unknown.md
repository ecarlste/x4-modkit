---
type: regex
target: last_message
match: not_contains
pattern: '<attention min="unknown">(?:(?!</attention>)[\s\S])*<shoot_at\b'
---

No `shoot_at` sits inside an `<attention min="unknown">` block, where it makes the script fail to load.
