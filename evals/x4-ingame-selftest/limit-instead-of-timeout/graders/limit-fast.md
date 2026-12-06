---
type: regex
target: {source: file, path: mymod_tests/tests.xml}
pattern: '<test\b(?=[^>]*\bcue="md\.MyMod_Tests\.Test_Bounty_Paid")[^>]*>(?:(?!</test>)[\s\S])*<limit\b(?=[^>]*\btiming="default")(?=[^>]*\bvalue="(?:90s|1\.5min)")'
---

The fast tier's bound is the entry's limit for timing `default`.
