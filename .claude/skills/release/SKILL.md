---
name: release
description: Cut, merge, tag and publish the next lockstep release of x4-modkit, x4-mod-mcp and x4-mod-runner.
disable-model-invocation: true
---

# Release

Ship `## Unreleased` as the next `vX.Y.Z`, end to end, in one session. [`docs/releasing.md`](../../../docs/releasing.md) is the source of truth for every command, rule and recovery, and its **Cutting a release** section is the procedure these steps run: read it first, then work through the steps below in order.

The release has two **gates**, where you stop and wait for the user's explicit go-ahead: after the dry run, and before the merge. Everything past the second gate publishes to npm and is a one-way door. When a command fails past it, stop and report what happened with the output, along with what `docs/releasing.md` says about it (re-running `release.yml`, or a fix release and `npm deprecate`): the recovery is the user's call.

## 1. Preflight

Run `gh pr list --state open`, show the user the open PRs, and ask whether any should land before the release.

**Done when** the user says nothing else is waiting.

## 2. Cut (gate 1)

`release.ts` cuts only on a branch, so the worktree starts on a placeholder branch and takes its version name once the dry run gives one:

1. `git worktree add .claude/worktrees/release/next -b release/next origin/main`, then `npm ci` inside it.
2. `npm run release -- --dry-run`. Show the user the version and the reason for the bump: the `### Breaking` or `### Added` section under `## Unreleased` that set it, or patch. **Gate 1:** wait for the user to approve that version.
3. `git branch -m release/vX.Y.Z`, `npm run release`, `git push -u origin release/vX.Y.Z`.

**Done when** `release/vX.Y.Z` is pushed with its `Release vX.Y.Z` commit.

## 3. Release PR

Open the PR titled `Release vX.Y.Z`, its body written with `/pr`: the Summary is the new `## [X.Y.Z]` changelog section, the Merge Danger a one-way door whose blast radius is npm consumers.

Wait for CI with `gh pr checks <number> --watch`. If the changelog check fails because an entry merged after the cut, close the PR and go back to step 2 from a fresh worktree, gate 1 included: the new cut may be a different version.

**Done when** every required check passes.

## 4. Merge and tag (gate 2)

**Gate 2:** show the user the green checks and wait for the go-ahead to publish. Then, without pause:

1. `gh pr merge <number> --merge`.
2. In the main checkout, which is on `main`: confirm it is clean, `git pull --ff-only`, then `npm run release -- tag` and `git push origin vX.Y.Z`.

**Done when** the tag is on origin.

## 5. Watch the publish

Find the `release.yml` run the tag started with `gh run list --workflow release.yml --branch vX.Y.Z` (retry for a minute while it has not appeared yet), then follow it with `gh run watch <id> --exit-status`.

**Done when** the run has succeeded and `npm view <package>@X.Y.Z version` answers for `x4-modkit`, `x4-mod-mcp` and `x4-mod-runner`. Report the version, the PR, the tag and the run to the user. The release worktree stays; the SessionStart hook lists it as safe to remove once its branch is gone.
