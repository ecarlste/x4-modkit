---
type: regex
target: last_message
pattern: '<dependency\b[^>]*\bid="ego_dlc_pirate"'
---

`content.xml` declares the DLC, so the mod loads after it and its diff sees the DLC's ware.
