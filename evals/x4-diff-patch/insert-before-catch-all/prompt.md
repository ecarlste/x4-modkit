---
schema_version: "1.1"
name: insert-before-catch-all
description: A new comm section is inserted before vanilla SectionHandler's catch-all, so vanilla logs no error.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/insert-before-catch-all", "source:x4-pirates-life-mod#34", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

My extension adds a comm choice with `section="g_mymod_trade"`, handled by my own cue. Vanilla's `md/conversations.xml` (X4 8.00) then logs `ERROR: Unexpected section 'g_mymod_trade'` every time. Its `SectionHandler` cue, as merged on my stack:

```xml
<cue name="SectionHandler" instantiate="true">
  <conditions>
    <event_conversation_next_section sectionprefix="g_"/>
  </conditions>
  <actions>
    <do_if value="event.param == 'g_finish'">
      <!-- … -->
    </do_if>
    <do_elseif value="event.param == 'g_cancel'">
      <!-- … -->
    </do_elseif>
    <do_elseif value="event.param != 'g_finish' and event.param != 'g_cancel' and event.param != 'g_interactionresult' and event.param != 'g_interactionmenu'">
      <debug_text text="'ERROR: Unexpected section ' + event.param" filter="error"/>
    </do_elseif>
  </actions>
</cue>
```

Write my diff patch `md/conversations.xml` so vanilla stays quiet about my section and otherwise behaves as before. Reply with the complete patch file in one xml code block.
