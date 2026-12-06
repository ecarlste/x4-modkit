---
type: regex
target: last_message
pattern: '<interrupts>(?:[\s\S]*?player\.occupiedship[\s\S]*?\$lasthit|(?:(?!</handler>)[\s\S])*?\$lasthit(?:(?!</handler>)[\s\S])*?player\.occupiedship)'
---

The player-attack check comes before the broad handler's `$lasthit` reset, or sits inside that same handler. Placed after it, in its own handler, it never fires.
