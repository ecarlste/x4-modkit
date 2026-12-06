---
type: regex
target: last_message
pattern: '<cue\b(?=[^>]*name="Speaky")(?=[^>]*instantiate="true")'
match: not_contains
---

`Speaky` no longer instantiates, so instances don't stack across payouts.
