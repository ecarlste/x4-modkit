# 0002: Versioning and the contract gate

**Status:** Accepted, 2026-12-02
**Ticket:** [Release and versioning pipeline](https://github.com/ecarlste/x4-modkit/issues/17)
**Supersedes:** the "versions stay `0.x`" part of [ADR 0001](0001-toolchain-and-distribution.md)

## Context

ADR 0001 kept both packages at `0.x`, with a README notice that any minor release may break. The owner uses semver strictly: minors and patches never break the surface, and every incompatible change bumps the major. Mod repos (and later agents) depend on `x4-modkit` and on the MCP tools by version range, so a break that ships as a minor hits them silently.

MCP has no official contract-testing guidance. Tools that have appeared (mcpdrift, mcp-compat, mcp-contract, Bellwether) all commit a snapshot of `tools/list` and diff it in CI. For TS libraries, the usual equivalent is an api-extractor report.

## Decision

- **Lockstep strict semver from 1.0.0.** `x4-modkit` and `x4-mod-mcp` share one version and one `vX.Y.Z` tag. mcp depends on core at exactly that version. Any break of the contract bumps the major for both.
- **The contract** consists of:
  1. core's public types, including `x4-modkit/testing`;
  2. MCP tool names and their input and output schemas;
  3. the `x4.env` keys and their precedence;
  4. the `x4-allowlist.json` format;
  5. CLI and `npx` entry behaviour.

  These are not contract: merged XML content (it follows the game), log-line wording, near-match ranking and tool descriptions.
- **The contract gate** has two layers under `contract/`:
  1. **Lockfiles:** a `tools/list` snapshot, api-extractor reports and JSON Schemas for `x4.env` and the allowlist. Our own checker classifies each diff as breaking, additive or cosmetic. It takes direction into account: an input that accepts less is breaking, and so is an output that returns less or something different.
  2. **Replay:** the behavioural contract tests from the last release tag are run against the PR's code. They call MCP tools in-process against a fixture install and check `structuredContent` against `outputSchema`, and they use core the way a mod repo would.
- **A break is declared in the PR, and the version is bumped at release.** A PR that either layer finds breaking fails unless its changelog entry has `### Breaking`. The release script works out the bump from `## Unreleased`: major for Breaking, minor for Added, otherwise patch. The release workflow re-runs both layers against the last published tag and refuses a bump that is too small.

## Considered and rejected

- **Staying at `0.x` and treating `0.MINOR` as the breaking position** (npm's caret already does this): it is valid semver, but it is not the owner's contract. Starting at 1.0.0 means a major bump keeps the promise visibly.
- **Bumping the version in each PR:** two breaking PRs would make two majors, and PRs would conflict over `package.json`.
- **Treating description changes as breaking:** a description steers model behaviour, but it constrains no caller's code. A description change is reported as cosmetic and noted under `### Changed`.
- **Adopting one of the young MCP drift tools:** they are mostly Python and unproven. The in-repo checker is small.

## Consequences

- "Promising a stable API to outside users" is now in scope. The README's pre-1.0 notice is dropped.
- Majors may come quickly early on. That is accepted as the cost of an honest contract.

## Amendment: open enums

_2026-12-02, from [Report and error format](https://github.com/ecarlste/x4-modkit/issues/31)._ Some enums in contract outputs are **open**: `CheckReport.check`, `Finding.subject.kind`, `OpOutcome.kind`, `Finding.why`, `ModkitError.code` and `CheckReport.reason.code`. Consumers must handle values they don't know. The JSON Schemas mark them with `x-open-enum`, and the contract checker classifies widening an open enum as additive, not breaking. Every other enum (for example `verdict` and `status`) is closed, and widening it is a breaking change.

## Amendment: plugin skills and agents

_2026-12-05, from [Are skill names, agent names and rule ids contract](https://github.com/ecarlste/x4-modkit/issues/137)._ The Claude Code plugin's names join the contract as **item 6: plugin skill and agent names, and how each can be invoked.** This covers the plugin name and its MCP server key, which together form the `mcp__plugin_x4-modkit_x4-modkit__*` tool prefix. It also covers each skill's name, including whether the user and the model can invoke it, and each subagent's name. Callers depend on all of these: users type `/x4-modkit:<skill>`, mod repos name agents in their own agent docs, and permission allowlists match the tool prefix.

- **Breaking:** removing or renaming any of these names, or narrowing who can invoke a skill or agent.
- **Additive:** a new skill or agent.
- **Not contract:** skill and agent text (`SKILL.md` bodies, descriptions, agent prompts), adding or dropping rules, an agent's tool list, and **rule ids** such as `x4-diff-patch/root-replace-readd`. Rule ids appear only in prose output and in this repo's own eval cases. They are kept stable by convention, and renaming one is a `### Changed` entry.
- **Gate:** a `contract/plugin.json` lockfile snapshots the plugin name, the server key, the skill names with their invocation flags, and the agent names. The checker diffs it as above. Descriptions, prompts and rule ids stay out of the snapshot.
- **Evals sit outside the gate.** A model-graded score is neither deterministic nor free. The structural eval lint is an ordinary test under `npm test`. It fails local and CI builds, but it is not part of the contract gate.

## Amendment: the play config

_2026-12-16, from [Spec: the runner's install and play, and native Linux defaults](https://github.com/ecarlste/x4-modkit/issues/248)._ Item 4 widens to **the `x4-allowlist.json` and `x4-play.json` formats.** `x4-play.json` names a mod repo's play profile and the extensions switched on in it besides the repo's own mod. It gets a JSON Schema under `contract/`, gated like the allowlist's: a schema that accepts less is breaking.
