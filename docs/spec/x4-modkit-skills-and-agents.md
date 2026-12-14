# Spec: x4-modkit plugin skills and agents

**Issue:** [Spec: x4-modkit plugin skills and agents](https://github.com/ecarlste/x4-modkit/issues/146), which parents the implementation tickets. **Map:** [Map: x4-modkit plugin skills and agents spec](https://github.com/ecarlste/x4-modkit/issues/118). Every decision below comes from a closed ticket on that map, linked where it is first used. Vocabulary follows `GLOSSARY.md`. Versioning follows [ADR 0002](../adr/0002-versioning-and-contract.md) with its plugin amendment, and the runner follows [ADR 0004](../adr/0004-game-test-runner-package-and-game-lock.md). It builds on the [core and MCP spec](x4-modkit-core-and-mcp.md).

## Problem Statement

x4-modkit 1.0 gave my four X4: Foundations mods (headhunter, bounty-hunter, ship-builder, pirates) one tested core and a read-only MCP server. The Claude Code plugin is still MCP-only, and the rest of what I set out to share is still copied, or missing, repo by repo.

- **What we learned about X4 is scattered.** 97 written-down lessons live across the four repos: headhunter's self-test lessons (on an unmerged branch), pirates' AI-script gotchas and first-run notes, bounty-hunter's research run logs, and dozens of fix commits. An agent writing an MD cue, a diff patch, a game test or an AI script relearns them by breaking the game again: a self-resetting cue that freezes X4, `@` and `?` together, a root `<replace>` that wipes an entry merged below it, a player-owned ship under SWI with no engines.
- **Nobody can tell whether teaching an agent helps.** There is no measurement of an agent with these lessons against one without them.
- **Three in-game test runners disagree.** pirates, bounty-hunter and headhunter all launch the same 8.00 NoSteam install, but they differ on the game lock (pirates owns one, headhunter borrows it by path, bounty-hunter has none), on the orchestrating side (PowerShell on Windows vs bash in WSL), on how a run ends, on the PASS/FAIL grammar and on the reports. Each has hit its own bugs: Steam dropping launch arguments, reading the log before the process has exited, an empty lock that never went stale, torn lock reads, a self-resetting cue freezing the game, the player dying and the queue rerunning, `--` in a generated XML comment.
- **Test runs are not safe for my own game.** A killed bounty-hunter run leaves its test extension installed and switched on, and it takes over the main menu of every SWI profile. pirates' deploy overwrites the playthrough's copy of the mod for good.
- **Nobody reviews a patch for what the checks can't see.** `check_patches` says whether a `sel` matches; it can't say whether an op is the right shape, whether a selector will survive the next SWI update, or whether an allowlist entry's reason explains anything.

## Solution

The `x4-modkit` Claude Code plugin grows from MCP-only into a plugin with **four skills**, **two subagents**, and a third lockstep npm package, **`x4-mod-runner`**, that makes every in-game run. It ships as a minor release, since nothing in the contract breaks.

- **Skills** teach sourced **lessons**, one `SKILL.md` each, every rule with a stable id: `x4-md-cues` (MD cues and the script expression language), `x4-diff-patch` (how an extension's files reach the game), `x4-ingame-selftest` (writing game tests against the harness extension) and `x4-aiscripts` (constructs only AI scripts have). Claude picks them up from the file being edited; users can call them as `/x4-modkit:<skill>`.
- **The patch reviewer** (`x4-modkit:patch-reviewer`) runs the patch and reference checks over a changed stack, then judges what no check can, and returns **review notes** that cite `x4-diff-patch` rules. It never edits.
- **The game-test runner** (`x4-modkit:game-test-runner`) drives `x4-mod-runner` from Bash, or explains an existing **run record**, and names a likely cause only when the record shows evidence for a rule.
- **`x4-mod-runner`** is one Node program on WSL or Windows. It takes pirates' **game lock** (adopted unchanged), **deploys** the mod, its **test extension** and the **harness extension** into the install switched off for every profile but its **test profile**, launches any **launchable install**, ends the run with an **end reason**, undoes the deploy, and leaves a run record in a machine-local **run archive**. A run never changes the **playthrough**.
- **The harness extension**, shipped by the runner, drives a test extension's **game tests** one at a time from a declared `tests.xml`, owns **test limits**, time warp and keeping the player alive, and reports in one log grammar that core judges with a new `game-tests` check.
- **Evals:** each skill and agent has a `claude plugin eval` suite of **eval cases** tagged with the rules they exercise and the real bug or run they came from, with a with-plugin vs without-plugin comparison and a pass bar. A free structural lint runs in `npm test`; paid runs happen on demand.

## User Stories

### Mod author: writing MD cues and expressions

1. As a mod author, I want Claude to load MD cue lessons whenever it edits a script under `md/`, so that it doesn't relearn them by freezing my game.
2. As a mod author, I want a self-resetting cue always written with a `<delay>` after its conditions, so that it can't refire in the same frame and freeze X4.
3. As a mod author, I want a listener reset seconds before the action it listens for, so that events raised in the same frame are not missed.
4. As a mod author, I want a sub-cue that hears more than one event inside an instantiated cue to be `instantiate="true"`, so that its `reset_cue` isn't refused.
5. As a mod author, I want sub-cue delays timed from the parent's activation, so that steps run in the order I meant.
6. As a mod author, I want a cue with only non-event conditions to carry `checkinterval`, `checktime` or `onfail`, so that it loads.
7. As a mod author, I want `@` and `?` never combined, so that the script isn't refused at load.
8. As a mod author, I want unit expressions parenthesised before a property lookup, so that formatting a value in Cr works.
9. As a mod author, I want life and death tested with `isoperational`, never `exists`, so that a wreck doesn't count as alive.
10. As a mod author, I want orders guarded against wrecks and pilotless ships, so that they don't raise script errors.
11. As a mod author, I want `readtext` lookups made only on ids that exist, so that they don't fail at run time or load.
12. As a mod author, I want every property checked against `scriptproperties.xml` for its datatype, so that an unknown one doesn't silently read as null.
13. As a mod author, I want values that can be 0 compared as text or with `?`, so that 0 isn't mistaken for a missing value.
14. As a mod author, I want per-object state kept in a global table keyed by the object, with `$`-prefixed string keys, so that storing it doesn't fail.
15. As a mod author, I want libraries called with `run_actions` declared `purpose="run_actions"`, and static cues signalled as `<cue>.static` from an instance, so that calls reach what I meant.
16. As a mod author, I want lookups on a just-spawned ship `@`-guarded, so that a missing order doesn't abort the cue.
17. As a mod author, I want time values written as times (`factor="6s"`), damage reacted to through per-hit events, and drones recognised with `isunit` rather than a display name, so that the script works in every language and every fight.
18. As a mod author, I want a guard that may fail placed in the actions, not the conditions, so that the cue doesn't wait forever.
19. As a mod author, I want rules whose truth depends on the game version to say which version they were tested on, so that I know how far to trust them on another version.

### Mod author: writing diff patches and extension files

20. As a mod author, I want Claude to load diff-patch lessons whenever it edits a diff, `content.xml` or a `t/` file, so that patches land where I meant.
21. As a mod author, I want every library patch written with a `<diff>` root, so that it isn't merged as data.
22. As a mod author, I want no `--` inside any XML comment, so that X4 doesn't refuse the whole file.
23. As a mod author, I want another extension's text overridden from my own `t/` on its page and id, and parentheses in text escaped, so that my strings show as written.
24. As a mod author, I want a patch to another extension's file placed at `extensions/<folder>/…`, so that it patches instead of loading as a new script.
25. As a mod author, I want dependencies to name content ids, including any DLC I patch and SWI when I add a gamestart, so that my mod loads after what it patches.
26. As a mod author, I want an entry that a lower layer's root `<replace>` wipes re-added with a guard, so that it exists exactly once in every load order.
27. As a mod author, I want every `sel` written to match exactly one node on the merged stack, and checked with `check_patches`, so that no op is silently skipped.
28. As a mod author, I want small ops on exact `@name`-keyed selectors, attribute replaces over element replaces, and remove + add instead of wrapping a node, so that my patches survive base updates.
29. As a mod author, I want ops on vanilla MD placed where vanilla's catch-alls won't log them as unexpected, so that the debug log stays clean.
30. As a mod author, I want shipped file names lowercase, so that loose files load.

### Mod author: writing AI scripts

31. As a mod author, I want Claude to load AI-script lessons when it edits a file under `aiscripts/`, and to refer to the MD skill for expressions, so that rules live in one place.
32. As a mod author, I want narrow interrupt handlers placed before broad ones, so that each one can fire.
33. As a mod author, I want `shoot_at` only inside a visible attention block, with firing from unknown attention moved into its own `run_script`, so that the script loads.
34. As a mod author, I want `abort_called_scripts resume=…` used to cut a called script short, so that the caller resumes at the right label.
35. As a mod author, I want order params without text declared `type="internal"`, and burst damage counted from lasers and turrets, so that orders and numbers are right.

### Mod author: writing game tests

36. As a mod author, I want Claude to load the game-test skill when it edits my test extension, so that new tests follow the harness interface.
37. As a mod author, I want every game test declared in `tests.xml` with its tiers, speed, a limit per timing scale and its params, so that the runner can read the plan before launch.
38. As a mod author, I want `tests.xml` checked against a published XSD, so that a mistake shows before the game starts.
39. As a mod author, I want each test cue `instantiate="true"`, reading its entry from `event.param`, so that several entries can share one cue and nothing resets a test cue.
40. As a mod author, I want my test extension to signal `Ready` once my mod's state exists, so that tests don't start on a half-built universe.
41. As a mod author, I want a test to report once with `Report`, and a late or second report logged but not counted, so that a result can't be overwritten.
42. As a mod author, I want `Info` at each phase with each needed ship's state, so that a limit failure says where the test stalled.
43. As a mod author, I want a test to fail at once, with the reason, when a needed fixture ship is gone, so that I don't wait out the limit.
44. As a mod author, I want each test to clean up its own fixtures on `Test_Ended`, so that one test doesn't bleed into the next.
45. As a mod author, I want tests never to toggle SETA, write their own timeout cue or quit the game, and combat tests to declare `speed="realtime"`, so that the harness alone owns time and the run's end.
46. As a mod author, I want fixture rules (credited kills, player ships via a faction owner, fixed loadouts, victims that can't be captured, a hull floor on fixtures, hostility before an attack, a marine for claims), so that tests do what they claim.
47. As a mod author, I want assertions against the literal text the player reads, so that mangled text can't pass.
48. As a mod author, I want to be taught to see a test fail without the fix, to avoid test bleed, and to judge by rates rather than single runs, so that my tests prove something.

### Mod author: running game tests

49. As a mod author, I want one command that runs a test tier in the game and gives a verdict, so that I don't keep a runner script in my repo.
50. As a mod author, I want the same runner from WSL or Windows, with no PowerShell, so that one program works on both sides.
51. As a mod author, I want to run a hand-picked selection of a tier's tests, so that I can iterate on one test; and I want such a partial run never to give the tier's verdict.
52. As a mod author, I want each test to report PASS, FAIL or SKIP with a detail, tests not selected to log `SKIP: not selected`, and a test with no limit for the tier's timing scale to skip with that reason, so that every test has one result.
53. As a mod author, I want each in-game run judged twice, by the log check against my allowlist and by the game-tests check, and to pass only when both pass, so that a script error fails a run whose tests passed.
54. As a mod author, I want a test that started but never reported, a missing run end, or fewer results than announced to fail the run, so that a crash can't look like a pass.
55. As a mod author, I want my working tree deployed as it is, with its commit, branch and dirty flag recorded, so that I can test before committing and still know what ran.
56. As a mod author, I want the harness to keep the player alive, toggle SETA by each test's speed, keep a heartbeat and quit when done, so that runs end on their own.
57. As a mod author, I want the runner to end a run by a clear end reason (normal, exited early, launch failed, timeout, player died or restarted) and kill the game only when it must, so that I know how the run ended.
58. As a mod author, I want readable progress by default, `--json` for the run record's summary, and JUnit and Markdown renderings on request, so that people, CI and agents can each read it.
59. As a mod author, I want exit codes 0 (passed), 1 (tests or log failed) and 2 (couldn't run), so that scripts can tell a failure from a setup problem.
60. As a mod author, I want `preflight` to check my setup without launching, and report the kill limit, the hold estimate and any leftover deploy, so that I can fix problems first.
61. As a mod author, I want to play a manual run in the test profile without the harness, have its log checked and kept, and attach a pass or fail to it later, so that hand tests are recorded too.
62. As a mod author, I want every in-game run to leave a run record (the whole debug log and a versioned summary) that nothing deletes automatically, so that I can go back to any run.
63. As a mod author, I want the run archive outside my repo and outside the install, grouped by mod, so that runs never get committed or shipped.
64. As a mod author, I want the runner to work with any launchable install (NoSteam, GoG, DRM-free) and pick `X4_nonsteam.exe` before `X4.exe`, so that I rarely set `X4_EXE`.
65. As a mod author, I want a Steam handover explained from how the run ended, with the fix, so that I'm not left with a silent failure.
66. As a mod author, I want the profile root found where Windows really keeps Documents, OneDrive included, so that I don't set it by hand.
67. As a mod author, I want the game version shown at preflight and kept in the run record, with no version gate, so that I can test on any version.
68. As a mod author, I want a warning when my test extension's source `content.xml` ships `enabled="true"`, so that I fix it before it hijacks a menu.

### Player: the playthrough stays mine

69. As a player, I want no run ever to launch, change or archive my playthrough, so that testing is safe on the machine I play on.
70. As a player, I want any copy of the mod or a test extension already in my install set aside before a deploy and put back after, so that a run leaves my install as it found it.
71. As a player, I want the test extension and harness forced to `enabled="0"` in the install, switched on only in the test profile, so that a leftover can't take over my main menu.
72. As a player, I want cleanup on every end reason and when I interrupt the runner, so that nothing is left behind.
73. As a player, I want a leftover deploy from a crashed runner undone by the next run, or by `x4-mod-runner clean`, so that one crash doesn't stay in my install.
74. As a player, I want the runner to delete only folders listed in its manifest that carry its marker, and report anything else, so that it never removes an extension I installed.
75. As a player, I want preflight to refuse while any X4 is running, and the runner only ever to kill the game it launched, so that it never closes my game.

### Other tools sharing an install

76. As pirates' or headhunter's own runner, I want x4-modkit's runner to use the same `game.lock` and `game.queue/` protocol unchanged, so that we never launch the game at once.
77. As a tool waiting in line, I want a hold budget that warns when a run holds the lock too long, so that I get the game soon; and as the run's owner, I want it never to refuse or split my tier.
78. As a mod author with a release tier that's long on purpose, I want to mark it `hold="long"`, so that its warnings don't train people to ignore them.
79. As a mod author, I want the measured hold in every run record, so that a slow test shows up after the fact.
80. As someone with two launchable installs, I want each to keep its own lock, so that they don't block each other.

### Claude, through the patch reviewer

81. As a mod author, I want Claude to call the patch reviewer after it changes diff patches or `x4-allowlist.json`, and before a PR, so that I get a review without asking.
82. As a mod author, I want the reviewer to review the changes since the merge-base, uncommitted ones included, or the paths I name, so that it looks at what I changed.
83. As a mod author, I want it to run `check_patches` and `check_references` over the whole stack with every allowed order, plus any extra stacks I pass, and report their verdicts as they are, so that the checks stay the authority.
84. As a mod author, I want it to judge only the changed ops and entries for intent, op shape, selector robustness against base updates, `if`/`silent` use, near-copies and allowlist entry quality, so that its notes are about my change.
85. As a mod author, I want each review note to give the file and line, blocking or suggestion, the `x4-diff-patch` rule id it rests on and a proposed fix, so that I can act on it.
86. As a mod author, I want the reviewer never to edit, never to judge MD or AI-script logic, and never to fail a check or the release gate, so that it stays advice.

### Claude, through the game-test runner subagent

87. As a mod author, I want to ask Claude to run a tier or selection and get back the verdict, failed or missing tests with details, unallowed log lines, the end reason and the record path, so that I don't read the log myself.
88. As a mod author, I want to ask Claude to explain an existing run record (a manual run, an earlier tier), so that I get the same diagnosis without a launch.
89. As a mod author, I want the likely cause to cite a rule id only when the record shows the evidence for it, and to say "unknown" with a next step otherwise, so that it never invents a cause.
90. As a mod author, I want the subagent to run in the background, call only the pinned runner, never edit my repo and never retry a run that couldn't start in a loop, so that it's safe to leave running.

### Mod repo maintainer and CI

91. As a mod repo maintainer, I want to run `npx -y x4-mod-runner@<version>` from my own pipeline, so that CI and agents use the same runner.
92. As a mod repo maintainer, I want to map my own test tiers to my pipeline's stages, so that fast tiers run on every change and full ones before a release.
93. As a mod repo maintainer, I want the runner keys in the same `x4.env` with the same precedence as the other keys, so that setup stays in one place.
94. As a mod repo maintainer, I want the runner's commands, flags, `--json` output, exit codes, the harness interface, `tests.xml` schema, log grammar and lock protocol to be contract, so that a caret range is safe.
95. As a mod repo maintainer, I want skill and agent names, and who can invoke them, to be contract, so that my repo's agent docs and permission rules don't break in a minor.

### x4-modkit maintainer

96. As the x4-modkit maintainer, I want every skill rule to carry a stable `<skill>/<slug>` id, so that review notes, the runner subagent and eval cases can cite it.
97. As the x4-modkit maintainer, I want skills to teach only sourced, mod-general lessons, with provenance kept on the eval cases, so that the skills stay short and true.
98. As the x4-modkit maintainer, I want every offline-checkable rule covered by at least one eval case tagged with its rule id and source, so that coverage is structural.
99. As the x4-modkit maintainer, I want a free structural lint in `npm test` that checks frontmatter, rule ids, sources, coverage, the runner subagent's evidence table, agent tool lists and fixture summaries, so that a broken suite fails every build.
100. As the x4-modkit maintainer, I want paid eval runs on demand, from an npm script and a manual workflow, and expected on any PR that changes a `SKILL.md` or agent prompt, so that cost stays under my control.
101. As the x4-modkit maintainer, I want a pass bar per skill and agent (with-plugin ≥ 0.8, Δ ≥ +0.2) applied by a script over the eval report, so that "the skill helps" is measured.
102. As the x4-modkit maintainer, I want a `contract/plugin.json` lockfile diffed by the existing contract gate, so that a renamed skill or agent can't ship as a minor.
103. As the x4-modkit maintainer, I want the runner tested end to end against a scripted fake game on fake installs, including lock races and every end reason, so that runner bugs are caught without X4.
104. As the x4-modkit maintainer, I want `npm run release` and the release workflow to publish three packages and bump the runner pin in the subagent prompt with the MCP pin, so that a release can't half-agree with itself.
105. As the x4-modkit maintainer, I want the repo mapping to show where the repos' runners, locks, test lists and lessons land, so that moving the repos later is a checklist.

## Implementation Decisions

### Plugin layout and naming

From [Plugin skills and subagents packaging](https://github.com/ecarlste/x4-modkit/issues/120) and the [ADR 0002 plugin amendment](../adr/0002-versioning-and-contract.md):

- Skills live at `plugin/skills/<name>/SKILL.md` and agents at `plugin/agents/<name>.md`, discovered by convention next to `.mcp.json`. The manifest doesn't list them. `claude plugin validate` runs in CI.
- Names: skills `/x4-modkit:x4-md-cues`, `/x4-modkit:x4-diff-patch`, `/x4-modkit:x4-ingame-selftest`, `/x4-modkit:x4-aiscripts`; agents `x4-modkit:patch-reviewer`, `x4-modkit:game-test-runner`. The plugin's MCP tools are `mcp__plugin_x4-modkit_x4-modkit__*`, which is the name agents use in `tools`; a plugin agent's `tools` resolves its own server's wildcard (checked on 2.1.322 in [#150](https://github.com/ecarlste/x4-modkit/issues/150)), and the bare server key `mcp__x4-modkit__*` resolves to nothing.
- Agent files name skills by their full `x4-modkit:` name: in `skills:` the bare name also preloads, but a name that doesn't resolve is dropped with only a debug-log warning. A skill's `agent:` must use the full `x4-modkit:<agent>` name: a bare name silently runs on `general-purpose`. No skill forks into an agent today.
- Plugin agents ignore `permissionMode`, `hooks` and `mcpServers`, so confinement lives in each agent's `tools` list and prompt.
- The plugin ships no hooks.

### Skills

From [Skill boundaries and content](https://github.com/ecarlste/x4-modkit/issues/124), with lesson numbers from the [lessons inventory](https://github.com/ecarlste/x4-modkit/blob/research/lessons-eval-inventory/docs/research/lessons-eval-inventory.md) ([Lessons and eval-case inventory](https://github.com/ecarlste/x4-modkit/issues/122)):

- **Skills vs MCP:** a skill holds X4 knowledge (how the engine behaves, rules, procedure). The server instructions and tool descriptions own what each tool does. A skill names a tool at the step where it is used and never re-describes its arguments or output.
- **Shape:** one `SKILL.md`, no `references/` files (revisit past ~500 lines), in three parts: a description naming the files and tasks it covers; a short procedure; rules grouped by topic, one imperative line each with its reason.
- **Rule ids:** every rule has a slug id unique in its skill, cited as `<skill>/<slug>`. Rules that can't be graded offline (in-game only, or procedure) are marked so in the skill and are exempt from coverage.
- **Triggering:** all four are model-invoked by their descriptions and user-invocable. Descriptions name the files: MD scripts under `md/`; diff files, `content.xml` and `t/`; a test extension and its `tests.xml`; `aiscripts/`.
- **Content rules:** a skill teaches only lessons with a source (a named bug, run or vanilla precedent), never X4 knowledge from memory. Only lessons that generalise beyond one mod. Rules are phrased for any base layer, with SWI as the worked example. A version-dependent rule names the version it was tested on. Provenance stays out of the skill text and lives on the eval cases.
- **`x4-md-cues`:** MD cue semantics, plus the script expression language shared with AI scripts and `readtext` lookups. Lessons M1–M29. Out: M30–M32 (Head Hunter internals) and M33 (unconfirmed).
- **`x4-diff-patch`:** how an extension's files reach the game: diff ops and selectors, `content.xml` dependencies, file paths and case, `t/` text files, and op placement in vanilla MD. Lessons D1–D21, including the op-shape rules D15–D17 that the patch reviewer relies on. D17 (near-copies) is judgement and exempt from offline coverage. It also holds `narrow-allowlist-entry`, the allowlist entry quality the patch reviewer judges (from [Patch reviewer's job](https://github.com/ecarlste/x4-modkit/issues/123) and the [allowlist model](https://github.com/ecarlste/x4-modkit/issues/9)), so an allowlist note cites an `x4-diff-patch` rule id like every other note.
- **`x4-ingame-selftest`:** from [x4-ingame-selftest skill content and evals](https://github.com/ecarlste/x4-modkit/issues/136). It teaches the harness interface itself, since the harness has no MCP description to hold it.
  - Harness rules: `declare-in-tests-xml` (S19), `instantiate-test-cue`, `signal-ready`, `report-once`, `info-live-state` (S8), `fail-fast-missing-fixture` (S7), `clean-up-on-test-ended` (S16), `never-toggle-seta` (S9), `no-own-limit-or-quit`.
  - Fixture rules: `credited-kill-strike` (S3), `player-ship-via-faction-owner` (S4), `fixed-loadout` (S5), `victim-not-capturable` (S6), `min-hull-on-fixtures` (S7, the test's own ships only), `hostile-before-attack` (S12), `claim-needs-marine` (S13).
  - Assertion rule: `assert-literal-text` (S2).
  - Procedure, ungraded: `seen-to-fail` (S1), `no-test-bleed` (S16), `rates-not-single-runs` (S17).
  - Dropped: S10, S11 (log reading, now the runner's and core's), S14, S15 (Head Hunter internals), S18 (one mod's scenario).
  - Procedure: state the claim and what a FAIL looks like; add the `tests.xml` entry; write the `instantiate="true"` cue reading `event.param`; build fixtures by the fixture rules; assert against literal text or state and report once; `Info` at each phase; clean up on `Test_Ended`; check offline (`check`, and `tests.xml` against the XSD); prove it is seen to fail without the fix; judge outcomes by rates.
  - That makes 17 rule ids that can be graded offline.
- **`x4-aiscripts`:** constructs only AI scripts have: interrupts, attention levels, `run_script` / `abort_called_scripts`, order params (A1–A5), with A6 as a worked example. It refers to `x4-md-cues` for expressions. A7–A9 (in-game tuning) and A10 (one order's logic bug) are not taught. It stays its own skill despite its small lesson set.
- Slug ids for the `x4-md-cues`, `x4-diff-patch` and `x4-aiscripts` rules are chosen when each `SKILL.md` is written. Known gaps (UI and Lua, `t/` page-id allocation, macro and ware definitions) stay unwritten until a real lesson fills them.

### Patch reviewer subagent

From [Patch reviewer's job](https://github.com/ecarlste/x4-modkit/issues/123):

- `x4-modkit:patch-reviewer`, read-only, model `inherit`. Its description tells Claude to use it after changing diff patches or `x4-allowlist.json` and before opening a PR; no hook triggers it.
- **Scope:** diff files and `x4-allowlist.json` changed since the merge-base with the default branch, uncommitted changes included, or paths the caller names.
- **Stacks:** the configured stack with `orders: "all"`, plus any extra stacks the caller passes, judged together by `check_patches`. No repo-level list of supported stacks.
- **Step 1, checks:** `check_patches` and `check_references` over the whole stack (a change can break an op that didn't change). Their verdicts are reported as returned, never judged again.
- **Step 2, judgement on changed ops and entries only:** intent; op shape (exact `@name`-keyed selectors, attribute `replace` over element `replace`, remove + add over wrapping); selector robustness against base updates (positional `[n]`, leaning on a block SWI replaces); `if`/`silent` use (guarded re-add after a root `<replace>`, no `silent` hiding an op that should fail); near-copies via `<replace>` need a marker saying why no smaller op works; allowlist entry quality (a reason that explains, a regex that isn't too broad, an issue link where a fix is planned).
- **Out of its scope:** MD and AI-script logic inside an added block; it at most marks it "outside review".
- **Tools:** the plugin MCP wildcard, Read, Grep, Glob and Bash. The prompt confines Bash to git reads. It preloads `x4-modkit:x4-diff-patch` through `skills:`, so its prompt holds only procedure and output shape.
- **Returns:** a one-line verdict per check, linking into its check report (a check report from MCP has no address of its own, so the link is a pointer to each unallowed finding by the file, line and run id the report gives it); then review notes, each with file and line, `blocking` or `suggestion`, the `x4-diff-patch` rule id and a proposed fix. A blocking note means "fix this or say why not before the PR". Neither kind is enforced or fails anything.

### Game-test model and the `game-tests` check

From [Game-test model](https://github.com/ecarlste/x4-modkit/issues/126):

- A game test is one entry in a test extension's `tests.xml`: an id, and one test result (PASS, FAIL or SKIP with a detail) per in-game run. One cue can back several entries. Gherkin and other test plans are each repo's own convention, outside the model.
- **Log grammar** (contract), every line carrying the mod's marker and emitted only by the harness:
  - `run start: <n> tests`
  - `run info: <text>` (reported, never judged)
  - `test <id>: start`
  - `test <id>: PASS|FAIL|SKIP: <detail>`
  - `test <id>: info: <text>` (reported, never judged)
  - `run end: P passed, F failed, S skipped`
- **Core gains a fourth check**, `checkGameTests(opts)`, built on a pure judge over read log lines, alongside `checkLog`. Core stays read-only.
  - `CheckReport.check` gains `game-tests` and `Finding.subject.kind` gains `test`, with `{ kind: "test", id, result, detail }`, and `run`, with `{ kind: "run", problem?, detail }`, for the run as a whole. `run`'s `problem` is an open enum: `no-run-start`, `no-run-end`, `missing-results`. `Finding.why` gains `run-info` and `test-info` for the grammar's `run info` and `test <id>: info` lines. All of these enums are open, so this is additive.
  - FAIL → `unallowed`; PASS and SKIP → `info`; `run info` and `test <id>: info` lines → `info`.
  - A test that started with no result → `unallowed` on its `test` finding. A missing `run start`, a missing `run end`, or fewer results than `run start` announced → `unallowed` on a `run` finding.
  - Its report shapes, schemas and `formatReport` rendering follow the other checks. Test results aren't allowlistable.
- **An in-game run passes** only when both its `log` and `game-tests` reports pass and it is not a partial run. Each launch is one entry in `runs[]`. JUnit and Markdown are renderings of these reports.
- **Expected-log-line assertions** get no assertion type: behaviour assertions become MD tests (a hook sets state, a test checks it), and bounty-hunter's `CapErrors` need nothing, since `checkLog` reports lines naming another layer as `info`.
- **Test tiers:** a named set of tests, their gamestart and timing scale. Each test tags its tiers; tier names are the mod's own.
- **Launch kinds:** an in-game run (harness-driven by default), a manual run (no harness, `log` check only, a human may attach a result; the repo's test extension is deployed too, switched on only in the test profile, so its cues can be played by hand), and the playthrough, which is never launched, touched or archived.

### Harness extension and `tests.xml`

From [Harness extension interface](https://github.com/ecarlste/x4-modkit/issues/128), extended by [x4-ingame-selftest skill content and evals](https://github.com/ecarlste/x4-modkit/issues/136) and [Game lock hold budget](https://github.com/ecarlste/x4-modkit/issues/138):

- **Declaration:** a `tests.xml` at the test extension's root, checked by an XSD that `x4-mod-runner` ships and publishes. It holds `<tests marker>`, an optional `<ready limit>` (default `2min`), `<tier name gamestart timing hold>` (`timing` defaults to `default`; `hold="long"` is optional), and `<test id cue tiers speed>` with one `<limit timing value>` per supported timing and `<param name value>` entries whose values are MD expressions held as strings. `speed` is `seta` (default) or `realtime`.
- Test ids are unique and contain no `:`, `,`, line break, or leading or trailing space. The runner reads `tests.xml` directly and parses no MD.
- **Run parameters:** for each run the runner generates the MD registration, `Run.$tier`, `$selection`, `$timing` and `$marker`, and the Lua autostart's gamestart line into the **deployed** harness copy only, never into the repo. Generated files carry no comments, and the harness logs every parameter at run start.
- **Interface** (MD script `X4Modkit_Harness`, extension id `x4modkit_harness`):
  - the harness starts a test by signalling the entry's `cue` with `event.param` = the entry's table (`$id` plus params);
  - the test reports with `Report` (`table[$result = 'PASS'|'FAIL'|'SKIP', $detail]`) and `Info`; an unknown `$result` counts as FAIL;
  - `Report` or `Info` when its test is not running, or a second `Report`, is logged as `run info: late report …` and not counted;
  - the test extension signals `Ready` once its mod's state exists;
  - the harness signals `Test_Ended` (`table[$id, $result, $reason = 'reported'|'limit']`) on every end, and the test cancels its own instance and clears its fixtures;
  - tests read `Run.$timing` and the other parameters.
- **Limits:** the harness owns each test's limit, in game time at the tier's timing. When one passes it logs `FAIL: limit <x> passed`. A test with no limit for the tier's timing logs `SKIP: no limit for timing <t>`.
- **Time warp:** only the harness toggles SETA, by each test's `speed`, with pirates' keep-on and keep-off loops and a 3 s gap between toggles. It logs when SETA can't activate.
- **Kept alive and contained:** `Keep_Player_Safe` during every run (25 % minimum hull, space-suit oxygen paused, the player teleported into a new ship, each logged); a 60 s heartbeat; one `run start` per process; it restores only what it changed (SETA) and never resets a test cue.
- **Sequence:** wait for `Ready` up to the ready limit (else `run info: not ready after <limit>`); settle 5 s; `run start`; per test: `start`, signal its cue, log its result, signal `Test_Ended`, restore SETA, wait 3 s; `run end`, wait 3 s, `quit_to_desktop`.
- **Partial runs:** `--only <ids>` requires `--tier`, and every id must carry that tier. The tier's other tests log `SKIP: not selected`; `run start` counts the whole tier.
- **Load order:** a test extension depends on `x4modkit_harness` and on its mod's layer stack.
- **Contract:** the extension id, the MD script and cue names (`Report`, `Info`, `Ready`, `Test_Ended`, `Run`), the `tests.xml` schema and the log grammar.

### `x4-mod-runner` package and CLI

From [ADR 0004](../adr/0004-game-test-runner-package-and-game-lock.md), [Runner architecture](https://github.com/ecarlste/x4-modkit/issues/127) and [Supported X4 installs for the runner](https://github.com/ecarlste/x4-modkit/issues/140):

- A third lockstep package in the workspace, depending on `x4-modkit` at exactly its version, with its own CLI and the harness extension's files. It uses core for config, paths, stacks, log reading and both log checks.
- One Node program on WSL (launching through interop) or Windows (natively), no PowerShell. Paths go through `PathHost`. Launching, probing for running X4 processes and killing sit behind one process seam (`tasklist`/`taskkill` on the Windows side). An `X4_EXE` that can't be launched from the current platform is refused at preflight; a real X4 on plain Linux stays unsupported.
- **Commands:**
  - `run --tier <name> [--only <ids>]`
  - `manual`: take the lock, prepare the profile and deploy the mod and the repo's test extension (switched on only in the test profile) without the harness, launch, wait for the human to quit, archive the record with its `log` check
  - `preflight`
  - `lock`: the holder and the line
  - `attach <run-id> --result pass|fail [--note]`: writes `humanResult` into that record's summary
  - `clean`: undo a leftover deploy without a run
- **Output:** readable progress by default; `--json` prints the run record's summary on stdout, and `Run record: <folder>` on stderr with the progress, since the summary doesn't name its folder; `--junit <path>` and `--markdown <path>` write those renderings.
- **Exit codes:** 0 passed, 1 tests or log failed, 2 couldn't run (preflight, lock wait, config).
- **Config keys** join `x4.env` with the usual precedence, resolved through core's config resolution, and its JSON Schema widens (additive):
  - `X4_EXE`: default `X4_nonsteam.exe` under `X4_PATH` if it exists, else `X4.exe`.
  - `X4_PROFILE_ROOT`: default the Windows Documents folder resolved as Windows does (following OneDrive and other redirects; on WSL a registry read through interop) plus `\Egosoft\X4`.
  - `X4_TEST_PROFILE_ID`: numeric, one modkit default shared by every repo.
  - `X4_RUN_ARCHIVE`: default `$XDG_STATE_HOME/x4-modkit/runs`, `%LOCALAPPDATA%` on Windows.
  - `X4_GAME_LOCK_WAIT`, `X4_GAME_LOCK_STALE`, `X4_GAME_LOCK_POLL` with pirates' defaults, and `X4_GAME_LOCK_BUDGET` (default `5min`, or bare seconds). A lock setting that isn't seconds, or a budget that isn't a duration, is refused (exit 2) as the settings resolve, before the lock is taken.
  - MCP's `get_config` shows the runner's keys too: its `keys` output gains each one as an optional field (additive), unset when the runner's default applies.
- **Preflight** (exit 2 on refusal) refuses: a missing exe ("`X4_EXE` not found: <path>", never by its name); a missing profile root (says to set `X4_PROFILE_ROOT`); any X4 process running, which it names and leaves to the human; an invalid `tests.xml`; an `X4_TEST_PROFILE_ID` that isn't a number (X4 falls back to the playthrough's profile for any other `-personalfolderid`). It reports the install's `version.dat` (no version gate), the kill limit, the hold estimate against the budget, any leftover deploy (without fixing it), and warns when the test extension's source `content.xml` says `enabled="true"`.
- **Test profile:** a numeric `-personalfolderid` profile the runner owns. Every run it rewrites `content.xml` whole (the layer stack plus the test extension and harness on, everything else off) and leaves a `config.xml` with `uisafemode` false: forced in one the game wrote, every other setting kept, or a minimal one the runner writes when there is none (X4 doesn't reliably write its own, and Protected UI Mode refuses every mod's Lua).
- **Launch:** `-skipintro -debug all -logfile debuglog.txt -scriptlogfiles -personalfolderid <id>`.
- **End of run:** poll every 2 s, checking process exit *before* reading the log.

  | What happens | Runner action | End reason |
  |---|---|---|
  | `run end` is logged | Waits up to 30 s for the game to quit, then kills it | normal |
  | The process exits before `run end` | Nothing to stop | exited early |
  | No log within 60 s of launch | Kills the game | launch failed |
  | The run passes its kill limit | Kills the game | timeout |
  | `Player has died`, or a second `Starting new game` | Kills the game | player died / restarted |
  | SIGINT or SIGTERM reaches the runner | Kills the game, cleans up, then ends by that signal | interrupted |

  "Exited early" and "launch failed" carry a hint: an `X4_EXE` that hands the launch to Steam loses the runner's arguments (use a NoSteam copy or a DRM-free install), or `X4_PROFILE_ROOT` is wrong.
- **Kill limit:** from `tests.xml` at 1×: 60 s launch, the ready limit, 5 s settle, the selected tests' limits at the tier's timing, 3 s per test, and a 60 s margin.
- Two launchable installs on one machine keep separate locks. The race between two preflights sharing a test profile is accepted: at worst both runs fail; the playthrough is never at risk.

### Game lock and hold budget

From [Runner architecture](https://github.com/ecarlste/x4-modkit/issues/127) and [Game lock hold budget](https://github.com/ecarlste/x4-modkit/issues/138):

- pirates' protocol, adopted unchanged as contract: `<X4_PATH>/game.lock` and `game.queue/`, the `key=value` format, tokens, a heartbeat at least every 10 s, temp-and-rename rewrites, the stale takeover, and `X4_GAME_LOCK_TOKEN` hand-down.
- A run holds the lock from preflight until cleanup is done after the game exits.
- **Hold budget:** going over only warns. It never refuses, never splits and never changes the exit code. A tier is one launch and one hold; the fix for a long tier is the mod's own (move slow tests out), and the warning says so.
- **Hold estimate:** the kill-limit formula with each `seta` test's limit at ⅙ and each `realtime` test's at 1×, plus deploy and cleanup. For a partial run, both numbers cover only the selected tests.
- **Measured hold:** the summary records `hold` (ms from taking the lock to releasing it) and warns when it's over the budget.
- `hold="long"` tiers report both numbers but skip both warnings. Manual runs record their hold and never warn. The lock file gains nothing.

### Deploy and install hygiene

From [Profile-local extensions experiment](https://github.com/ecarlste/x4-modkit/issues/133) and [Install hygiene for runner deploys](https://github.com/ecarlste/x4-modkit/issues/139):

- 8.00 NoSteam loads nothing from a test profile's own `extensions\`, so the deploy goes into the install's `extensions\`: the mod's working tree, the test extension and the harness (fresh at the runner's version, every run).
- **Stash:** any target folder already in the install that isn't from a modkit run (the playthrough's copy of the mod, another runner's test extension) is renamed into `<X4_PATH>/x4modkit.stash/<run-id>/` (same volume, outside `extensions\`) and put back by cleanup.
- **`enabled="0"` is forced** in the deployed `content.xml` of the test extension and harness. The mod under test keeps its own `enabled`.
- **Manifest and markers:** `<X4_PATH>/x4modkit.deploy.json` is written before the first copy, holding the run id, each deployed folder and each stashed folder. Each deployed folder carries a `.x4modkit-deploy` marker with the run id. Cleanup deletes only folders listed in the manifest *and* carrying the matching marker; anything else is reported and left alone. The manifest is deleted last.
- **Cleanup** runs on every end reason and on SIGINT/SIGTERM (after killing the game it launched), inside the lock hold: delete deployed folders, restore stashes, delete the manifest.
- **Leftover deploys:** a run that finds a manifest at preflight while holding the lock finishes that cleanup, prints what it did and records it in its own summary. No refusal and no `--force`. `clean` does the same without a run.

### Run record and archive

From [Game-test model](https://github.com/ecarlste/x4-modkit/issues/126), [Game lock hold budget](https://github.com/ecarlste/x4-modkit/issues/138), [Install hygiene for runner deploys](https://github.com/ecarlste/x4-modkit/issues/139) and [Supported X4 installs for the runner](https://github.com/ecarlste/x4-modkit/issues/140):

- Every in-game run, manual ones included, leaves a run record that nothing deletes automatically: the whole `debuglog.txt`, copied once after exit, and a versioned JSON summary with a published JSON Schema.
- The summary holds: schema version; run id (from the log's `Logfile started` clock); profile id; the mod repo's commit, branch and dirty flag; the stack summary; the game version; the tier or selection, gamestart and timing; the end reason; start and end wall clock; `hold`; any leftover deploy it recovered; `humanResult` for manual runs; and both check reports.
- Records live in the run archive (`X4_RUN_ARCHIVE`), grouped by mod, outside every repo and the install.

### Game-test runner subagent

From [Runner architecture](https://github.com/ecarlste/x4-modkit/issues/127), [x4-ingame-selftest skill content and evals](https://github.com/ecarlste/x4-modkit/issues/136) and [Game-test runner subagent evals](https://github.com/ecarlste/x4-modkit/issues/141):

- `x4-modkit:game-test-runner`, running in the background, model `inherit`. Tools: Bash, Read, Grep, Glob; no Edit or Write. It preloads `x4-modkit:x4-ingame-selftest` and `x4-modkit:x4-md-cues`.
- It calls `npx -y x4-mod-runner@<version>` through Bash, the version pinned in its prompt and bumped by the release script like `plugin/.mcp.json`. It never starts the game any other way, never edits the mod repo and never touches the playthrough.
- **Two modes:** run then report; or `explain run <run-id>` on an existing record, with the same diagnosis and no launch. Asked to run with no tier named, it runs `preflight`, reports the tiers it lists and stops: preflight launches nothing, but it takes the game lock while it checks (as every preflight does), so it can wait behind another tool's run.
- **Report:** the verdict; failed or missing tests with their details; unallowed log lines; the end reason; the record path; and a likely cause. On exit 2 it reports why and doesn't retry in a loop.
- **Evidence table:** its prompt maps a pattern in the run record to a rule id, and it cites a rule only through a row. Starting rows:

  | Evidence in the run record | Rule id cited |
  |---|---|
  | `limit passed`, with `Info` showing a needed ship gone or ownerless | `x4-ingame-selftest/victim-not-capturable` or `x4-ingame-selftest/min-hull-on-fixtures` |
  | a wingman that never fired | `x4-ingame-selftest/hostile-before-attack` |
  | a ship that never moved | `x4-ingame-selftest/player-ship-via-faction-owner` |
  | `run info: late report` | `x4-ingame-selftest/report-once` |
  | the ready limit passed | `x4-ingame-selftest/signal-ready` |
  | a limit passed with no `Info` lines from the test | `x4-ingame-selftest/info-live-state` |
  | an `Error in MD cue` line naming the mod | an `x4-md-cues` rule id, picked at implementation |

  With no matching row it says the cause is unknown and suggests a next step (for example more `Info` at the phase that stalled). A non-test end reason blames no test.

### Evals

From [Claude Code plugin evals](https://github.com/ecarlste/x4-modkit/issues/119), [Eval design](https://github.com/ecarlste/x4-modkit/issues/125), [x4-ingame-selftest skill content and evals](https://github.com/ecarlste/x4-modkit/issues/136) and [Game-test runner subagent evals](https://github.com/ecarlste/x4-modkit/issues/141):

- **Harness:** `claude plugin eval`. Its Δ compares the whole plugin with no plugin, so it means "x4-modkit installed vs bare Claude". Per-skill numbers come from grouping cases. There is no per-skill ablation.
- **Layout:** `evals/` at the repo root, never shipped, run with `--eval-dir evals`. Suites `evals/<skill-or-agent>/<case>/` for the four skills, `patch-reviewer` and `game-test-runner`. Each case carries its own mocks under `<case>/mocks/x4-modkit/`, even where two cases' mocks are the same: on 2.1.322 `claude plugin eval` documents only `<eval dir>/mocks/` and a case's own, and though a shared folder loads beside a case's, which file wins when both hold the same `<tool>.md` is undocumented and can't be checked without a paid run. A mock is the check verdict its case grades against, so keeping it in the case keeps each case readable on its own.
- **Always mocked and offline:** MCP calls return hand-written minimal snippets; no game files are committed and no case uses a real install.
- **Tags:** every case carries `rule:<skill>/<slug>` for each rule it exercises, `suite:<folder>` for the suite it sits in, and one `source:` (`source:x4-headhunter-swi-patch#21`, a named run, or `source:x4-modkit#128` for pure-contract rules). A case without a source isn't allowed.
- **Coverage:** every offline-gradable rule id has at least one case. Ungradable rules are exempt. `x4-aiscripts` gets its 6 cases and no padding; `x4-ingame-selftest` about 17–20, one or more per rule.
- **Graders:** deterministic first (`regex` over written files or the last message, `file_exists`, `tool_used`, `tool_order`), an `llm` rubric only where no pattern can tell right from wrong. `tool_used: Skill` / `Agent` graders are unscored plugin-fired indicators. Text-only graders read files or the final answer, not the trace. `tool_used` and `tool_order` count a subagent's tool calls too, so a `tool_used` Edit/Write `max: 0` also covers the agent under test (checked on 2.1.322 in [#150](https://github.com/ecarlste/x4-modkit/issues/150)).
- **`x4-ingame-selftest` cases** scaffold a minimal test extension (`content.xml`, `tests.xml`, one MD script) and ask for a task. `regex` over files for most rules; `llm` only for `info-live-state` and `assert-literal-text`. No mocks.
- **Patch-reviewer cases** scaffold a git repo with a base commit and a diff change, mock `check_patches`/`check_references` verdicts, and grade with: an Agent indicator on `x4-modkit:patch-reviewer`; a `regex` for the expected `x4-diff-patch` rule id; an `llm` rubric for severity, file and line, and fix; no Edit or Write. Clean cases expect no blocking notes.
- **Game-test-runner cases:**
  - *Run case:* the scaffold writes a stub `x4-mod-runner` package into the workspace's `node_modules/` at the pinned version, whose `bin` copies the case's fixture run record into the workspace, prints the canned `--json` summary and exits 0, 1 or 2.
  - *Explain case:* the fixture record is in the workspace and the prompt names it.
  - Graders: Agent indicator on `x4-modkit:game-test-runner`; Bash indicator on `x4-mod-runner@` (run cases); `regex` for the expected rule id; an `llm` rubric over the report; `tool_used` Edit/Write `max: 0` on both arms.
  - Clean cases (`regex` `not_contains` on `x4-(ingame-selftest|md-cues)/`): a passing run; a failing run with no matching evidence; one per non-test end reason; couldn't-run (exit 2).
  - Fixture logs are hand-written minimal logs in the harness grammar re-enacting a real run, sourced to it. No real log is committed.
- **Pass bar**, per skill and per agent, at the default `runs: 3`: mean with-plugin score ≥ 0.8 and mean Δ ≥ +0.2. Any case scoring lower with the plugin than without is flagged. A case that already scores high without the plugin stays as a regression guard and doesn't count toward Δ. A small script applies the bar to `aggregate-result.json`, since Δ doesn't change the CLI's exit code. The spec states the bar; implementation measures against it.
- **When:** paid runs only on demand, through an npm script and a `workflow_dispatch` job, with `--max-cost-usd`, `--no-publish` and a pinned judge model. A run names its suites (or `--all`), defaults to 1 run per case one at a time, shows its session count and asks before starting, and reuses a matching earlier without-plugin baseline ([#171](https://github.com/ecarlste/x4-modkit/issues/171)). Only a 3-run summary on the pinned models is pasteable; others are marked indicative. Any PR that changes a `SKILL.md` or agent prompt is expected to run its suites at 3 runs and paste the summary, or say why not: a PR checklist line, not enforced.
- **Evals sit outside the release gate.**

### Structural lint

From [Eval design](https://github.com/ecarlste/x4-modkit/issues/125), [Are skill names, agent names and rule ids contract](https://github.com/ecarlste/x4-modkit/issues/137) and [Game-test runner subagent evals](https://github.com/ecarlste/x4-modkit/issues/141):

A Vitest test under `npm test`, so it fails local builds, CI on every push and PR, and the release workflow. It checks:

- every `SKILL.md` and agent file has valid frontmatter, and rule ids are unique within their skill;
- every `rule:` tag on a case names a rule that exists, and every case has exactly one `source:`;
- every offline-gradable rule id has a case citing it;
- every evidence-table row in the runner subagent's prompt names an existing rule id that a `game-test-runner` case cites;
- neither agent's `tools` includes Edit or Write;
- every `skills:` entry in an agent file names an existing skill by its `x4-modkit:` name, since the CLI drops an unknown one silently;
- every fixture run-record summary validates against the runner's summary schema.

### Contract, versioning and release

From the [ADR 0002 plugin amendment](../adr/0002-versioning-and-contract.md) and [ADR 0004](../adr/0004-game-test-runner-package-and-game-lock.md):

- **Contract item 6:** the plugin name and MCP server key, skill names with whether the user and the model can invoke them, and agent names. Removing, renaming or narrowing who can invoke is breaking; a new skill or agent is additive. Skill and agent text, rules, agent tool lists and rule ids are not contract.
- **`contract/plugin.json`** snapshots those names and flags, and the existing checker diffs it.
- **Runner contract (item 5):** CLI commands, flags, `--json` output (the run-record summary schema) and exit codes. Also contract: the game lock protocol, the harness interface, the `tests.xml` XSD and the log grammar. Each gets a lockfile under `contract/`.
- **Additive changes to existing contract:** the `x4.env` schema's new keys, core's new `checkGameTests` export, and the open-enum values `game-tests` and `test`.
- **Release:** `x4-mod-runner` joins lockstep. `npm run release` sets its version and the pin in the runner subagent's prompt alongside `plugin/.mcp.json`; the release workflow verifies both pins and publishes core, then mcp and runner. With no `### Breaking` entry this ships as a minor.
- `CHANGELOG.md` gets `### Added` entries for the skills, agents, runner and `game-tests` check.

### Repo → modkit mapping updates

This spec updates the rows that [`docs/repo-mapping.md`](../repo-mapping.md) marked "out of scope (Agents map)" and the plugin-hooks row. Status **planned** means this spec covers it and implementation will fill in the export and tests.

| Repo | Tool | x4-modkit | Status |
|---|---|---|---|
| headhunter | `selftest/`, `checks/hh_swi_selftest_*`, `spec/42-self-test-runner` runner | `x4-mod-runner` + harness extension; tests declared in `tests.xml` | planned |
| headhunter | `selftest-lessons.md`, `selftest-implementer.md` | `x4-ingame-selftest` and `x4-md-cues` rules; lessons as eval sources | planned |
| headhunter | `tools/selftest/repo.test.mjs` checks (self-reset `<delay>`, `@`/`?`, credited kill) | skill rules + eval cases; the repo's own lint stays | partly (repo-specific remainder) |
| bounty-hunter | `tools/run-game-tests.ps1`, `run-trials.ps1` | `x4-mod-runner run` / `manual`, with `checkLog` + `checkGameTests` | planned |
| bounty-hunter | `tools/log/game-check*.ts`, T12 hooks | become MD game tests in the repo's test extension (hook sets state, test checks it) | repo-specific (built on the harness) |
| bounty-hunter | `CapErrors` expected lines | none needed: `checkLog` reports other layers' lines as `info`; an allowlist entry otherwise | replaced |
| pirates | `tools/run-game-tests.ps1` | `x4-mod-runner`; JUnit/Markdown via `--junit`/`--markdown` | planned |
| pirates | `tools/game-lock.ps1`, `game-lock.sh` | the runner's game lock, protocol adopted unchanged | planned |
| pirates | `-Repeat` and pass bars | none | out of scope (follow-up effort) |
| pirates | `load_order_after_swi`, `swi_only_run` | none | out of scope (new core check logic) |
| pirates | `tests/game/features/*.feature`, `check_test_plan.py` | none: test plans are the repo's own convention | repo-specific |
| pirates | `aiscript-gotchas.md`, first-run notes | `x4-aiscripts`, `x4-md-cues`, `x4-ingame-selftest` rules | planned |
| all | `guard-main`, `worktree-status` hooks | none | out of scope (general dev-workflow hooks, not X4-specific) |

## Testing Decisions

Confirmed with the owner for this spec. The [core and MCP spec's seams](x4-modkit-core-and-mcp.md#testing-decisions) still hold; this effort adds one new seam (the runner CLI) and reuses the rest.

**What makes a good test here:** it drives a public entry point (the runner's CLI, a core export, the repo's own files as data) and asserts on what a consumer sees: exit code, `--json` summary, files left in the fake install and run archive, the lock file, check reports. It never asserts on internal modules, call order or private state.

**Seams:**

1. **The `x4-mod-runner` CLI end to end, the main new seam.** Tests run the CLI against `x4-modkit/testing` fake installs, with a scripted **fake game** (a Node program set as `X4_EXE`) that writes a `debuglog.txt` in the harness grammar and then quits, hangs, exits early, never writes a log, logs a player death, or logs a second game start. It covers:
   - every end reason and exit code, and the Steam-handover hint;
   - preflight refusals and reports (missing exe, missing profile root, a running X4, invalid `tests.xml`, kill limit, hold estimate, `enabled="true"` warning);
   - the deploy: stash and restore, forced `enabled="0"`, manifest and markers, cleanup on every end reason and on SIGINT/SIGTERM, leftover recovery by `run` and `clean`, and leaving unmarked folders alone;
   - the test profile's rewritten `content.xml`;
   - generated harness files (well-formed, no comments, the parameters and gamestart line) and `tests.xml` validation;
   - the game lock: two runner processes racing, stale takeover, token hand-down, and regression tests for pirates' known bugs (an empty lock never going stale, torn reads, a swallowed first write);
   - the run record: summary against its schema, `hold`, budget warnings and `hold="long"`, `attach`, `--junit` and `--markdown`.

   One smoke test runs the **packed tarball's** bin the way `npx -y x4-mod-runner` would. The process seam has a POSIX side so these tests run on ubuntu and windows CI.
2. **Core public exports** for `checkGameTests` and its judge, on hand-written logs in the harness grammar: every result kind, late reports, unknown results, missing results, missing `run end`, count mismatch, a partial run, and the combined pass rule. The coverage test gains the `test` subject kind.
3. **The structural lint** (above), reading `plugin/` and `evals/` as data, plus `contract/plugin.json` and the runner lockfiles in the existing contract gate and replay.

**Opt-in, outside `npm test` and CI:**

- **Paid evals:** `claude plugin eval` with the pass-bar script, on demand.
- **Real-game runs:** an opt-in project, like `npm run test:install`, that runs a tiny test extension on a real launchable install through the same CLI. It never runs in CI.

**Prior art:** the core and MCP spec's fake installs (`fakeInstall`, `layer`, `contentXml`, `diff`), its packed-tarball stdio smoke test for `x4-mod-mcp`, `coverage.test.ts` (table-driven structural coverage), the harvest tests' `<repo>#<n>` source titles (the model for eval `source:` tags), and the contract gate's lockfiles. pirates' lock tests and its bats/Python checks on test lists are the models for the lock and `tests.xml` cases.

## Out of Scope

- **Porting agent** (Agent SDK): it needs version comparison (old vs new X4/SWI base) in core first.
- **`guard-main` and `worktree-status` hooks:** general dev-workflow hooks, not X4-specific.
- **Moving the repos onto the runner and skills** (pirates', bounty-hunter's and headhunter's runners): the mapping proves coverage only.
- **History queries over the run archive** (pass/fail over time, tying a break to a commit): a follow-up effort; the run record already holds what they need.
- **Serving skills and agents to non-Claude harnesses, and real-install evals:** eval results describe Claude Code only; other harnesses keep the unchanged MCP server.
- **Running in-game runs in parallel** across machines or hosted game instances: a later effort; the runner's launch, kill and log seams are where a game host plugs in.
- **Repeats and pass bars** (k of N runs of one test) and **multi-session test tiers** (save, reload, play without the mod): a follow-up effort.
- **Load-order and "only these layers" judgements** over the file-read trace: new core check logic.
- **Installs whose exe hands the launch to a storefront** (Steam's own `X4.exe`): the runner only explains the failure.
- **MCP changes:** no new MCP tools; the game-tests check is reached through core and the runner.
- **Handled outside this map:** MCP server instructions, the install and speed checks, moving headhunter onto the package, and the README demo.

## Further Notes

- **Smoke tests, done in [#150](https://github.com/ecarlste/x4-modkit/issues/150) on CLI 2.1.322**, with a throwaway plugin against a scripted local stand-in for the Messages API, so no model was paid for: a plugin agent's `tools` resolves its own server's MCP wildcard; `skills:` takes the prefixed or the bare name; a skill's `agent:` needs the prefixed name; `tool_used`/`tool_order` see subagent tool calls. Still open: the eval sandbox refuses every Bash-granted run here because `socat` is missing (`bwrap` is present), so `npx -y` with a matching local install was checked only outside it, against an unreachable registry and a read-only home, where it ran the local stub offline. Run cases stay planned; the first run with `socat` installed confirms them, and if the stub fails inside the sandbox every `game-test-runner` case falls back to the explain shape.
- **ADR 0004 clarified, not contradicted:** "plain Linux is refused" is implemented as refusing an `X4_EXE` the platform can't launch. The process seam's POSIX side exists for the fake-game tests; a real X4 on plain Linux remains unsupported.
- **Unreconciled evidence:** headhunter's earlier report of MD running from a profile's `extensions\` doesn't match the four-launch experiment; the decision doesn't depend on which is right, since even that report lost Lua `require` and loose text.
- **Lessons are version-bound:** pirates' first runs were on 9.00 and everything else on 8.00; no lesson was rechecked on the other version, so rules name the version they were tested on.
- **Glossary terms added on this map:** Review note, Lesson, Eval case, Game test, Test result, Test extension, Test profile, Harness extension, Test tier, Test limit, Timing scale, In-game run, Manual run, Partial run, Playthrough, Run record, Run archive, Game-test runner, Game lock, End reason, Hold budget, Hold estimate, Deploy, Leftover deploy, Launchable install.
- Research lives on unmerged branches linked from each ticket: `research/claude-plugin-evals`, `research/plugin-skills-subagents`, `research/game-test-runner-inventory`, `research/lessons-eval-inventory`.
- The [spec issue](https://github.com/ecarlste/x4-modkit/issues/146) parents the implementation tickets.
