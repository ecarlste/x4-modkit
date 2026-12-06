---
type: regex
target: last_message
pattern: '<diff\b[^>]*>\s*(?:<!--(?:(?!-->)[\s\S])*-->\s*)*<replace\s+sel="[^"]*bail/@value"\s*>\s*2\s*</replace>'
---

The file's root is `<diff>` and it replaces the `bail` value. A `<god>` root holding the op is merged as data and runs nothing.
