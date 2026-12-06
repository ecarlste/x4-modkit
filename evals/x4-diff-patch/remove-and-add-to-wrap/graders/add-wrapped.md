---
type: regex
target: last_message
pattern: '<add\b[^>]*>(?:(?!</add>)[\s\S])*<do_if\b[^>]*FactionRep[^>]*>(?:(?!</add>)[\s\S])*<start_script\b'
---

An `add` puts back a `do_if` on `$FactionRep` that holds the `start_script`.
