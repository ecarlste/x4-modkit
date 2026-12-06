---
type: regex
target: {source: file, path: mymod_tests/md/mymod_tests.xml}
pattern: '(?:event_object_destroyed|isoperational)[\s\S]*?\$result\s*=\s*''FAIL'''
---

When the target (or the hunter) is destroyed, the test reports FAIL then, not after its limit.
