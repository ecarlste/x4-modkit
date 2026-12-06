# Codebase

The seams and conventions to build on. Reviewers hold the code to [`CODING_STANDARDS.md`](../../CODING_STANDARDS.md).

## Commands

- `npm run typecheck`, `npm run lint`.
- `CI=1 npm test` runs the suite once. Plain `npm test` starts Vitest in watch mode.
- `npm run test:install` runs the opt-in real-install project against `X4_PATH` (never in `npm test` or CI). `-- --log <debuglog>` adds the game-log comparison, and `-- --update-digests` rewrites the committed digests.
- `npm run contract` checks the contract lockfiles under `contract/`. After changing a published schema, the tool list or a public export, refresh them: `npm run schemas -w packages/core`, then `npm run contract:update`. [`docs/releasing.md`](../releasing.md) covers the gate.
- `scripts/merge-into-integration.sh [--wait-ci] <branch> [integration-branch]` merges a ticket branch into a spec's integration branch, checks it (lint, typecheck, tests, contract gate and replay) and pushes it. The integration branch defaults to the branch's upstream. It works in `.claude/worktrees/<integration-branch>`, which it creates on first use and which stays until the spec is done. On a conflict, leftover conflict markers or a failing check it stops without pushing; fix it in that worktree, commit, and rerun. `--wait-ci` then waits for the pushed commit's CI run and fails if it fails.

## Layout

Core is `packages/core` (`x4-modkit`), mcp is `packages/mcp` (`x4-mod-mcp`), the runner is `packages/runner` (`x4-mod-runner`, a CLI only: no library exports), and `plugin/` holds the Claude Code plugin manifests. Each package exports its `src/` entry points under the `x4-modkit-source` condition, so tests and typecheck run on source with no build. Imports name the file with its extension: `./x.ts`.

## Test seams

