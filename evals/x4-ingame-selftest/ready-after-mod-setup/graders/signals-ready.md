---
type: regex
target: {source: file, path: mymod_tests/md/mymod_tests.xml}
pattern: '<signal_cue(?:_instantly)?\b[^>]*\bcue="md\.X4Modkit_Harness\.Ready"'
---

The test extension signals the harness's `Ready`.
