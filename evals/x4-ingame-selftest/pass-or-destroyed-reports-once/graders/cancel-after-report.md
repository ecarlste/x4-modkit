---
type: regex
target: {source: file, path: mymod_tests/md/mymod_tests.xml}
pattern: '<actions>(?:(?!</actions>)[\s\S])*(?:X4Modkit_Harness\.Report(?:(?!</actions>)[\s\S])*<cancel_cue\b|<cancel_cue\b(?:(?!</actions>)[\s\S])*X4Modkit_Harness\.Report)'
---

A cue that reports also cancels what could report again, so the test reports once.
