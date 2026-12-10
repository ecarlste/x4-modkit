# Repo → core mapping

This page shows where each tool in the four X4 mod repos (headhunter, bounty-hunter, pirates, ship-builder) lands in `x4-modkit` and `x4-mod-mcp`. Moving the repos onto the packages is out of scope here: this table only proves coverage, and later serves as the checklist for the move. The rows come from the spec's [Repo → core mapping table](spec/x4-modkit-core-and-mcp.md#repo--core-mapping-table). Each row points at the real export or tool and at the tests that pin its behaviour.

**Status:**
- **covered:** a core function or tool does the job.
- **replaced:** core does it differently by design.
- **repo-specific:** it stays in the repo, possibly built on core.
- **not covered**
- **planned:** a later spec covers it ([skills and agents spec](spec/x4-modkit-skills-and-agents.md)); the export and tests come with its implementation.
- **out of scope:** a later map.

**Regression cases.** The regression harvest ([#58](https://github.com/ecarlste/x4-modkit/issues/58)) turned real bugs from the four repos' tests and bug-fix commits into minimal fixture cases in `packages/core/test/harvest.test.ts`. Each test title starts with its source, such as `x4-swi-ship-builder#29: …`, and the case carries a `// from <repo>#<n>` comment. The Tests column names them by that prefix. Run `grep -rn "// from <repo>#" packages/*/test` to list one repo's cases. From now on, every core bug gets a failing fixture case before its fix.

Paths in the Tests column are relative to `packages/core/test/` (core), `packages/mcp/test/` (mcp) or `packages/runner/test/` (runner), and `evals/` paths to the repo root.

## headhunter

| Tool | Core / MCP | Status | Tests |
|---|---|---|---|
| `tools/offline-check/check.mjs`, `cli.mjs`: own-patch `sel` checks | `checkPatches({ stack: { top, extraLayers }, orders: "all" })` with HH and SWI as peers; MCP `check_patches` | covered | core `check-patches.test.ts` "checkPatches", "orders"; mcp `check-patches-tool.test.ts`; core `harvest.test.ts` "x4-headhunter-swi-patch#3", "x4-headhunter-swi-patch#21", "x4-headhunter-swi-patch#25", "x4-headhunter-swi-patch#32" |
| `check.mjs`: strict `if` lint | `checkPatches` with `strictIf` (per call, on MCP `check_patches`, or `"strictIf": true` in `x4-allowlist.json`): across all runs, an op in a judged layer whose `if` is false in every run is `never-runs`, and an `if` path (or the path inside `not(path)`) matching several nodes is `ambiguous-if`; both `unallowed`, accepted by `if` entries naming that problem. The counts are `ifMatched` on the op outcome (`mergedFile`, MCP `get_merged_file`). The relative-`if` lint (`DiffLint` kind `relative-if`) also applies | covered | core `check-patches.test.ts` "checkPatches with strict if"; `merged-file.test.ts` "if counts"; `diff-lint.test.ts` "a relative if"; mcp `check-patches-tool.test.ts` "strictIf …"; `get-merged-file-tool.test.ts` |
| `check.mjs`: guarded add leaves exactly one entry | `checkPatches` with `strictIf` and `orders: "all"`: a guarded add whose path holds zero or several nodes after the op, in any run, whether it ran or was skipped, is `guarded-add` (`guardAfter` on the op outcome) | covered | core `check-patches.test.ts` "checkPatches with strict if"; `merged-file.test.ts` "if counts"; core `harvest.test.ts` "x4-headhunter-swi-patch#5" |
| `check.mjs`: own files well-formed and strict UTF-8 | `checkLayerFiles` / MCP `check_layer_files`: every `.xml` a judged layer ships, loose or in a catalog, is `not-utf8` (with the byte offset) or `not-well-formed` (with the parser's reason and line); neither can be allowlisted. `checkPatches` and `checkReferences` report an unparsed judged file as the same `file` finding and check the rest | covered | core `check-layer-files.test.ts` "not-utf8 and not-well-formed …"; `check-patches.test.ts` "a judged diff that isn't well-formed …", "a judged file that isn't UTF-8 …"; `check-references.test.ts`; `malformed-files.test.ts`; mcp `check-layer-files-tool.test.ts`, `check-patches-tool.test.ts` |
| `check.mjs`: element names regex-collected from `md.xsd`/`common.xsd`; `<mdscript name>` matches the file; no duplicate cue names | `checkLayerFiles` / MCP `check_layer_files` over judged layers' MD scripts (diffs left to `checkPatches`): `unknown-element` against the base game's `md.xsd` and `common.xsd`, `script-name` ignoring case, `duplicate-cue`; AI scripts get the first two against `aiscripts.xsd`. Accepted by `file` entries. `schema` answers queries and validates nothing | covered | core `check-layer-files.test.ts` "unknown-element …", "script-name …", "duplicate-cue …", "elements-unchecked …"; mcp `check-layer-files-tool.test.ts` "lints MD and AI scripts …" |
| `check.mjs`: `checkUnitLookups`, `checkTextParens`, `checkCueConditions` | `checkLayerFiles` / MCP `check_layer_files` over judged layers' files, diffs included: `unit-lookup` (MD and AI scripts, also under `extensions/<folder>/`), `text-paren` (`t/*.xml` at the layer's top, a `replace` of a `<t>`'s `text()` included), `nonevent-cue` (cues written whole in MD scripts and diffs, also under `extensions/<folder>/`; a diff changing a cue elsewhere isn't seen). Accepted by `file` entries | covered | core `check-layer-files.test.ts` "unit-lookup …", "text-paren …", "nonevent-cue …", "unit-lookup and nonevent-cue judge a script or a diff for another extension …", "the file matcher allows text-paren, unit-lookup and nonevent-cue …" |
| `check.mjs`: `content.xml` `id` is the folder name | `checkLayerFiles` `content-id` | covered | core `check-layer-files.test.ts` "content-id …" |
| `check.mjs`: `content.xml` ships disabled | `parseContentXml` (exported) reads `enabled`; the policy stays in the repo | repo-specific (built on `parseContentXml`) | core `check-layer-files.test.ts` "parseContentXml" |
| `check.mjs`: a required dependency mustn't be optional | none: core orders a layer after any dependency in the stack, optional or not, pending [#185](https://github.com/ecarlste/x4-modkit/issues/185) | repo-specific | — |
| the mod at `patch/hh_swi_patch` and its test extension at `checks/hh_swi_checks` | `resolveConfig` finds both with no `x4.env` ([ADR 0005](adr/0005-finding-the-mod-and-its-test-extension.md)): the mod down to four folders when the root and one folder down hold none, the test extension (`content.xml` + `tests.xml`) never a mod candidate. With one test extension, the offline checks stack it on the mod and judge both; the runner uses the same search | covered | core `config.test.ts` "resolveConfig finding the mod and its test extension"; `check-patches.test.ts` "checkPatches default stack …"; mcp `config-tool.test.ts`, `check-patches-tool.test.ts` "check_patches tool default stack"; runner `run.test.ts` "finds a nested mod and its nested test extension …" |
| `check.mjs`: patching another mod's loose install | merge through `extensions/<folder>/`, keyed by folder name | covered | core `merge-layers.test.ts` "extension patching: extensions/<folder>/<rel>"; core `harvest.test.ts` "x4-headhunter-swi-patch#14", "x4-headhunter-swi-patch#21", "x4-headhunter-swi-patch#42" |
| `tools/offline-check/paths.mjs` | `resolveConfig`, `toNativePath` | replaced | core `config.test.ts`, `paths.test.ts` |
| `tools/offline-check/roster.mjs` (the patch's `$HunterFactions` list matches the test extension's Roster cue `$factions`) | none: `findId` finds definitions and references of one id, and never compares two list literals | repo-specific | — |
| `tools/offline-check/temp-tree.mjs` (test fixtures) | `x4-modkit/testing` (`fakeInstall`, `layer`, `diff`, `contentXml`) | replaced | core `testing.test.ts` |
| `tools/log-reader/cli.mjs` + `known-harmless.json` | `readLog`, `checkLog` / MCP `read_log` with `judge` = the mod and its test extension (as the runner passes it): other layers' lines are `info` with why `not-judged-layer`, unowned lines are still judged. `log` allowlist entries replace `known-harmless.json` (`where` folds into `reason`), but its `line` doesn't map to `example` as is: `example` must be a real line the pattern matches | covered | core `read-log.test.ts`, `check-log.test.ts` "judge keeps other layers' lines …", `judge-log.test.ts` "with judge …"; mcp `read-log-tool.test.ts` "judge …"; runner `run.test.ts` "the log check judges only the mod and its test extension …"; core `harvest.test.ts` "x4-headhunter-swi-patch#34" |
| the copy check and its `hh-copy` inline markers | none | repo-specific | — |
| `CODING_STANDARDS.md` diff rules (small ops on `@name`-keyed sels, attribute replaces, remove + add to wrap, no copies) | `x4-diff-patch` rules `name-keyed-sel`, `attribute-replace`, `add-beside`, `remove-and-add-to-wrap`; `no-copies` is taught but ungraded (judgement) | covered | `evals/x4-diff-patch/` cases tagged `source:x4-headhunter-swi-patch/CODING_STANDARDS.md`, `#29`; structural lint `scripts/test/plugin-lint.test.ts` |
| `selftest/`, `checks/hh_swi_selftest_*`, the `spec/42-self-test-runner` runner | `x4-mod-runner run --tier` + harness extension, tests declared in `tests.xml`; the `x4-modkit:game-test-runner` subagent runs a tier or explains a run record | covered | runner `run.test.ts` "run --tier", `harness.test.ts`, `tests-xml.test.ts`; `npm run test:real-game`; `evals/game-test-runner/` |
| `docs/agents/selftest-lessons.md`, `selftest-implementer.md` | `x4-md-cues` skill rules for the cue-timing and expression lessons (`self-reset-needs-delay`, `reset-listener-before-action`, `instantiate-relistening-subcue`, `subcue-delay-from-parent`, `nonevent-conditions-need-check`, `isoperational-not-exists`, `guard-orders-to-live-piloted`, `no-at-with-question`, `parenthesise-unit-lookup`, `readtext-existing-ids`); `x4-ingame-selftest` rules for the fixture and harness lessons (`credited-kill-strike`, `player-ship-via-faction-owner`, `min-hull-on-fixtures`, `fail-fast-missing-fixture`, `info-live-state`); the Head Hunter internals (hunter orders, `Hunter_Pick`, stale groups, spawn point, MoveDie) are not taught | partly (the Head Hunter internals stay repo-specific) | `evals/x4-md-cues/` and `evals/x4-ingame-selftest/` cases tagged `source:x4-headhunter-swi-patch/showcase-run-<n>` or `source:x4-headhunter-swi-patch/CODING_STANDARDS.md`; structural lint `scripts/test/plugin-lint.test.ts` |
| `tools/selftest/repo.test.mjs` (self-reset `<delay>`, `@`/`?`, credited kill) | `x4-md-cues/self-reset-needs-delay`, `x4-md-cues/no-at-with-question` and `x4-ingame-selftest/credited-kill-strike`; the repo's own lint stays, and its `Hunter_Pick` check is Head Hunter's own | partly (repo-specific remainder) | `evals/x4-md-cues/self-reset-needs-delay`, `evals/x4-md-cues/no-at-with-question`, `evals/x4-ingame-selftest/wingman-kill-credited` |

## bounty-hunter

| Tool | Core / MCP | Status | Tests |
|---|---|---|---|
| `tools/offline-check.ts` | `checkPatches` + `checkReferences` | covered | core `check-patches.test.ts`, `check-references.test.ts` |
| `offline-check/md-diffs.ts` | `checkPatches` | covered | core `check-patches.test.ts`; `merged-file.test.ts` "in-game diff-op cases (#14)"; core `harvest.test.ts` "x4-swi-bounty-hunter#46", "x4-swi-bounty-hunter#97" |
| `offline-check/references.ts`, `ids.ts`, `macros.ts` | `checkReferences` (macro, faction, ware, loadout and more), read from catalogs; `buildIdIndex`, `ID_KINDS` | replaced by catalog reading | core `check-references.test.ts`, `judge-references.test.ts`, `id-index.test.ts`, `text-references.test.ts`; core `harvest.test.ts` "x4-swi-bounty-hunter#97" |
| `offline-check/catalog.ts` | core catalog reader (`resolveStack`, `readSourceFile`, `listSourceFiles`) | covered | core `sources.test.ts` "reading a catalog" |
| `offline-check/well-formed.ts` | `checkLayerFiles` `not-well-formed` and `not-utf8` over the judged layers' files; `checkPatches` and `checkReferences` report an unparsed judged file as one `unallowed` `file` finding and check the rest (`not-checked` stays for missing config, a broken install or a bad allowlist). `mergedFile` throws `ModkitError` `install-xml-parse` | covered | core `check-layer-files.test.ts`, `check-patches.test.ts` "a judged diff that isn't well-formed …", `check-references.test.ts`, `malformed-files.test.ts`, `merged-file.test.ts` "input handling"; core `harvest.test.ts` "x4-pirates-life-mod#23", "x4-headhunter-swi-patch#42" |
| `offline-check/test-list.ts` | none | repo-specific | — |
| `offline-check/config.ts`, `tools/wsl-path.ts` | `resolveConfig`, `toNativePath` | replaced | core `config.test.ts`, `paths.test.ts` |
| `tools/validate-xml.ps1` (full XSD validation) | `schema` answers queries only; `diff.xsd` conformance lints; `checkLayerFiles` checks MD and AI script element names, not content models | not covered | core `schema.test.ts`; `diff-lint.test.ts` "diff.xsd conformance"; `check-layer-files.test.ts` "unknown-element …" |
| `tools/log/parse.ts`, `schema.ts`, `md.ts`, `generate.ts` (`[swibh]` event schema) | `readLog` gives the lines; the event schema stays in the repo | repo-specific | core `read-log.test.ts` |
| `tools/log/game-check*.ts`, T12 hooks | MD game tests in the repo's test extension (a hook sets state, a test checks it), run by `x4-mod-runner` | repo-specific (built on the harness extension) | — |
| `CapErrors` expected lines | none needed: `checkLog` with `judge` (the runner passes the mod and its test extension) reports lines another layer owns as `info`; a `log` allowlist entry otherwise | replaced | core `check-log.test.ts` "judge keeps other layers' lines …"; `judge-log.test.ts` |
| `tools/hunt-log*`, `playtest-log*`, `trial-log*` | none | repo-specific | — |
| `tools/run-game-tests.ps1`, `run-trials.ps1` | `x4-mod-runner run` / `manual`, judged by `checkLog` + `checkGameTests`; the `x4-modkit:game-test-runner` subagent reports a run | covered | core `check-log.test.ts`, `check-game-tests.test.ts`; runner `run.test.ts`, `manual.test.ts`; `evals/game-test-runner/` |

## pirates

| Tool | Core / MCP | Status | Tests |
|---|---|---|---|
| `tools/check-diff-patches.ts`, `tools/diff-patches/check.ts`, `patch.ts` | `checkPatches({ stack: [withoutSwi, full] })`: two stacks (`disabled` SWI vs full), judged together for staleness | covered | core `check-patches.test.ts` "two stacks judged together"; core `harvest.test.ts` "x4-pirates-life-mod#12", "x4-pirates-life-mod#34", "x4-pirates-life-mod#134", "x4-pirates-life-mod#157" |
| `tools/diff-patches/config.ts` (env + `deploy.config` + worktree discovery, `fromWindows`) | `resolveConfig`, `toNativePath` | replaced | core `config.test.ts` "resolveConfig in a worktree"; `paths.test.ts` |
| `KNOWN` list | `op` allowlist entries (`loadAllowlist`, `ALLOWLIST_SCHEMA`) | replaced | core `allowlist.test.ts`, `judge-outcomes.test.ts` |
| `AllowedErrors` in `run-game-tests.ps1` | `log` allowlist entries with `when.labels` | replaced | core `judge-log.test.ts`; `judge-outcomes.test.ts` "when"; core `harvest.test.ts` "x4-pirates-life-mod#187" |
| `tools/summarize-game-runs*` | `fileReadTrace` / `read_log` `trace`; run summaries stay in the repo | partly (repo-specific remainder) | core `read-log.test.ts` "fileReadTrace" |
| `tools/unpack-x4.ps1` | none needed: core reads catalogs | replaced by catalog reading | core `sources.test.ts` |
| `tools/run-game-tests.ps1` | `x4-mod-runner run --tier`; JUnit and Markdown via `--junit` / `--markdown`; the `x4-modkit:game-test-runner` subagent reports a run | covered | runner `run.test.ts` "run --tier", "run --junit", "run --markdown"; `evals/game-test-runner/` |
| `tools/game-lock.ps1`, `game-lock.sh` | the runner's game lock (protocol adopted unchanged) | covered | runner `game-lock.test.ts` |
| `-Repeat` and pass bars | none | out of scope (follow-up effort) | — |
| `load_order_after_swi`, `swi_only_run` | none | out of scope (new core check logic) | — |
| `tests/game/features/*.feature`, `check_test_plan.py` | none: test plans are the repo's own convention | repo-specific | — |
| `docs/research/aiscript-gotchas.md` | `x4-aiscripts` skill rules `narrow-handlers-first`, `shoot-at-in-visible-attention`, `abort-called-scripts-resume`; the shield-delay lesson and the probe-round notes are not taught (in-game tuning, workflow) | covered | `evals/x4-aiscripts/` cases tagged `source:x4-pirates-life-mod#205`, `#207`; structural lint `scripts/test/plugin-lint.test.ts` |
| first-run notes (`automated-game-testing.md`) | `x4-aiscripts/internal-params-without-text`; `x4-md-cues` rules `subcue-delay-from-parent`, `per-object-state-in-table`, `per-hit-damage-events`, `warp-after-spawn`, `weapon-group-zero`, `timewarp-factor-is-time`; `x4-ingame-selftest` rules `claim-needs-marine`, `fixed-loadout` and `hostile-before-attack` | covered | `evals/x4-aiscripts/internal-params-without-text`; `evals/x4-md-cues/` and `evals/x4-ingame-selftest/` cases tagged `source:x4-pirates-life-mod/first-runs-2026-10-20` |
| `docs/PROJECT.md` lowercase filenames, `tests/mod-xml.bats` (`--` in comments), `tests/python/test_texts.py` (parentheses) | `x4-diff-patch` rules `lowercase-file-names`, `no-double-hyphen-in-comments`, `escape-parentheses`; the repo's own checks stay | partly (repo-specific remainder) | `evals/x4-diff-patch/` cases tagged `source:x4-pirates-life-mod/docs/PROJECT.md`, `#23`, `#79` |
| `check-lowercase-paths`, `check-debug-tags`, `check-doc-*`, `check-settings-defaults`, `check-readme-settings` | none | repo-specific | — |

## ship-builder

| Tool | Core / MCP | Status | Tests |
|---|---|---|---|
| `extract/catalog.ts` | core catalog reader | covered | core `sources.test.ts` |
| `extract/loadOrder.ts` (incl. `config.swiFolder`) | `resolveStack`, `allowedOrders`; no SWI special case | replaced | core `stack.test.ts`; core `harvest.test.ts` "x4-swi-ship-builder#27" |
| `extract/merge.ts` | `mergedFile` and the rule table `MERGE_RULES` (first-wins append, `subst` before all `ext`, correct source order) | replaced | core `merge-layers.test.ts`, `merged-file.test.ts` "rules 1 and 2"; core `harvest.test.ts` "x4-swi-ship-builder#28", "x4-swi-ship-builder#29", "x4-pirates-life-mod#134" |
| `extract/patch.ts`, `extract/xml.ts` (fast-xml-parser, hand evaluator) | own DOM + fast path + npm `xpath` fallback (internal) behind `mergedFile` | replaced | core `xpath-fast-path.test.ts`, `merge-order.test.ts`, `merged-file.test.ts` "ops"; core `harvest.test.ts` "x4-swi-ship-builder#29" |
| **`patch.ts` selector subset: too narrow.** It rejects double-quoted literals, `contains`, `and`, `comment()` and `(…)[n]`, and drops comments | full XPath 1.0; each rejected form is a must-pass case in the corpus | replaced | core `xpath-corpus.ts` (used by `xpath-fast-path.test.ts`); core `harvest.test.ts` "x4-swi-ship-builder#29" |
| fail-fast on any patch miss | skip like the game; `checkPatches` with judged layer = SWI (`judge`) | replaced | core `check-patches.test.ts`, `judge-outcomes.test.ts`; core `harvest.test.ts` "x4-swi-ship-builder#48" |
| `extract/config.ts` `patchAllowlist`, `expectedDependencies` | `op` allowlist entries; dependencies from `content.xml` | replaced | core `allowlist.test.ts`, `stack.test.ts` |
| `extract/gameFiles.ts`, `neededFiles.ts` (SWI-specific file selection) | `listFiles` / `mergedFile` on demand; MCP `list_files` | replaced | core `merge-layers.test.ts`; mcp `list-files-tool.test.ts` |
| `extract/text.ts` (text resolution) | merge rule 4 (`mergedText`) + `findId` text kind (`textId`, `parseTextId`) | covered (text rendering stays in the repo) | core `merged-text.test.ts`, `text-references.test.ts`; core `harvest.test.ts` "x4-swi-ship-builder#48" |
| `extract/errors.ts`, `report.ts` | `ModkitError`, `CheckReport`, `formatReport` | replaced | core `check-patches.test.ts` "formatReport" |
| `.env` `X4_INSTALL_DIR`, `--x4` | `X4_PATH` via `resolveConfig` | replaced | core `config.test.ts` |
| `extract/testing/fixtureInstall.ts` | `x4-modkit/testing` | replaced | core `testing.test.ts` |
| `extract/transform.ts`, `ships.ts`, `equipment.ts`, `stations.ts`, `diff.ts`, `extract.ts`, `cli.ts` (snapshot) | none | repo-specific (built on `mergedFile`) | — |

## All repos

| Tool | Core / MCP | Status | Tests |
|---|---|---|---|
| `guard-main`, `worktree-status` hooks | none | out of scope (general dev-workflow hooks, not X4-specific) | — |
