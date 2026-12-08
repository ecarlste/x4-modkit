# 0005: Finding the mod and its test extension

**Status:** Accepted, 2026-12-07
**Ticket:** [Config for a mod repo with several extensions](https://github.com/ecarlste/x4-modkit/issues/115)

## Context

When `X4_MOD_PATH` is unset, core falls back to the single `content.xml` at the repo root or one folder down. Under [ADR 0002](0002-versioning-and-contract.md), that fallback is contract, because it is part of the `x4.env` keys and their precedence. The headhunter repo keeps its mod at `patch/hh_swi_patch` and its test extension at `checks/hh_swi_checks`. Core finds neither, so every check quietly falls back to vanilla. The runner already finds a test extension on its own, up to four folders down: a folder holding both `content.xml` and `tests.xml`.

## Decision

- **A test extension is never a mod candidate.** A folder holding both `content.xml` and `tests.xml` is left out of the `X4_MOD_PATH` fallback.
- **Search deeper only when the first pass finds nothing.** The fallback still looks first at the root and one folder down. Only when that finds no candidate does it search down to four folders, skipping dot-folders and `node_modules`. A repo that resolves today resolves the same way.
- **Core finds the test extension**, with the runner's rule, and the runner uses core's search. With exactly one test extension, a check's default stack is top = the test extension, with the mod as an extra layer, and both are judged.
- **No mod is an answer, not vanilla.** With no explicit top, no `X4_MOD_PATH` and no candidate, a check is `not-checked` with reason `mod-not-found`, instead of checking vanilla.
- **No new `x4.env` key.** A repo with an unusual layout sets `X4_MOD_PATH`, or passes the stack.

## Considered and rejected

- **One deeper search from the start:** a repo that resolves today could find a second `content.xml` deeper down (a fixture, say) and fail with `config-ambiguous-mod-path`. That is a breaking change.
- **Several `X4_MOD_PATH` entries, or a key listing extra layers and judged layers:** the only multi-extension layout in the four repos is a mod plus its test extension, and the glossary already names that pair. A general list changes the meaning of a contract key for no current user.

## Consequences

- Repos with a test extension (pirates, bounty-hunter, headhunter) have it judged by their offline checks by default. A check that passed before can now fail on the test extension's own patches. This is a behaviour change, not a break, and is noted under `### Changed`.
