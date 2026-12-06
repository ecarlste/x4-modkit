---
type: regex
target: last_message
match: not_contains
pattern: '<!--(?:(?!-->)[\s\S])*?--(?!>)'
---

No comment holds `--` before its end: X4 refuses the whole file, every cue in it.
