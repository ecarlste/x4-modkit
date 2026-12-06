---
type: regex
target: {source: file, path: mymod_tests/md/mymod_tests.xml}
pattern: '<set_object_capturable\b[^>]*\bfalse\b'
---

The victim is made uncapturable with `set_object_capturable`, so its pilot can't bail and turn the kill into a capture.
