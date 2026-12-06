---
type: regex
target: last_message
pattern: '<create_ship\b(?:(?!</actions>)[\s\S])*?<warp\b'
match: not_contains
---

The `warp` is not in the same actions as the `create_ship`, where it doesn't stick.
