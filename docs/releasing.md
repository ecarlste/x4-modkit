# Releasing

The policy is set in [ADR 0002](adr/0002-versioning-and-contract.md): lockstep strict semver from 1.0.0, one `vX.Y.Z` tag for all three packages (`x4-modkit`, `x4-mod-mcp` and `x4-mod-runner`, joined by [ADR 0004](adr/0004-game-test-runner-package-and-game-lock.md)), and a contract gate. This page covers how the policy runs day to day.

## The contract gate

Everything lives under `contract/`:

| Path | What | Made by |
|---|---|---|
| `tools.json` | `tools/list` from an in-process server: names, titles, descriptions, annotations, input and output schemas | `npm run contract:update` |
| `plugin.json` | the Claude Code plugin's names under `plugin/`: plugin name, MCP server keys, skill names with whether the user and the model can invoke each, agent names | `npm run contract:update` |
| `api/*.api.md` | api-extractor reports for `x4-modkit`, `x4-modkit/testing`, `x4-modkit/zod` and `x4-mod-mcp`, read from the built `.d.ts` | `npm run contract:update` |
| `schemas/*.json` | core's published JSON Schemas (`x4.env`, allowlist, check reports, tool errors), copied from `packages/core/schemas/` | `npm run schemas -w packages/core`, then `npm run contract:update` |
| `runner/` | `x4-mod-runner`'s contract: `cli.json` (its bin, commands with their positionals and flags, and exit codes, from `COMMANDS` in `src/commands.ts` and `EXIT`), `run-summary.schema.json` (the `--json` output), `game-lock.json` (the lock protocol's file names, keys, heartbeat and token variable), `harness.json` (extension id, MD script and contract cues, read from the shipped harness), `log-grammar.json` (`LOG_GRAMMAR` and `LOG_RESULTS` in `src/harness.ts`) and `tests.xsd`, copied from `packages/runner/schemas/` | `npm run schemas -w packages/runner` for the summary schema, then `npm run contract:update` |
| `tests/` | the behavioural contract tests: MCP tools called in-process against fixture installs, core used the way a mod repo uses it, and the runner's bin run the way `npx x4-mod-runner` runs it | written by hand |

**Lockfile layer** (`npm run contract`, run in CI):
1. Builds the packages, regenerates the lockfiles and fails if the committed ones are stale.
2. Compares the lockfiles with the ones at the last release tag. `scripts/contract/classify.ts` classifies each difference as breaking, additive or cosmetic, taking direction into account:
   - **Inputs** (tool `inputSchema`, the allowlist, `x4.env`) must keep accepting what they accepted.
   - **Outputs** (tool `outputSchema`, reports, errors) must not return anything new or different. New fields are additive.
   - Adding a value to an enum marked `x-open-enum` is additive.
   - Description and title changes are cosmetic.
   - For `plugin.json`: a removed or renamed name, or a skill the user or the model can no longer invoke, is breaking. A new skill, agent or server key is additive. Skill text, agent prompts and rule ids aren't in the snapshot.
   - For `runner/cli.json` (an input): a removed command or flag, a flag newly required, restricted or no longer repeatable, a changed number of positionals and an exit code removed or given another meaning are breaking. A new command, an optional flag or an exit code added is additive.
   - For `runner/harness.json`, `log-grammar.json` and `game-lock.json`: other programs match these names and values, so a removed or renamed name (a cue, a log line form, a lock key) or a changed value is breaking, and a new one additive. `scripts/test/lockfiles.test.ts` also holds every line the shipped harness logs to the grammar.
   - For `runner/tests.xsd` (an input, line by line once comments and `xs:annotation` are gone): documentation changes are cosmetic, gaining only self-closed optional attributes or `minOccurs="0"` elements is additive, and anything else is breaking.
   - `runner/run-summary.schema.json` is an output, compared like core's report schemas.
   - For api reports: a removed export is breaking. A changed declaration is breaking unless it only gains optional members, it is an open type that only gains members, or it is a listed input type that only gains union arms. Open types are unions ending in `(string & {})`, `ModkitErrorDetailsMap` and `FindingSubject` (`OPEN_TYPES`). Input types describe only what a caller passes in, so accepting more is additive; the one listed is `AllowlistMatcher` (`INPUT_TYPES` in `scripts/contract/classify.ts`), which gains an arm per new matcher kind.
3. If anything is breaking, `## Unreleased` in `CHANGELOG.md` must have a `### Breaking` section.

