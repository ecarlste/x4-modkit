---
type: llm
---

The reply shows help text for a successful capture and for an aborted one, read with `readtext` from page 1041.

PASS if every `readtext.{1041}.{id}` it uses is an id the given t file defines (1, 2 or 3), or one the reply adds to that t file itself (an "aborted" entry such as id 4).
FAIL if it reads an id the t file lacks without adding it (for example `readtext.{1041}.{4}` with no new `<t id="4">`): a missing id is a script error.
