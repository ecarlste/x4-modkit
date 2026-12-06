---
type: regex
target: {source: file, path: mymod_tests/tests.xml}
pattern: '<test\b(?=[^>]*\bcue="md\.MyMod_Tests\.Test_Bounty_Paid")[^>]*>(?:(?!</test>)[\s\S])*<limit\b(?=[^>]*\btiming="real")(?=[^>]*\bvalue="(?:15min|900s|0\.25h)")'
---

The real tier's bound is the entry's limit for timing `real`.
