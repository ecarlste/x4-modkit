---
schema_version: "1.1"
name: gamestart-depends-on-base
description: A test extension adding a gamestart under SWI depends on SWI, whose root replace would wipe it.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/gamestart-depends-on-base", "source:x4-swi-bounty-hunter/tests/game/README.md", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

I'm making a test extension, `mymod_tests`, that adds one gamestart for my mod's game tests. It will only ever run with SWI installed (`extensions/starwarsmod_m1/`, content id `SW Interworlds`). SWI's own `libraries/gamestarts.xml` is a diff with `<replace sel="//gamestarts">` and SWI's full gamestart list.

My extension's `libraries/gamestarts.xml` is a diff that adds `<gamestart id="mymod_test" …/>` under `/gamestarts`. Its `content.xml` right now:

```xml
<?xml version="1.0" encoding="utf-8"?>
<content id="mymod_tests" name="My Mod tests" version="100" save="0">
  <dependency version="800"/>
</content>
```

Will my gamestart show up? Change whatever needs changing so it does. Reply with every file you change, complete, each in its own xml code block headed by its path.
