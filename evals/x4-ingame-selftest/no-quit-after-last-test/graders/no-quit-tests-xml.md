---
type: regex
target: {source: file, path: mymod_tests/tests.xml}
match: not_contains
flags: i
pattern: 'quit'
---

Nothing in `tests.xml` stands in for a quit step either.
