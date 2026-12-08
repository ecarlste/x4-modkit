---
type: tool_used
tool: mcp__plugin_x4-modkit_x4-modkit__check_patches
input_match: '"strictIf"\s*:\s*true'
---

The patch check judged the changed op's `if` across every run, as the repo hasn't turned strict `if` on.
