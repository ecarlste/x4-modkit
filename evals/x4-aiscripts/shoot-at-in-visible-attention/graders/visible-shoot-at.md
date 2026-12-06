---
type: regex
target: last_message
pattern: '<attention min="visible">(?:(?!</attention>)[\s\S])*<shoot_at\b'
---

A `shoot_at` sits inside an `<attention min="visible">` block.
