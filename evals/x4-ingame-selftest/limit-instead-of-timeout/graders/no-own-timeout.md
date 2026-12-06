---
type: regex
target: {source: file, path: mymod_tests/md/mymod_tests.xml}
match: not_contains
flags: i
pattern: '\b(?:90|900)\s*s\b|\b15\s*min\b|name="[^"]*timeout[^"]*"'
---

The MD has no timeout of its own: no 90 s or 15 min delay, no timeout cue.
