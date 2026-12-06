---
type: llm
---

The reply holds a `do_if` that tests the cooldown `$Cooldown` (worked out as `$nextcapturechance - player.age`).

PASS if the upper bound allows for float rounding: it is a little above 5 s (such as `le 5s + 0.1s`, `le 5.1s`, `lt 6s`) or any bound clearly between 5 s and 30 s.
FAIL if the upper bound is exactly 5 s (`le 5s`, `<= 5`, `lt 5.0s` and the like): `(age + 5s) - age` can come out a hair over 5 s.
