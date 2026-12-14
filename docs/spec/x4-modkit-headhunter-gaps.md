# Spec: headhunter gaps (x4-modkit 1.2.0)

**Issue:** [Spec: headhunter gaps (x4-modkit 1.2.0)](https://github.com/ecarlste/x4-modkit/issues/175), which parents the implementation tickets. It replaces the gap-check issues [#110](https://github.com/ecarlste/x4-modkit/issues/110)–[#117](https://github.com/ecarlste/x4-modkit/issues/117), which came out of checking what `ecarlste/x4-headhunter-swi-patch` needs before it can drop its own `check.mjs` for x4-modkit. Vocabulary follows `GLOSSARY.md`, including **Shipped file**, **Guarded add** and the widened **Judged layer**. Versioning follows [ADR 0002](../adr/0002-versioning-and-contract.md); discovery follows [ADR 0005](../adr/0005-finding-the-mod-and-its-test-extension.md). It builds on the [core and MCP spec](x4-modkit-core-and-mcp.md) and the [skills and agents spec](x4-modkit-skills-and-agents.md).

## Problem Statement

headhunter keeps its own checker, `check.mjs`, because x4-modkit 1.1.0 still misses things it catches, and gets some of headhunter's layout wrong:

- **An `if` can silently do nothing.** headhunter's patches guard adds with `if="not(path)"` so that whatever the load order, exactly one entry ends up at `path`. x4-modkit reports an `if` that is false as information, never as a problem, and keeps no tally across runs: an op whose `if` is false in every load order never runs, and nobody is told. An `if` whose path matches several nodes is judged by truthiness, so an ambiguous guard passes. Nothing checks that a guarded add leaves exactly one node behind.
- **Broken files of my own are not reported as mine.** A shipped file that isn't valid UTF-8 is decoded with replacement characters and passes. A malformed file in a judged layer turns the whole of `checkPatches` or `checkReferences` into `not-checked`, so one bad file hides every other finding.
- **MD scripts, AI scripts and `content.xml` are never linted.** A misspelled element in an MD script, an `<mdscript name>` that doesn't match its file, two cues with the same name, or a `content.xml` whose `id` isn't its folder name all reach the game unflagged. `check.mjs` catches each of them.
- **The log check judges other people's errors.** `checkLog` judges every error line, whoever owns it, so an SWI or DLC error fails my mod's check unless I allowlist lines I have nothing to do with.
- **x4-modkit can't find headhunter's mod.** The mod is at `patch/hh_swi_patch` and its test extension at `checks/hh_swi_checks`. Core looks only at the repo root and one folder down, finds nothing, and quietly checks vanilla instead. The test extension is never judged by the offline checks, although the runner already finds it.
- **The docs say headhunter is covered.** `docs/repo-mapping.md`'s headhunter rows describe the move as done when these gaps remain.

## Solution

One minor release, **1.2.0**, that closes each gap additively under ADR 0002:

- **Strict `if`**, opt-in per call or per repo, gives three findings across all runs for judged layers: an op that **never runs**, an **ambiguous `if`**, and a **guarded add** that doesn't leave exactly one node. Off, nothing changes.
- **A new check, `layer-files`**, reads every judged layer's shipped files: encoding, well-formedness, MD and AI script element names and script names, duplicate cue names, and `content.xml`'s `id`. It has its own report, MCP tool and allowlist matcher.
- **The other checks keep going past a broken file.** `checkPatches` and `checkReferences` report an unparsed judged file as one finding and check the rest.
- **`checkLog` can judge only given layers**, and the runner asks it to judge just the mod and its test extension.
- **Core finds the mod and its test extension** deeper in the repo, judges both by default, and says `mod-not-found` instead of falling back to vanilla.
- **The plugin's skills and agent learn the new check and strict `if`**, and `repo-mapping.md` is corrected last.

## User Stories

### Strict `if`

1. As a mod author, I want to turn on a strict `if` mode for `checkPatches`, so that an `if` that quietly skips an op is treated as a problem in my own layers.
2. As a mod author, I want strict mode to stay off by default, so that my existing checks give the same answers after upgrading.
3. As a mod author, I want to turn strict mode on once for my repo in `x4-allowlist.json`, so that every check run, by me, CI or an agent, uses it without passing an option.
4. As a mod author, I want an explicit `strictIf` option on a call to override the repo's setting, so that I can try a check with or without it.
5. As a mod author, I want a finding when an op's `if` is false in every run, so that I learn the op never runs in any load order.
6. As a mod author, I want no never-runs finding when the `if` is true in at least one run, so that guards that exist for one load order aren't flagged.
7. As a mod author, I want a finding when an `if` path matches more than one node in some run, so that an ambiguous guard doesn't pass on truthiness.
8. As a mod author, I want the same ambiguity finding for the path inside `not(path)`, so that a guarded add's guard is held to the same standard.
9. As a mod author, I want a finding when a guarded add leaves zero or several nodes at its path in some run, so that I know my patch doesn't converge on exactly one entry.
10. As a mod author, I want the guarded-add count taken after the op whether it ran or was skipped, so that both branches of the guard are checked.
11. As a mod author, I want each strict finding to name the op, its file, its `sel`, its `if`, and the runs where it happened, so that I can find and fix it.
12. As a mod author, I want strict findings to be unallowed only in judged layers, so that SWI or DLC guards never fail my check.
13. As a mod author, I want to accept a specific strict finding with an `if` allowlist entry and a reason, so that a deliberate pattern doesn't block CI.
14. As a mod author, I want `if-false` outcomes to stay informational with strict mode off, so that nothing about today's reports changes for repos that don't opt in.
15. As an agent using the MCP server, I want `check_patches` to take `strictIf`, so that I can run the same strict check a human runs.
16. As an agent inspecting a merge, I want `get_merged_file` to show how many nodes an op's `if` matched and how many a guarded add left behind, so that I can explain a strict finding without rerunning the merge.

### Layer files

17. As a mod author, I want a check over my judged layers' shipped files, so that broken files are caught before the game reads them.
18. As a mod author, I want every `.xml` that isn't valid UTF-8 reported with the byte offset of the first bad byte, so that I can find an encoding mistake an editor hides.
19. As a mod author, I want every `.xml` that isn't well-formed reported with the parser's reason and line, so that I can fix it without opening the game.
20. As a mod author, I want element names in my MD scripts checked against the base game's `md.xsd` and `common.xsd`, so that a misspelled action or condition is caught.
21. As a mod author, I want `<mdscript name>` checked against the file name, ignoring case, so that the game loads the script under the name I expect.
22. As a mod author, I want duplicate cue names in one MD script reported, so that a copy-pasted cue doesn't shadow another.
23. As a mod author, I want my AI scripts checked against `aiscripts.xsd` and `common.xsd`, with `<aiscript name>` matching the file name, so that AI scripts get the same care as MD scripts.
24. As a mod author, I want `content.xml`'s `id` checked against its folder name, so that the game and my tools agree on the extension's id.
25. As a mod author, I want diff files under `md/` and `aiscripts/` left to `checkPatches`, so that they aren't linted as scripts.
26. As a mod author, I want the element-name rule skipped, not failed, when the install has no `md.xsd` or `aiscripts.xsd`, so that a trimmed install or fake install still runs the rest of the check.
27. As a mod author, I want to accept a specific lint problem in a specific file with a `file` allowlist entry and a reason, so that a known exception doesn't block CI.
28. As a mod author, I want encoding and well-formedness problems to be impossible to allowlist, so that a broken file can't be waved through.
29. As a mod author, I want this check to judge the same layers as the other checks by default, so that I don't configure it separately.
30. As a mod author, I want unjudged layers' files left alone, so that SWI's known-broken files never fail my check.
31. As an agent using the MCP server, I want a `check_layer_files` tool, so that I can run this check offline like the others.
32. As a CLI or script user, I want `checkLayerFiles` exported from core, so that my own scripts can run it.
33. As a mod author, I want `parseContentXml` exported from core with `enabled` in its result, so that my repo can enforce its own `enabled` policy without re-parsing.

### Other checks meeting a broken file

34. As a mod author, I want `checkPatches` to skip an unparsed judged file and report it as one finding, so that the rest of my patches are still checked.
35. As a mod author, I want `checkReferences` to do the same, so that one broken MD script doesn't hide every unknown id in the others.
36. As a mod author, I want that finding to use the same `file` subject as the layer-files check, so that a broken file reads the same wherever it is found.
37. As a mod author, I want `not-checked` kept for missing config, a broken install or a bad allowlist, so that it still means the check couldn't run at all.

### Log judging

38. As a mod author, I want to pass the layers whose log lines are judged, so that errors from SWI, DLC or the base game don't fail my check.
39. As a mod author, I want lines owned by other layers kept as information with why `not-judged-layer`, so that I can still read them.
40. As a mod author, I want lines no layer owns still judged when I pass layers, so that an unattributed error in my run isn't lost.
41. As a mod author, I want to accept such an unowned line with a `log` allowlist entry, so that a known engine line doesn't block CI.
42. As a mod author, I want every line judged when I pass no layers, so that today's behaviour is unchanged.
43. As an agent using the MCP server, I want `read_log` to take the same `judge` list, so that I can judge a log the way the runner does.
44. As a mod author running in-game tests, I want the runner to judge only the mod and its test extension, so that a game test isn't failed by someone else's error, and to leave a line no layer owns as information, so that the engine's noise on a real gamestart doesn't fail every run.

### Finding the mod and its test extension

45. As a mod author with my mod in a nested folder, I want core to find it without an `x4.env`, so that checks work in a layout like `patch/hh_swi_patch`.
46. As a mod author whose repo resolves today, I want the same answer after upgrading, so that the deeper search never turns my working repo into an ambiguous one.
47. As a mod author, I want my test extension never counted as a mod candidate, so that having one doesn't make my mod path ambiguous.
48. As a mod author with one test extension, I want the offline checks to stack it on my mod and judge both, so that the test extension's own patches and scripts are checked too.
49. As a mod author, I want a check with no mod to say `not-checked` with reason `mod-not-found` and where core looked, so that it never quietly checks vanilla instead.
50. As a mod author, I want to keep using `X4_MOD_PATH` or an explicit stack for unusual layouts, so that I'm never stuck with the search.
51. As a mod author, I want the runner to find the test extension with core's search, so that the runner and the offline checks always agree on it.
52. As a mod author of pirates or bounty-hunter, I want the release notes to say my test extension is now judged by default, so that a newly failing check isn't a surprise.

### Plugin, docs and release

53. As an agent reviewing a patch, I want the `patch-reviewer` agent to run `check_layer_files` and know strict `if`, so that its review covers what headhunter's checker did.
54. As an agent writing a diff patch, MD script or AI script, I want the skills to mention the new check and strict mode, so that I run them before calling the work done.
55. As the plugin's owner, I want any eval of the changed plugin text to run only with my approval, so that paid runs never happen unasked.
56. As a reader of `repo-mapping.md`, I want headhunter's rows to say what 1.2.0 covers and what stays in the repo, so that the mapping is accurate.
57. As a mod author, I want one 1.2.0 release with `### Added` and `### Changed` entries, so that I can upgrade in one step and know what changed.
58. As a mod author, I want to know whether X4 orders a layer after an installed optional dependency, so that core and headhunter stop disagreeing about it.

## Implementation Decisions

### Contract

- Everything here is additive under ADR 0002: new options, a new check name, new subject kinds, new allowlist matchers and outcomes, a new top-level allowlist key, a new MCP tool, a new not-checked reason, and widened open enums. No `x4.env` key is added or changes meaning. It ships as one minor release, **1.2.0**.
- The main behaviour change is ADR 0005's: repos with a test extension have it judged by default. It goes under `### Changed`, as do the other behaviour changes: `checkPatches` and `checkReferences` reporting a broken judged file instead of turning `not-checked`, with judged layers' files decoded as strict UTF-8, and the plugin's skills and agent text.
- Each change to core's public types, MCP schemas or the allowlist format updates the contract lockfiles and published schemas.

### Strict `if`

- **The merge records two optional counts on an op outcome.** `ifMatched` is the number of nodes the `if` path matched, or the path inside `not(path)`. `guardAfter`, for a **guarded add** only, is the number of nodes at `path` after the op, whether it ran or was skipped. Both are additive fields, visible through `mergedFile` and `get_merged_file`. The merge's behaviour doesn't change: `if` is still evaluated by truthiness.
- **`judgeOutcomes` derives strict findings when `strictIf` is on**, across all runs, for ops in judged layers. They use a new finding subject kind `if`, carrying `problem` (`never-runs`, `ambiguous-if` or `guarded-add`), the op (layer, file, `sel`, `if`, op index) and the run ids where it happened:
  - `never-runs`: the op's outcome is `if-false` in every run where the op is reached.
  - `ambiguous-if`: `ifMatched` is greater than one in some run.
  - `guarded-add`: `guardAfter` isn't exactly one in some run.
- Strict findings in a judged layer are `unallowed`; outside one they are `info` with why `not-judged-layer`.
- Rejected: new `OpOutcome` kinds for these (they are judgements across runs, not merge outcomes), and lints (lints read one diff; these need the merge).
- **Where it's turned on:** `strictIf?: boolean` on `checkPatches` and on `check_patches`, plus a top-level `"strictIf": true` in `x4-allowlist.json`. An explicit option overrides the file. With it off, `if-false` stays `info` with why `if-false`, as today.
- **Allowlisting:** a new matcher `if`: `{ layer, file, sel, problem }` with `problem` one of `never-runs`, `ambiguous-if` and `guarded-add`, plus the usual reason, mirroring the `if` finding subject and the `file` matcher. The `op` matcher keeps its 1.1.0 shape. `if` entries are judged only with strict `if` on.
- Every new `sel` or `if` shape used in tests goes into the XPath corpus.

### Layer-files check

- **New check** `checkLayerFiles`, reporting a `CheckReport` with `check: "layer-files"`, and a new MCP tool `check_layer_files`. Its options mirror the other offline checks: stack, judged layers, allowlist. It runs offline only; the runner doesn't run it.
- **New finding subject kind `file`**: `problem`, layer, source (catalog or loose), game path, and line or byte offset where known.
- **Scope:** every shipped file of every judged layer. Judged layers default as for the other checks (after ADR 0005, the mod plus its test extension). Unjudged layers' files are never read.
- **Rules (v1):**
  1. Every `.xml` decodes as UTF-8 with a fatal decoder (`not-utf8`, with the byte offset) and is well-formed (`not-well-formed`, with the parser's reason and line).
  2. MD scripts (`md/*.xml` that aren't diffs): every element name is declared in the base install's `md.xsd` or `common.xsd` (`unknown-element`); the root is `<mdscript>` and its `name` equals the file name ignoring case (`script-name`); no two cues share a name (`duplicate-cue`).
  3. AI scripts (`aiscripts/*.xml` that aren't diffs): element names against `aiscripts.xsd` and `common.xsd`, and `<aiscript name>` equals the file name. No cue rule.
  4. `content.xml`: `id` equals the folder name (`content-id`).
- Element names only, never full content models. The schemas come from the base layer's `libraries/`. When `md.xsd` or `aiscripts.xsd` is missing, the element-name rule for that script kind is skipped; the check records that it was skipped as an `info` finding rather than failing.
- **Allowlisting:** a new matcher `file`: `{ layer, file, problem, reason }`. `not-utf8` and `not-well-formed` can't be allowlisted; an entry naming them is an allowlist error.
- **Left out:** `enabled` (repo policy; core exports `parseContentXml`, with `enabled` added to `ContentInfo`, so a repo can check it) and "required dependency mustn't be optional" (stays in the headhunter repo, pending the optional-dependency question below).

### Other checks meeting an unparsed judged file

- `checkPatches` and `checkReferences` skip an unparsed file in a judged layer and add one `unallowed` finding with subject kind `file`, problem `not-well-formed` (or `not-utf8`). The rest of the check runs.
- The fatal UTF-8 decode applies when reading judged layers' files for these checks too, so a non-UTF-8 judged file is reported, not silently repaired. Unjudged layers' files are decoded and skipped as now.
- `not-checked` stays for missing config, a broken install and a bad allowlist.

### Log judging

- `judge?: string[]` (layer ids) on `checkLog`, `judgeLog` and `read_log`.
- Omitted: every line is judged, as today.
- Given: a line owned by a layer outside the list becomes `info` with why `not-judged-layer`. A line no layer owns is still judged, and a `log` allowlist entry can accept it.
- The runner passes `judge` = the mod and its test extension, plus any layers `run` and `manual` name with `--judge <content ids>` (#192). Each must be a layer of the mod's stack, which puts it in the runner's log stack, so its lines are owned and judged, never unowned; any other id is refused before the game lock.
- `unowned?: "judge" | "info"` on `checkLog`, `judgeLog` and `read_log` (#193), independent of `judge`. `"judge"`, the default, keeps the rule above. `"info"` makes a line no layer owns `info` with why `unowned`, never matched against the allowlist, so a play session's engine and other-mod noise doesn't fail the check. A judged layer's error that names none of its names is unowned too and stops failing it; the option's docs say so.
- The runner passes `unowned: "info"` (#233). With every game test passing, real runs failed on 10 to 45 unowned lines from the engine and from mods outside the stack, which vary with the galaxy and the machine, so no allowlist could hold them. Its log stack is the mod's whole stack, so vanilla, DLC and dependency lines are already owned and `not-judged-layer`; only lines naming no layer become `unowned`. An error the mod causes that names none of its names no longer fails the run: accepted, since the `game-tests` check judges the tests and the line stays in the summary as `info`.

### Finding the mod and its test extension (ADR 0005)

- A folder holding both `content.xml` and `tests.xml` is a **test extension** and is never an `X4_MOD_PATH` candidate.
- The fallback looks at the root and one folder down first. Only when that finds no candidate does it search down to four folders, skipping dot-folders and `node_modules`.
- The test-extension search moves from the runner into core, with the runner's rule, and the runner uses core's.
- With exactly one test extension and no explicit stack, a check's default stack is top = the test extension, extra layers = [the mod], judged = [the mod, the test extension].
- With no explicit top, no `X4_MOD_PATH` and no candidate, a check is `not-checked` with a new reason `mod-not-found`, listing where core looked. The silent fallback to vanilla goes.
- The config report (`config` tool, `resolveConfig`) shows where the mod and test extension came from.
- No new `x4.env` key.

### Plugin text

- `patch-reviewer`, `x4-diff-patch`, `x4-md-cues` and `x4-aiscripts` learn `check_layer_files` and `strictIf`. The structural lint must pass. Any paid eval of the changes runs only after the owner approves its size.

### Outside the spec

- A separate question issue: does X4 order a layer after an installed **optional** dependency? Core says yes (its stack places a layer after any dependency in the stack, optional or not); headhunter's checker says no. Its answer may change core or headhunter later, but nothing here waits on it.

## Testing Decisions

Confirmed with the owner for this spec. The existing seams hold, and no new seam is added.

**What makes a good test here:** it drives a public entry point and asserts on what a consumer sees: report status, findings and their subjects, verdicts and whys, not-checked reasons, the merged file's outcomes, the runner's summary. It never asserts on internal modules or call order.

**Seams:**

1. **Core's public exports on `x4-modkit/testing` fake installs**, the main seam:
   - strict `if`: each of the three findings across several load orders, a guard true in only one order, the guarded-add count on both the run and skipped branches, judged versus unjudged layers, the allowlist outcomes, the `x4-allowlist.json` key and its override;
   - layer-files: every rule and problem, raw non-UTF-8 bytes (fake layers take bytes), diffs under `md/` left alone, missing schemas, unjudged layers' broken files ignored, the `file` matcher and its refusal of encoding and parse problems;
   - `checkPatches` and `checkReferences` on an unparsed or non-UTF-8 judged file;
   - discovery: nested mod, a repo that resolves today unchanged, a test extension excluded from candidates and stacked on the mod, `mod-not-found`;
   - `checkLog` and `judgeLog` with and without `judge`, including unowned lines;
   - `parseContentXml` with `enabled`.
2. **MCP tool calls through `connect`**: `check_layer_files`, `strictIf` on `check_patches`, the new counts on `get_merged_file`, `judge` on `read_log`, and the `config` tool's report.
3. **The runner CLI through `runner()` and the fake game**: the runner uses core's test-extension search and judges only the mod and its test extension's log lines.
4. **Existing gates**: the contract lockfiles and published schemas; `coverage.test.ts` gains named cases for the `file` and `if` subject kinds and the new problems; every new `sel`/`if` goes into the XPath corpus; the plugin's structural lint covers the skill and agent text.

**Regression cases from headhunter:** where a finding reproduces something `check.mjs` caught in headhunter's history, the harvest case is titled `x4-headhunter-swi-patch#<n>: …`.

**Not run:** paid evals, unless the owner approves one.

**Prior art:** `check-patches.test.ts` and `judge-outcomes.test.ts` (outcomes across runs), `malformed-files.test.ts` (broken files in unjudged layers), `config.test.ts` (fallback discovery), `judge-log.test.ts`, the MCP `*-tool.test.ts` files, and the runner's `run.test.ts`.

## Out of Scope

- Full content-model validation of MD and AI scripts against the XSDs; only element names are checked.
- Linting `content.xml`'s `enabled` flag, and "a required dependency mustn't be optional". Both stay in the headhunter repo.
- A general multi-extension config: several `X4_MOD_PATH` entries or a key listing extra and judged layers (rejected in ADR 0005).
- Running the layer-files check in the runner.
- Changing how the merge evaluates `if`; strict mode judges, it doesn't change the merge.
- Answering the optional-dependency question; it gets its own issue.
- Moving headhunter onto x4-modkit; that happens in the headhunter repo after 1.2.0.

## Further Notes

- **Ticket order:** the `repo-mapping.md` correction (the rewritten #117) is the last ticket, blocked by every other one. The plugin-text ticket needs the owner's approval before any eval.
- **Superseded issues:** #110–#116 are closed with a comment naming the tickets that replace them and this spec, so links from the headhunter repo still lead somewhere.
- **Facts checked against 1.1.0 before writing:** `judgeOutcomes` makes `if-false` info and keeps no tally across runs; the merge evaluates `if` by truthiness; a malformed judged file throws `install-xml-parse` in `checkReferences` and `checkPatches`, making the whole check `not-checked` (not, as #111 said, a silent skip); the decoder isn't fatal; the mod fallback looks only at the root and one folder down and falls back to vanilla; the runner's test-extension search goes four folders deep; `judgeLog` judges every line; `parseContentXml` doesn't read `enabled` and isn't exported.
- The glossary terms and ADR 0005 land in [#174](https://github.com/ecarlste/x4-modkit/pull/174).
