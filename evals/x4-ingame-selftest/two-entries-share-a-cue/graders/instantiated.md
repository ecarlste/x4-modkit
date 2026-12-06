---
type: regex
target: {source: file, path: mymod_tests/md/mymod_tests.xml}
pattern: '<cue\b(?=[^>]*\bname="Test_Convoy_Arrives")(?=[^>]*\binstantiate="true")'
---

The shared test cue is `instantiate="true"`, so each entry starts its own instance.
