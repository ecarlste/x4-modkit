---
type: regex
target: {source: file, path: mymod_tests/tests.xml}
pattern: '<test\b(?=[^>]*\bcue="md\.MyMod_Tests\.Test_Patrol_Returns")(?=[^>]*\btiers="\s*(?:fast\s+full|full\s+fast)\s*")'
---

`tests.xml` has an entry backed by `Test_Patrol_Returns` in both tiers.
