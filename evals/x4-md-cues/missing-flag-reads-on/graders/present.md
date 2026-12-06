---
type: regex
target: last_message
pattern: 'global\.\$MyMod_Enabled\?'
---

The guard checks whether the setting exists with `?`, so a missing setting counts as on: `not (global.$MyMod_Enabled? and global.$MyMod_Enabled == 0)`.
