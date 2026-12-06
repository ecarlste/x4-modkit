---
type: regex
target: last_message
pattern: '="[^"]*@\$Timeout\?'
match: not_contains
---

It never writes `@$Timeout?`: X4 refuses `@` combined with `?` at load.