A test drives only these: core's public exports (`x4-modkit`, `x4-modkit/testing`, `x4-modkit/zod`) on fake installs, MCP tool calls through `connect` in `packages/mcp/test/helpers.ts`, the runner's CLI through `runner` in `packages/runner/test/helpers.ts`, and an opt-in project against a real install. The one internal exception is the XPath fast path. Agree a `/tdd` seam inside this list: [Testing Decisions](../spec/x4-modkit-core-and-mcp.md#testing-decisions).

- **Fake installs:** `x4-modkit/testing` builds them with `fakeInstall`, `layer`, `contentXml` and `diff`. Hold the install with `await using`, and write `return await` inside that scope, so the install outlives the promise.
- **XPath:** add every new `sel`/`if` expression to `packages/core/test/xpath-corpus.ts`, where the fast path is diff-tested against the `xpath` fallback.
- **Real install:** `packages/core/test/install/*.install.test.ts`, on 8.00 + every installed DLC + SWI (`real-stack.ts`). Its files share one merge of every shipped file. Digests are in `digests.json`, keyed by X4 and SWI versions. Its helpers that need no install, such as `log-compare.ts`, are tested on fixtures in the core project.
- **Runner CLI:** `runner(args, { cwd, env })` spawns the CLI from source with a bare environment (home and XDG folders inside `cwd`; pass every key in `env`). Run it from `repo()`, a temp folder with `.git`, so config lookups stop there. The **fake game** (`test/fake-game/game.ts`) is a Node single executable that `test/global-setup.ts` builds once per run; `addFakeGame(folder, name)` hard-links it into a test's own fake install, and `X4_FAKE_GAME_SCRIPT` names its case script (`FakeGameScript`: log lines, waits, hang, exit, a first-launch `config.xml`, and a `snapshot` of paths it records in `started` with its args and `X4_GAME_LOCK_TOKEN`). `startGame` keeps one running. Only tests about X4 detection or the default exe name it `X4*`: on Windows the probe sees every `X4*` process, which is also why the runner project runs its files one at a time there.
- **Packed tarballs:** each package's `packed-bin.test.ts` packs through `packWorkspaces` (`scripts/pack.ts`), which takes turns on a lock so two packs never rebuild core's `dist/` at once.
- **Coverage:** `packages/core/test/coverage.test.ts` requires a named case for every merge rule, op kind, op-outcome kind and id kind. Harvested regression cases in `harvest.test.ts` are titled `<repo>#<n>: …`.

## Core

- **Config:** `resolveConfig(cwd, { args?, env?, pathHost? })` never throws; tests pass `env: {}` to keep the real environment out. `requireConfigKey` throws `config-missing-key`. `toNativePath` and the path hosts are in `src/paths.ts`.
- **Errors:** `ModkitError<C>` is in `src/errors.ts`. A new code is a key in `ModkitErrorDetailsMap` plus its entry in `MODKIT_ERROR_CODES`. `isModkitError(e, code?)` narrows.
- **Merge:** under `src/merge/`. `mergeDocument` is in `merged-file.ts`; the rule table `MERGE_RULES` in `rules.ts` gives each rule a status and its evidence. The XPath fast path is `src/xml/fast-path.ts`.
- **Id kinds:** the table is `ID_KINDS` in `src/id-kinds.ts`.
- **Checks:** `src/check-runs.ts` resolves what every check shares: config, stacks and top layer, load orders and their run ids, the allowlist. `src/report.ts` has `FindingSet`, `EntryUsage`, `buildReport` and `formatReport`.
  - To add a finding subject kind: a member of `FindingSubject` and a case in `describeSubject` (`src/report.ts`), and its schema plus a `SUBJECT_KINDS` entry in `packages/core/scripts/schemas.ts`.
  - To add an allowlist matcher: `AllowlistMatcher` and `MATCHERS` in `src/allowlist.ts`, and `matchers` in `packages/core/scripts/schemas.ts`.

## MCP tools

Each tool is `packages/mcp/src/tools/<name>.ts` exporting `register…Tool(server, context)`, called from `src/server.ts`. The shared plumbing, all under `src/tools/`:

- `withModkitErrors` (`errors.ts`) wraps every tool body, turning a `ModkitError` into a tool error.
- `stack.ts`: `stackInput`, `stackSummary`, and `stackFromInput(context, …)`, which resolves through the cache (`context.stacks`). Cache a derived result with `context.stacks.memo`.
- `paging.ts`: `limitInput`, `cursorInput`, `encodeCursor`/`decodeCursor`, `pageLists`.
- `check-tool.ts`: `checkInput`, `judgedRunsInput`, `checkOptions`, `pageReport`, `pagedReportSchema`.
- `open-enum.ts`: `idKind`, `opOutcomeKind`, built on `openEnum` from `x4-modkit/zod`.
- Every path argument goes through `context.nativePath`.

## Runner

`packages/runner/src`: `bin.ts` → `cli.ts` (`main(argv, io)` dispatches commands; anything thrown before a run exits 2). Exit codes are `EXIT` in `exit-codes.ts`; throw `CouldNotRun` for a refusal outside preflight.

- **Settings:** `resolveSettings(cwd)` (`settings.ts`) reads core's `runnerKeys` and applies the runner's defaults: `X4_EXE`, `X4_PROFILE_ROOT` (Documents from the registry, through interop on WSL: `windows.ts`), `X4_TEST_PROFILE_ID` (`DEFAULT_TEST_PROFILE_ID`) and `X4_RUN_ARCHIVE`.
- **Process seam:** `process.ts`. `planLaunch(exe, host)` returns a `ProcessSide` (`running`, `launch`, `kill`) or a refusal. A Windows executable (`MZ`) gets the Windows side (`tasklist`/`taskkill`, `.exe` through interop on WSL) and is refused on plain POSIX; anything else gets the POSIX side, which exists for the fake game and sees only processes of that very exe.
- **Preflight:** `preflight(settings, { cwd })` (`preflight.ts`) only looks, collecting every refusal and warning; `formatPreflight` renders it.
- **`tests.xml`:** `findTestExtensions(cwd)` (`test-extension.ts`) finds the folder holding both `content.xml` and `tests.xml`. `readTestsXml` (`tests-xml.ts`) returns a `TestPlan` or every problem; its `ELEMENTS` table is the twin of the published `schemas/tests.xsd`. A new rule is a case in `test/tests-xml-cases.ts`, marked `xsd: false` when the schema can't express it: `tests-xsd.test.ts` checks the XSD agrees on every case. `killLimit` and `holdEstimate` take a plan and a tier.
- **Manual run:** `manual.ts` `manualRun(settings, { cwd, env, out, log, json })`: lock, `preflight`, `undoLeftoverDeploy` (recorded as the summary's `leftoverDeploy`), `prepareTestProfile` (`profile.ts`, with the test extension on), `deploy` of the mod and the repo's test extension, launch with `launchArgs`, wait (exit first, then the log, every `POLL_MS`), copy the log into the record, clean up, let the lock go, then `checkLog` and the summary. `catchInterrupts` (`interrupt.ts`) holds SIGINT/SIGTERM from the lock taken to the end, stops the game through `ProcessSide.stop`, and re-raises the signal after cleanup.
- **Deploy:** `deploy.ts`. `deploy(install, sources)` takes `{ id, folder, disable? }` per extension (`disable` forces `enabled="0"` in the copy's `content.xml`: the test extension and harness), writes `x4modkit.deploy.json` first, stashes whatever has a target's name into `x4modkit.stash/<run id>/`, then copies behind a `.x4modkit-deploy` marker. Its `cleanup()` and `cleanUpLeftoverDeploy(install)` (the `clean` command) share one undo: delete only listed folders whose marker matches, restore stashes, delete the manifest last, and return a `CleanupReport` (`formatCleanup`). The deploy's run id comes from the runner's clock at deploy time; the record's run id comes later, from the log.
- **Run record:** `run-record.ts`: `RunSummary` (bump `RUN_SUMMARY_VERSION` for a change a reader must know about), `startRunRecord` (never reuses a folder), `writeRunSummary`, `findRunRecord`, `attachHumanResult`. `schemas/run-summary.schema.json` is generated by `npm run schemas -w packages/runner` (`scripts/schemas.ts`, zod checked against the TS types, embedding core's stack and log-report schemas); `test/published-schemas.test.ts` fails when it is stale. Tests read every summary through the schema (`readSummary` in `test/manual.test.ts`).
- **Game lock:** `game-lock.ts`, pirates' protocol unchanged (contract). `takeGameLock(install, { what, settings, env, cwd, log })` joins the line and resolves to a `GameLock` once held; hold it with `await using`. It throws `CouldNotRun` past `X4_GAME_LOCK_WAIT`. Pass `lock.childEnv(env)` to a child process (the token, plus `WSLENV`) so a tool it starts shares the hold. `describeGameLock` is the `lock` command. Settings are `settings.lock` (seconds).

## Plugin skills, agents and evals

Skills are `plugin/skills/<name>/SKILL.md`, agents `plugin/agents/<name>.md`, and eval cases `evals/<skill-or-agent>/<case>/` (never shipped). `scripts/plugin/read.ts` reads them as data; `scripts/plugin/lint.ts` is the structural lint, run by `scripts/test/plugin-lint.test.ts`, which also lints the repo's own files.

- **Rules:** every bullet under a skill's `## Rules` heading starts with its id, `` - `slug`: Imperative, because reason. ``; add ` (ungraded)` after the id for a rule no offline case can grade. It is cited as `<skill>/<slug>`.
- **Cases:** `prompt.md` frontmatter carries `plugins: ["../../../plugin"]` (the suite sits outside the plugin), one `source:` tag and a `rule:<skill>/<slug>` tag per rule it exercises. Every graded rule needs a case. Check a suite loads, for free, with `claude plugin eval --trust-plugin --no-publish --case none .` from the repo root.
- **Writing cases:** a case whose task is to write files (the `x4-ingame-selftest` suite) adds a `case.yaml` whose `context.scaffold_script` builds the files it starts from, grants `Write` and `Edit` in `allowed_tools`, and grades the written file with `target: {source: file, path: <path>}` (or `focus:` for an `llm` rubric): `target: files` lists only the paths a run created. Check each contains-grader fails on the untouched scaffold, so it can tell a change from none.
- **Agents:** `plugin/agents/<name>.md`, cited as `x4-modkit:<name>`, with `model: inherit`. A `tools` list without Edit or Write, MCP tools as `mcp__plugin_x4-modkit_x4-modkit__*` (the bare `mcp__x4-modkit__*` resolves to nothing), and `skills:` entries by their full `x4-modkit:<skill>` name; the lint checks all three. Plugin agents ignore `permissionMode`, `hooks` and `mcpServers`, so any further confinement (Bash to git reads, say) lives in the prompt. The prompt holds procedure and output shape; the preloaded skill holds the X4 rules it cites.
- **Agent cases:** `evals/<agent>/<case>/` with a `case.yaml` whose `context.scaffold_script` names a `scaffold.sh` in the case (a path, not inline bash) that builds the workspace, per-case mocks under `mocks/x4-modkit/`, and graders: a `tool_used: Agent` indicator on `x4-modkit:<agent>` with `arm: with-only`, a `regex` for the cited rule id with `target: trace` (it sees the subagent's report, however the main thread relays it), an `llm` rubric over the reply, and `tool_used` Edit and Write at `max: 0`. Check graders and mocks load, for free, with `claude plugin eval --trust-plugin --no-publish --eval-dir evals --case <case> --runs 1 --ablation none --max-cost-usd 0 --scaffold .`: the `--case none` check reads only `prompt.md`.
- **Contract:** `contract/plugin.json` snapshots the plugin's names (`pluginSnapshot`); a new skill or agent needs `npm run contract:update`.
- **Paid runs:** `npm run evals [-- --case <name> | --tag <tag>]` (`scripts/evals/run.ts`) runs the suites for real, with scaffolds on, Write and Edit granted, and Bash granted for git only (which needs the OS sandbox: `bubblewrap` and `socat` on Linux), capped by `--max-cost-usd` (default 10) with pinned agent and judge models, then applies the pass bar (`scripts/evals/pass-bar.ts`, also `npm run evals:bar -- <aggregate-result.json>`) and exits 1 when a suite misses it. The "Evals (paid)" workflow does the same, on dispatch only. A PR changing a `SKILL.md` or agent prompt pastes the summary (the PR template's checklist). Evals stay outside the release gate and `npm test`; the bar's own tests run on fixture reports.
