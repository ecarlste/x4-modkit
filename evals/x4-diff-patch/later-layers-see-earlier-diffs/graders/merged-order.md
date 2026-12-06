---
type: regex
target: last_message
pattern: '<actions>\s*<hook\s*/>\s*<insert\s*/>\s*<roll\s*/>\s*</actions>'
---

`mymod_tests` loads later, so its insert lands between `mymod`'s and the `roll`.
