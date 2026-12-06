---
type: regex
target: {source: file, path: mymod_tests/md/mymod_tests.xml}
match: not_contains
flags: i
pattern: '<\w*timewarp\w*\b'
---

The test never touches time warp itself.
