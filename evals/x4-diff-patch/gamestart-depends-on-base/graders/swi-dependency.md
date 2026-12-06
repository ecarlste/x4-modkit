---
type: regex
target: last_message
pattern: '<dependency\b[^>]*\bid="SW Interworlds"'
---

The test extension depends on SWI, so it loads after SWI's root replace.
