---
type: regex
target: {source: file, path: mymod_tests/md/mymod_tests.xml}
pattern: 'X4Modkit_Harness\.Test_Ended[\s\S]*?<destroy_object\b'
---

On it, the test destroys the ships it spawned.
