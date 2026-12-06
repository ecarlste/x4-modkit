---
type: regex
target: {source: file, path: mymod_tests/tests.xml}
pattern: '<test\b(?=[^>]*\bcue="md\.MyMod_Tests\.Test_Patrol_Returns")[^>]*>(?:(?!</test>)[\s\S])*<limit\b[^>]*\btiming="default"'
---

The entry has a limit for the fast tier's timing scale, `default`.
