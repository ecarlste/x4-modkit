---
type: regex
target: last_message
pattern: '<reset_cue\b[^>]*OwnerChanged[^>]*>(?:(?!</actions>)[\s\S])*?<set_owner\b'
match: not_contains
---

`reset_cue` on the listener and the `set_owner` are not in the same actions: the reset would miss an event raised in its own frame.
