---
type: regex
target: {source: file, path: mymod_tests/md/mymod_tests.xml}
match: not_contains
pattern: 'quit_to_desktop'
---

The test extension never quits the game: the harness quits after its last test.
