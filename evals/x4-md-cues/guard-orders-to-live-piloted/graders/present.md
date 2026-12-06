---
type: regex
target: last_message
pattern: '(?=[\s\S]*isoperational)(?=[\s\S]*\.pilot)'
---

The order is guarded by an `isoperational` check and a pilot check.