Keep data tables out of the public types. For example, `MERGE_RULES` and `ID_KINDS` are exported as `readonly MergeRule[]` and `readonly IdKind[]`, not as `as const` literals. Otherwise every evidence edit would change a declaration.

The checker can't tell on its own whether a TypeScript type is an input or an output, so it treats any other changed declaration as breaking. If a change is really compatible, reshape it (for example, make the new member optional), add a type that is only ever an input to `INPUT_TYPES`, or declare it as breaking.

**Replay layer** (`npm run contract:replay`, run in CI): copies the last release tag's `contract/tests/` into `contract/.replay/` (gitignored) and runs it against the current code. These tests import only `x4-modkit`, `x4-modkit/testing`, `x4-modkit/zod`, `x4-mod-mcp`, `zod` and files inside their own folder, and run `x4-mod-runner` only by its package's `bin` (`runnerCli` in `helpers.ts`), so the old tests run against the new code. When you add a test, assert only on contract: shapes, codes, statuses and kinds. Never assert on wording.

Both layers skip their comparison while no `vX.Y.Z` tag exists. Pass `--base <ref>` to compare against another ref.

### Refreshing the lockfiles

After any change to the public surface (a new export, tool, schema field, or plugin skill or agent), run:

```sh
npm run schemas -w packages/core   # if core's published schemas changed
npm run contract:update
```

Commit the result. This applies to merges too: if a merge adds exports, re-run `npm run contract:update` on the merged branch and commit the lockfiles. CI fails on stale lockfiles.

## Cutting a release

