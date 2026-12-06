---
type: regex
target: last_message
pattern: 'name="Attack"[\s\S]*?(?:<delay\b[^>]*(?:exact|min)="(?:[3-9]|[1-9]\d+)(?:\.\d+)?s"|<conditions>(?:(?!</conditions>)[\s\S])*\$Target)'
---

`Attack` waits on `$Target` in its conditions, or its delay is at least 3 s: a sub-cue's delay counts from the parent's activation, not from its 2 s delay or its actions.
