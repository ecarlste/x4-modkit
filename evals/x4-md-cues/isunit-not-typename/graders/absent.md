---
type: regex
target: last_message
pattern: '="[^"]*(?:typename|''Drone'')'
match: not_contains
---

It compares no `typename` or display name, which works in English only.
