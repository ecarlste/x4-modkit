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
| `check.mjs`: strict `if` lint | `if-false` outcome (info), plus the relative-`if` lint (`DiffLint` kind `relative-if`) | covered | core `merged-file.test.ts` "ops"; `diff-lint.test.ts` "a relative if"; `judge-outcomes.test.ts` "lints" |
| `check.mjs`: guarded add leaves exactly one entry | `checkPatches` over all orders, plus `findId` definitions and `shadowed` outcomes; any further assertion stays in the repo | partly (repo-specific remainder) | core `check-patches.test.ts` "orders"; `merge-layers.test.ts` "rule 3"; `id-index.test.ts`; core `harvest.test.ts` "x4-headhunter-swi-patch#5" |
| `check.mjs`: element names regex-collected from `md.xsd`/`common.xsd` | `schema(stack, { file, path \| sel })`; MCP `schema` | replaced | core `schema.test.ts`; mcp `schema-tool.test.ts` |
| `check.mjs`: patching another mod's loose install | merge through `extensions/<folder>/`, keyed by folder name | covered | core `merge-layers.test.ts` "extension patching: extensions/<folder>/<rel>"; core `harvest.test.ts` "x4-headhunter-swi-patch#14", "x4-headhunter-swi-patch#21", "x4-headhunter-swi-patch#42" |
| `tools/offline-check/paths.mjs` | `resolveConfig`, `toNativePath` | replaced | core `config.test.ts`, `paths.test.ts` |
| `tools/offline-check/roster.mjs` | `findId`; MCP `find_id` | covered | core `id-index.test.ts`; mcp `find-id-tool.test.ts` |
| `tools/offline-check/temp-tree.mjs` (test fixtures) | `x4-modkit/testing` (`fakeInstall`, `layer`, `diff`, `contentXml`) | replaced | core `testing.test.ts` |
| `tools/log-reader/cli.mjs` + `known-harmless.json` | `readLog`, `checkLog` / MCP `read_log`, and `log` allowlist entries (`where` folds into `reason`) | covered | core `read-log.test.ts`, `check-log.test.ts`, `judge-log.test.ts`; mcp `read-log-tool.test.ts`; core `harvest.test.ts` "x4-headhunter-swi-patch#34" |
| `hh-copy` inline markers | none | out of scope (repo-specific) | — |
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
| `offline-check/well-formed.ts` | `ModkitError` `install-xml-parse`, reported as `not-checked` by checks | covered | core `merged-file.test.ts`, `check-patches.test.ts`; core `harvest.test.ts` "x4-pirates-life-mod#23", "x4-headhunter-swi-patch#42" |
| `offline-check/test-list.ts` | none | repo-specific | — |
| `offline-check/config.ts`, `tools/wsl-path.ts` | `resolveConfig`, `toNativePath` | replaced | core `config.test.ts`, `paths.test.ts` |
| `tools/validate-xml.ps1` (full XSD validation) | `schema` answers queries only; `diff.xsd` conformance lints | not covered | core `schema.test.ts`; `diff-lint.test.ts` "diff.xsd conformance" |
| `tools/log/parse.ts`, `schema.ts`, `md.ts`, `generate.ts` (`[swibh]` event schema) | `readLog` gives the lines; the event schema stays in the repo | repo-specific | core `read-log.test.ts` |
| `tools/log/game-check*.ts`, T12 hooks | MD game tests in the repo's test extension (a hook sets state, a test checks it), run by `x4-mod-runner` | repo-specific (built on the harness extension) | — |
| `CapErrors` expected lines | none needed: `checkLog` reports lines naming another layer as `info`; an allowlist entry otherwise | replaced | core `check-log.test.ts` |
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
