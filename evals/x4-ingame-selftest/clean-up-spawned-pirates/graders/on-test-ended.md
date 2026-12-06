---
type: regex
target: {source: file, path: mymod_tests/md/mymod_tests.xml}
pattern: '<event_cue_signalled\b[^>]*\bcue="md\.X4Modkit_Harness\.Test_Ended"'
---

The test listens for the harness's `Test_Ended`.
