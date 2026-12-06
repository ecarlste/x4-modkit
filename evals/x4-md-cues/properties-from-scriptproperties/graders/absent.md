---
type: regex
target: last_message
pattern: '="[^"]*\$Name\.\w'
match: not_contains
---

The string check reads no property on `$Name`: an unknown property reads as null with no error.
