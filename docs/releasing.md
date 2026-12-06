# Releasing

The policy is set in [ADR 0002](adr/0002-versioning-and-contract.md): lockstep strict semver from 1.0.0, one `vX.Y.Z` tag for both packages, and a contract gate. This page covers how the policy runs day to day.

## The contract gate

Everything lives under `contract/`:

| Path | What | Made by |
|---|---|---|
| `tools.json` | `tools/list` from an in-process server: names, titles, descriptions, annotations, input and output schemas | `npm run contract:update` |
| `plugin.json` | the Claude Code plugin's names under `plugin/`: plugin name, MCP server keys, skill names with whether the user and the model can invoke each, agent names | `npm run contract:update` |
| `api/*.api.md` | api-extractor reports for `x4-modkit`, `x4-modkit/testing`, `x4-modkit/zod` and `x4-mod-mcp`, read from the built `.d.ts` | `npm run contract:update` |
| `schemas/*.json` | core's published JSON Schemas (`x4.env`, allowlist, check reports, tool errors), copied from `packages/core/schemas/` | `npm run schemas -w packages/core`, then `npm run contract:update` |
| `tests/` | the behavioural contract tests: MCP tools called in-process against fixture installs, and core used the way a mod repo uses it | written by hand |

**Lockfile layer** (`npm run contract`, run in CI):
1. Builds the packages, regenerates the lockfiles and fails if the committed ones are stale.
2. Compares the lockfiles with the ones at the last release tag. `scripts/contract/classify.ts` classifies each difference as breaking, additive or cosmetic, taking direction into account:
   - **Inputs** (tool `inputSchema`, the allowlist, `x4.env`) must keep accepting what they accepted.
   - **Outputs** (tool `outputSchema`, reports, errors) must not return anything new or different. New fields are additive.
   - Adding a value to an enum marked `x-open-enum` is additive.
   - Description and title changes are cosmetic.
   - For `plugin.json`: a removed or renamed name, or a skill the user or the model can no longer invoke, is breaking. A new skill, agent or server key is additive. Skill text, agent prompts and rule ids aren't in the snapshot.
   - For api reports: a removed export is breaking. A changed declaration is breaking unless it only gains optional members, or it is an open type that only gains members. Open types are unions ending in `(string & {})`, `ModkitErrorDetailsMap` and `FindingSubject`.
3. If anything is breaking, `## Unreleased` in `CHANGELOG.md` must have a `### Breaking` section.

Keep data tables out of the public types. For example, `MERGE_RULES` and `ID_KINDS` are exported as `readonly MergeRule[]` and `readonly IdKind[]`, not as `as const` literals. Otherwise every evidence edit would change a declaration.

The checker can't tell whether a TypeScript type is an input or an output, so it treats a changed declaration as breaking. If a change is really compatible, reshape it (for example, make the new member optional) or declare it as breaking.

**Replay layer** (`npm run contract:replay`, run in CI): copies the last release tag's `contract/tests/` into `contract/.replay/` (gitignored) and runs it against the current code. These tests import only `x4-modkit`, `x4-modkit/testing`, `x4-modkit/zod`, `x4-mod-mcp`, `zod` and files inside their own folder, so the old tests run against the new code. When you add a test, assert only on contract: shapes, codes, statuses and kinds. Never assert on wording.

Both layers skip their comparison while no `vX.Y.Z` tag exists. Pass `--base <ref>` to compare against another ref.

### Refreshing the lockfiles

After any change to the public surface (a new export, tool, schema field, or plugin skill or agent), run:

```sh
npm run schemas -w packages/core   # if core's published schemas changed
npm run contract:update
```

Commit the result. This applies to merges too: if a merge adds exports, re-run `npm run contract:update` on the merged branch and commit the lockfiles. CI fails on stale lockfiles.

## Cutting a release

On a clean, up-to-date `main`:

```sh
npm run release -- --dry-run   # shows the version it would cut
npm run release
git push --atomic origin main vX.Y.Z
```

`npm run release` (`scripts/release.ts`):
1. Works out the bump from `## Unreleased`: `### Breaking` gives major, `### Added` gives minor, anything else gives patch.
2. Sets every version to the new one: both package versions, mcp's exact dependency on core, the workspace entries in `package-lock.json`, the plugin manifest's version, the `x4-mod-mcp@X.Y.Z` pin in `plugin/.mcp.json`, and the marketplace entry's `version` and `source.ref`.
3. Renames `## Unreleased` to `## [X.Y.Z] - date` and opens a fresh `## Unreleased` above it.
4. Commits `Release vX.Y.Z` and creates an annotated tag.

**The first release** (when no `vX.Y.Z` tag exists yet) ships the version already in the files, `1.0.0`, without a bump.

On the tag, `.github/workflows/release.yml`:
1. Checks that every version, pin and ref agrees with the tag (`node scripts/release.ts verify vX.Y.Z`), and that the tag is on `main`.
2. Re-runs both gate layers against the previous release tag, and refuses a bump smaller than the changes need.
3. Runs typecheck and tests on Ubuntu and Windows.
4. Publishes `x4-modkit`, then `x4-mod-mcp`, through npm trusted publishing (OIDC) with provenance. Each publish is skipped when npm already has that version, so re-running a failed workflow completes a partial release.

There is no prerelease channel. To fix a bad release, ship a fix release, then run `npm deprecate x4-mod-mcp@X.Y.Z "<why>"` (and the same for `x4-modkit`).

## The marketplace pins the release tag

`.claude-plugin/marketplace.json` lists the plugin with a `git-subdir` source, `{ url: "ecarlste/x4-modkit", path: "plugin", ref: "vX.Y.Z" }`, rather than the relative path `./plugin`. Claude Code resolves a relative-path source from wherever it fetched the marketplace, which is the tip of `main`. That would hand users the plugin folder from `main` with any unreleased changes, such as a skill that calls a tool not yet published. With `ref` set, users get exactly the plugin folder that shipped with the release. `npm run release` moves `ref` along with the version.

Two consequences follow:
- The marketplace can't install until the `v1.0.0` tag exists. That doesn't matter, because nothing is installable before the first npm publish anyway.
- Between the push and the end of `release.yml`, the plugin pins an `x4-mod-mcp` version that npm doesn't have yet. Push `main` and the tag in one `git push --atomic`, and watch the workflow through to the end.

## One-time bootstrap (a human, before v1.0.0)

npm trusted publishing can only be configured for a package that already exists. Do this once:

1. Claim both names on npm. Publish a placeholder of each package from a local checkout (`npm publish --workspace packages/core --access public`, then the same for `packages/mcp`), using a version below 1.0.0 such as `0.0.0-bootstrap`. Then deprecate both placeholders. Do not publish `1.0.0` by hand.
2. For each package on npmjs.com, go to **Settings → Trusted publishing** and add a GitHub Actions publisher with repository `ecarlste/x4-modkit`, workflow `release.yml` and environment `npm`.
3. In the GitHub repo settings, create the `npm` environment. Optionally, restrict it to `v*` tags and add required reviewers.
4. Within 2 days, run `npm run release` on `main` and push the tag, so the first tagged release follows the bootstrap.
