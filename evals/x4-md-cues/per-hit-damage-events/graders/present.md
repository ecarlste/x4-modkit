---
type: regex
target: last_message
pattern: 'event_object_(?:hull|shield)_damaged'
---

It listens on `event_object_hull_damaged` or `event_object_shield_damaged`, which fire per hit.
