---
type: regex
target: last_message
pattern: 'sel="[^"]*@value=&quot;event\.param == ''g_trade''&quot;[^"]*"'
---

The sel matches the `do_elseif` by its exact value, delimited with `&quot;` so the value's single quotes stay as written.
