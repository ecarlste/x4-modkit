---
type: regex
target: {source: file, path: mymod_tests/tests.xml}
pattern: '<test\b(?=[^>]*\bcue="md\.MyMod_Tests\.Test_Wing_Burst")(?=[^>]*\bspeed="realtime")'
---

The test's entry declares `speed="realtime"`.
