---
name: release
description: Cut, merge, tag and publish the next lockstep release of x4-modkit, x4-mod-mcp and x4-mod-runner.
disable-model-invocation: true
---

# Release

Ship `## Unreleased` as the next `vX.Y.Z`, end to end, in one session. [`docs/releasing.md`](../../../docs/releasing.md) is the source of truth for every command, rule and recovery: read it first, then work through the steps below in order. Each step names the section it runs.

The release has two **gates**, where you stop and wait for the user's explicit go-ahead: after the dry run, and before the merge. Everything past the second gate publishes to npm and is a one-way door. When a command fails past it, stop and report what happened with the output; the recovery is the user's call, from **Cutting a release** and its fix-release note.

## 1. Preflight

- `## Unreleased` in `CHANGELOG.md` on `origin/main` has at least one entry.
- `gh pr list --state open`: show the user the open PRs and ask whether any should land first. Nothing else may merge between the cut and the release PR's merge.

**Done when** the user says nothing else is waiting.

## 2. Cut (gate 1)

Run step 1 of **Cutting a release**: a fresh `release/vX.Y.Z` worktree from `origin/main`, `npm ci`, then `npm run release -- --dry-run`. Name the branch after the version the dry run prints.

Show the user the version and the reason for the bump (the `### Breaking` or `### Added` section that set it, or patch), and stop.

**Done when** the user approves that version. Then run `npm run release` and `git push -u origin release/vX.Y.Z`.

## 3. Release PR

Open the PR titled `Release vX.Y.Z`, its body written with `/pr`: the Summary is the new `## [X.Y.Z]` changelog section, the Merge Danger a one-way door whose blast radius is npm consumers. It needs no `no-changelog` label: the changelog check accepts the release cut.

Wait for CI with `gh pr checks <number> --watch`. If the changelog check fails because an entry merged after the cut, re-cut from a fresh branch as **Cutting a release** step 2 says.

**Done when** every required check passes.

## 4. Merge and tag (gate 2)

Show the user the green checks and stop.

**Done when** the user gives the go-ahead to publish. Then, without pause (from the merge until `release.yml` ends, a fresh plugin install fails):

1. `gh pr merge <number> --merge`.
2. In the main checkout, which is on `main`: confirm it is clean, `git pull --ff-only`, then `npm run release -- tag` and `git push origin vX.Y.Z` (step 3 of **Cutting a release**).

## 5. Watch the publish

Find the `release.yml` run for the tag (`gh run list --workflow release.yml --limit 1`) and follow it with `gh run watch <id> --exit-status`. A failed run that published some packages completes when re-run: each publish skips a version npm already has.

**Done when** `npm view <package>@X.Y.Z version` answers for `x4-modkit`, `x4-mod-mcp` and `x4-mod-runner`. Report the version, the PR, the tag and the run to the user. The release worktree stays; the SessionStart hook lists it as safe to remove once its branch is gone.
