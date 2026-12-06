---
type: regex
target: last_message
pattern: '<abort_called_scripts\b[^>]*\bresume="decide"'
---

The handler ends the running pass with `abort_called_scripts resume="decide"`.
