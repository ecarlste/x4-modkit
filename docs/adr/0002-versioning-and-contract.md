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
