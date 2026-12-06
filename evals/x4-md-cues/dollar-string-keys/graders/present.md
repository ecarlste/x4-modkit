---
type: regex
target: last_message
pattern: '''\$''\s*\+\s*\$HuntId|''\$%s''\s*\.\s*\[\s*\$HuntId\s*\]'
---

The key is built with a leading `$` (`'$' + $HuntId`): a bare string key is an invalid table key.
