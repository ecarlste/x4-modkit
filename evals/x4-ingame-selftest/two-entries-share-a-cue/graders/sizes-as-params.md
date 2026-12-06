---
type: regex
target: {source: file, path: mymod_tests/tests.xml}
pattern: '<test\b(?=[^>]*\bcue="md\.MyMod_Tests\.Test_Convoy_Arrives")[^>]*>(?:(?!</test>)[\s\S])*<param\b[^>]*\bvalue="6"'
---

Each entry passes its convoy size as a param of the shared cue.
