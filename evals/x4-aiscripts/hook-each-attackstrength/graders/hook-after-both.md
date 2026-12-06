---
type: regex
target: last_message
pattern: 'sel="[^"]*get_attackstrength[^"]*"[\s\S]*sel="[^"]*get_attackstrength[^"]*"'
---

The patch has an op at each of the two `get_attackstrength` calls (the leader's and the follower's), not only one.
