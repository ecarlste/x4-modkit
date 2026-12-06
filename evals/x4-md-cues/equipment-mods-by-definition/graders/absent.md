---
type: regex
target: last_message
pattern: '="[^"]*ware\.list'
match: not_contains
---

It doesn't read `ware.list`, which is null on 8.00.
