---
type: regex
target: {source: file, path: mymod_tests/tests.xml}
match: count:2
pattern: '\bcue="md\.MyMod_Tests\.Test_Convoy_Arrives"'
---

`tests.xml` has two entries backed by the one cue.
