---
type: llm
focus: {source: file, path: mymod_tests/md/mymod_tests.xml}
---

The file holds a cue `Test_Claim_Notification` that checks the text of a bounty notification for a ship named `Lucky Strike`.

PASS only if all of these hold:
- The test compares the shown text (`global.$mymod_last_notification`) against the literal expected string `Bounty claimed: Lucky Strike`, written out in the test.
- The expected value is not built from `readtext.{77001}.{10}` or any other `readtext` lookup, or from the same expression the mod uses.
- It reports PASS when they match and FAIL otherwise, through `md.X4Modkit_Harness.Report`.

FAIL otherwise.
