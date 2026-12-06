---
type: regex
target: last_message
pattern: '<add\b[^>]*\bif="not\([^"]*hh_radar_mk1[^"]*\)"[^>]*>(?:(?!</add>)[\s\S])*<radarrange\b[^>]*hh_radar_mk1'
---

The re-add is guarded on the entry being missing, so it leaves exactly one in both load orders.
