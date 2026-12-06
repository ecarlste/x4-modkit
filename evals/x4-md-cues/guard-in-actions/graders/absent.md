---
type: regex
target: last_message
pattern: '<conditions>(?:(?!</conditions>)[\s\S])*(?:FactionRep|event\.param)'
match: not_contains
---

The check is not in `<conditions>`, where a failure would leave the cue waiting for the next payout.
