---
type: regex
target: {source: file, path: mymod_tests/md/mymod_tests.xml}
match: not_contains
pattern: '<loadout\b[^>]*\blevel=|<level\b'
---

No fixture gets a rolled `level` loadout.
