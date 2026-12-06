---
type: regex
target: {source: file, path: mymod_tests/tests.xml}
pattern: '<test\b(?=[^>]*\bcue="md\.MyMod_Tests\.Test_Patrol_Returns")[^>]*>(?:(?!</test>)[\s\S])*<param\b(?=[^>]*\bname="ships")(?=[^>]*\bvalue="4")'
---

The entry passes the patrol size the cue reads, `$ships`, as a param.
