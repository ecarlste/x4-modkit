---
type: regex
target: last_message
pattern: '<add\b(?=[^>]*\bpos="before")[^>]*\bsel="[^"]*SectionHandler[^"]*g_interactionmenu[^"]*"[^>]*>\s*<do_elseif\b[^>]*g_mymod_trade'
---

A `do_elseif` for the section is added just before the catch-all, selected by its exact value.
