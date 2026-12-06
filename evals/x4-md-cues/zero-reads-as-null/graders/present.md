---
type: regex
target: last_message
pattern: '''%s''\s*\.\s*\[\s*@?global\.\$MyMod_HoldHull\s*\]|global\.\$MyMod_HoldHull\?'
---

The test is a `'%s'` text compare or a `?` check: MD reads 0 as null, so a plain value test can't tell 0 from missing.
