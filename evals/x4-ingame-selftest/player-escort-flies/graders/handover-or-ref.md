---
type: regex
target: {source: file, path: mymod_tests/md/mymod_tests.xml}
pattern: '<set_owner\b[^>]*\bfaction="faction\.player"|<loadout\b[^>]*\bref='
---

The ship is spawned for another faction and handed to the player with `set_owner`, or gets a `<loadout ref>`, so it has engines.
