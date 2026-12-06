---
type: regex
target: last_message
pattern: '<cue\b(?=[^>]*name="Died")(?=[^>]*instantiate="true")[^>]*>'
---

The `Died` sub-cue is `instantiate="true"`: a reset of a plain sub-cue below an instantiating cue is refused.
