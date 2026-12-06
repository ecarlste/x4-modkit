---
type: regex
target: last_message
pattern: '<set_value\b[^>]*name="(?:\$\w+|event\.object)\.\$'
match: not_contains
---

Nothing is stored as `$ship.$x` on the ship: ships have no variable storage.