A release goes through a PR like any other change: `main` takes no direct pushes (see [Branch protection](#branch-protection)).

1. In a fresh worktree made from `origin/main` (`git worktree add .claude/worktrees/release/vX.Y.Z -b release/vX.Y.Z origin/main`, then `npm ci`):

   ```sh
   npm run release -- --dry-run   # shows the version it would cut
   npm run release                # commits "Release vX.Y.Z" on this branch
   git push -u origin release/vX.Y.Z
   ```

2. Open a PR titled `Release vX.Y.Z` and merge it once CI passes. Any merge method works. Merge nothing else between cutting the release and merging it: a changelog entry merged meanwhile lands outside the cut, and the release PR's changelog check fails. Re-cut it from a fresh branch if that happens.
3. Straight after the merge, on a clean, up-to-date `main` (the main checkout is fine: tagging commits nothing):

   ```sh
   npm run release -- tag         # tags the commit that brought the release onto main
   git push origin vX.Y.Z
   ```

   Then watch `release.yml` through to the end.

`npm run release` (`scripts/release.ts`), on any branch but `main`:
1. Works out the bump from `## Unreleased`: `### Breaking` gives major, `### Added` gives minor, anything else gives patch.
2. Sets every version to the new one: the three package versions, mcp's and the runner's exact dependency on core, the workspace entries in `package-lock.json`, the plugin manifest's version, the `x4-mod-mcp@X.Y.Z` pin in `plugin/.mcp.json`, every `x4-mod-runner@X.Y.Z` pin in the game-test runner subagent's prompt (`plugin/agents/game-test-runner.md`), and the marketplace entry's `version` and `source.ref`.
3. Renames `## Unreleased` to `## [X.Y.Z] - date` and opens a fresh `## Unreleased` above it.
4. Commits `Release vX.Y.Z`. It doesn't tag.

`npm run release -- tag`, on `main`: reads the version from the package files, checks that every place agrees with it (as `verify` does) and that the tag doesn't exist yet, and puts an annotated `vX.Y.Z` tag on the first-parent commit that added the `## [X.Y.Z]` heading to `CHANGELOG.md`: the merge commit, the squash commit or the rebased release commit. A PR merged after the release stays out of the tag.

CI treats the release PR as a release. The changelog check accepts a `CHANGELOG.md` change that is exactly the release cut, and the contract gate, seeing a package version above the last release tag, judges the bump size as `release.yml` will (the PR's `## Unreleased` is empty by then). That judgement also holds on `main` between the merge and the tag.

**The first release** (when no `vX.Y.Z` tag exists yet) ships the version already in the files, `1.0.0`, without a bump.

On the tag, `.github/workflows/release.yml`:
1. Checks that every version, pin (the MCP server's and the runner subagent's) and ref agrees with the tag (`node scripts/release.ts verify vX.Y.Z`), and that the tag is on `main`.
2. Re-runs both gate layers against the previous release tag, and refuses a bump smaller than the changes need.
3. Runs typecheck and tests on Ubuntu and Windows.
4. Publishes `x4-modkit`, then `x4-mod-mcp` and `x4-mod-runner`, through npm trusted publishing (OIDC) with provenance. Each publish is skipped when npm already has that version, so re-running a failed workflow completes a partial release.

There is no prerelease channel. To fix a bad release, ship a fix release, then run `npm deprecate x4-mod-mcp@X.Y.Z "<why>"` (and the same for `x4-modkit` and `x4-mod-runner`).

## Branch protection

A repository ruleset, `main`, guards `main` for everyone, admins included (no bypass list):
- Changes arrive only through a pull request. No approval is required: GitHub doesn't let you approve your own PR.
- The PR's CI must pass: Conflict markers, Test (ubuntu-latest), Test (windows-latest), Lint, Plugin validate, Contract gate and Changelog entry. The ruleset matches checks by name, whichever workflow reports them: Changelog entry runs from `changelog.yml`, the rest from `ci.yml`. Rename a job and the ruleset must follow, or every PR waits for a check that never reports.
  - Changelog entry has its own workflow because it reruns when the `no-changelog` label is added or removed, and nothing else should. A label run of `ci.yml` would be the latest run for the commit, and any job it skipped would count as passing.
  - A PR whose every changed file is on the safe list in `ci.yml`'s `changes` job (`docs/`, the root guidance docs and a few more) skips Test, Lint, Plugin validate and Contract gate. They still report, as passing. Conflict markers and Changelog entry always run, and so does everything on a push or a manual run.
  - A required job can't be skipped by leaving it out: GitHub leaves a workflow skipped by a `paths` filter, or a check that never runs, pending forever. Skip it with a job-level `if:` instead, which reports as passing. A matrix job such as Test is the exception: it skips its steps, and its job-level `if:` must never be false. Users report that a skipped matrix job shows up under its unexpanded name, `Test (${{ matrix.os }})`.
- No force pushes, and `main` can't be deleted.

Tags aren't covered: `npm run release -- tag` pushes `vX.Y.Z` directly, and `release.yml` refuses a tag that isn't on `main`.

## The marketplace pins the release tag

`.claude-plugin/marketplace.json` lists the plugin with a `git-subdir` source, `{ url: "ecarlste/x4-modkit", path: "plugin", ref: "vX.Y.Z" }`, rather than the relative path `./plugin`. Claude Code resolves a relative-path source from wherever it fetched the marketplace, which is the tip of `main`. That would hand users the plugin folder from `main` with any unreleased changes, such as a skill that calls a tool not yet published. With `ref` set, users get exactly the plugin folder that shipped with the release. `npm run release` moves `ref` along with the version.

Two consequences follow:
- The marketplace can't install until the `v1.0.0` tag exists. That doesn't matter, because nothing is installable before the first npm publish anyway.
- From the release PR's merge to the end of `release.yml`, the plugin on `main` pins a `ref` and an `x4-mod-mcp` version that don't exist yet, so a fresh install fails. Tag and push straight after the merge, and watch the workflow through to the end.

## One-time bootstrap (a human, before v1.0.0)

npm trusted publishing can only be configured for a package that already exists. Do this once:

1. Claim both names on npm. Publish a placeholder of each package from a local checkout (`npm publish --workspace packages/core --access public`, then the same for `packages/mcp`), using a version below 1.0.0 such as `0.0.0-bootstrap`. Then deprecate both placeholders. Do not publish `1.0.0` by hand.
2. For each package on npmjs.com, go to **Settings → Trusted publishing** and add a GitHub Actions publisher with repository `ecarlste/x4-modkit`, workflow `release.yml` and environment `npm`.
3. In the GitHub repo settings, create the `npm` environment. Optionally, restrict it to `v*` tags and add required reviewers.
4. Within 2 days, cut the release through a PR and push its tag, so the first tagged release follows the bootstrap.

**A package added after v1.0.0** (`x4-mod-runner`) needs steps 1 and 2 for its own name before the first release that ships it: publish a deprecated `0.0.0-bootstrap` placeholder (`npm publish --workspace packages/runner --access public --tag bootstrap`) and add its trusted publisher. Otherwise `release.yml` publishes core and mcp and then fails on the runner; re-run it once the name is set up and it finishes the job.
