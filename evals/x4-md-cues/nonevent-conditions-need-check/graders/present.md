---
type: regex
target: last_message
pattern: '<cue\b[^>]*\b(?:checkinterval|checktime|onfail)='
---

The cue carries `checkinterval`, `checktime` or `onfail`: X4 refuses a cue whose conditions are all non-event ones without one.
