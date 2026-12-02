# 0001: Toolchain and distribution

**Status:** Accepted, 2026-12-01
**Ticket:** [Package shape, runtime and distribution](https://github.com/ecarlste/x4-modkit/issues/2)

## Context

The four X4 mod repos (headhunter, bounty-hunter, ship-builder, pirates) each grew their own toolchain. Their test runners, TS versions, `@types/node` majors and tsconfig targets all differ, and none of them declares an engine. Several of those settings are wrong for Node 26: `@types/node@^24` hides newer APIs, `target: "es2024"` lowers syntax that Node runs natively, and `allowImportingTsExtensions` + `noEmit` can't emit a publishable package.

x4-modkit sets the standard toolchain. The four repos convert to it later (out of scope here). It has to serve three kinds of consumer:

- the mod repos, which install core as a library, in CI too;
- Claude Code, through `claude plugin install`;
- other MCP harnesses (Cursor, Codex, Claude Desktop, VS Code).

Facts that constrained the choice:

- Node refuses to strip types from files under `node_modules`, so a package that ships raw `.ts` only works through a `file:` symlink, and that breaks in CI.
- npm can't install a single package from a subfolder of a git repo.
- Claude Code's plugin install runs `npm ci` only for registry dependencies pinned in a lockfile. It copies only the plugin folder.
- Across harnesses, the usual way to launch a Node MCP server is `npx -y <package>`.

## Decision

- **Shape:** an npm workspace with `packages/core` (`x4-modkit`), `packages/mcp` (`x4-mod-mcp`, which depends on core and adds the MCP SDK) and `plugin/`. The repo root is also a Claude Code plugin marketplace (`.claude-plugin/marketplace.json`).
- **Runtime:** ESM only, `engines.node: ">=26"`, with `.nvmrc` set to `26` and read by CI. Source is TypeScript limited to erasable syntax, so it runs directly under Node 26 in development.
- **TypeScript:** TS 7 and `@types/node@^26`. The tsconfig uses `module: "nodenext"`, `target`/`lib: "esnext"`, `strict`, `erasableSyntaxOnly`, `verbatimModuleSyntax` and `rewriteRelativeImportExtensions` (imports are written as `./x.ts`), and emits declarations. `tsc --noEmit` runs as its own `typecheck` script.
- **Tests:** Vitest, with `"test": "vitest"`. It watches in a terminal and runs once in CI. A single root config covers both packages through `test.projects`.
- **Distribution:** both packages are published to npm from CI when a tag is pushed, as compiled JS + `.d.ts`. Versions stay `0.x`, and each README says the API may change in any minor release before 1.0. Mod repos depend on `x4-modkit` with a `^0.x` range.
- **Plugin:** an MCP-only plugin whose `.mcp.json` runs `npx -y x4-mod-mcp@<pinned version>`. Users install it with `claude plugin marketplace add ecarlste/x4-modkit` and then `claude plugin install x4-modkit`. Later efforts add skills, agents and hooks to this same plugin.

## Considered and rejected

- **`node --test`** (used by three of the four repos): Vitest is the owner's standard across projects. Vitest still runs the tests on Node 26, so no runtime features are lost.
- **Shipping raw `.ts`:** it only works through `file:` links, which break CI and fresh clones.
- **A loader (ts-node, tsx):** Node 26's native stripping makes a loader unnecessary, and ts-node's ESM support is a source of friction.
- **GitHub Release tarballs or GitHub Packages instead of npm:** tarball URLs can't take semver ranges and have to be bumped by hand. GitHub Packages needs an auth token even to install public packages. Neither fits the `npx` convention that other harnesses use.
- **Bundling the MCP into one committed JS file for the plugin:** it works without npm, but it adds a second build path just to avoid the one channel every consumer already uses.
- **One package with an `x4-modkit/mcp` subpath:** every mod repo would pull in the MCP SDK.
- **One repo per npm package:** mcp is a thin layer over core, so most changes cross the boundary. Separate repos would turn each of those into a sequence: release core, bump mcp, open a second PR. mcp's CI also couldn't test against unreleased core, and the plugin would need a home in another repo. With two packages, a workspace needs only one plain CI workflow, and both packages can use npm trusted publishing from it. Splitting later is cheap (`git subtree split`), so this is a two-way door.

## Consequences

- npm publishing moves into scope. A stable API for outside users stays out of scope until 1.0.
- Release CI has to publish both packages and bump the version pinned in `plugin/.mcp.json` and the plugin manifest in the same release.
- `enum`, `namespace` and constructor parameter properties are off-limits in source.
- This ADR is the reference when the four repos are converted.
