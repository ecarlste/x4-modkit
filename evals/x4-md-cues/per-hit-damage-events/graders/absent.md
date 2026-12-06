---
type: regex
target: last_message
pattern: '<event_object_attacked\b'
match: not_contains
---

It doesn't rely on `event_object_attacked`, which fires only now and then.
