# x4-modkit

Build and check X4: Foundations mods against the real game, its DLC and total conversions such as SWI. Everything is read straight from the install's catalogs, with no unpacking.

![A terminal: a mod's diff selects the ware id energycels, a typo; the patches check FAILs with an unallowed no-match finding; sed fixes the id; the check PASSes; the merged prices show which layer set each one.](docs/demo/gif/demo.gif)

<sub>Core's `checkPatches` on a tiny fake install. `check-patches.ts` and `merged.ts` are a few lines each around the library, not shipped commands. `npm run demo:gif` renders this.</sub>

- **`x4-modkit`** (core): a Node library. It merges any game file through the layer stack the way the game does, with provenance and an outcome for every diff op. It also checks patches, references and debug logs against an allowlist, and answers schema and id lookups.
- **`x4-mod-mcp`**: an MCP server that offers the same features as read-only tools for agents: `config`, `stack`, `list_files`, `get_merged_file`, `check_patches`, `check_references`, `check_layer_files`, `find_id`, `schema` and `read_log`.
- **The `x4-modkit` Claude Code plugin**: runs `x4-mod-mcp` for you.

**Demo:** Claude, with the plugin, runs `check_patches` on a real SWI patch, finds a diff selector that matches nothing, fixes it and checks again.

<details>
<summary>The transcript (one recorded session, trimmed)</summary>

<!-- demo:start (npm run demo:render writes this block) -->

> Check this mod's patches against SWI, fix anything that's broken, then check again.

<sub>Claude Code (claude-opus-5-5) with the x4-modkit plugin 1.2.0, in [ecarlste/x4-headhunter-swi-patch@3afdf25](https://github.com/ecarlste/x4-headhunter-swi-patch/tree/3afdf25b2ff8704f40e61a86461e8e1f632eefd2), which depends on the published x4-modkit 1.2.0. One selector was broken on purpose before the session. Recorded 2026-12-10.</sub>

_Read `docs/agents/building.md` · loaded the `x4-modkit:x4-diff-patch` skill_

**● check_patches** `{"orders":"all"}`

```text
patches check: FAIL (1 unallowed, 2 info) in 28 load orders
unallowed no-match: hh_swi_patch extensions/chillheadhunter/md/headhuntermd.xml:12 <replace sel="//cue[@name='Speeky']/@instantiate"> matched 0, in all 28 load orders
```

_Read `patch/hh_swi_patch/extensions/chillheadhunter/md/headhuntermd.xml`_

**● get_merged_file** `extensions/chillheadhunter/md/headhuntermd.xml` `//cue[contains(@name,'peek') or contains(@name,'Speek') or contains(@name,'Speak')]`

→ 1 match: `<cue name="Speaky" instantiate="true">`

The only failing op is a typo: `Speeky` should be `Speaky`. That cue exists on the merged file, and the other ops already target it by that name.

**● Edit `patch/hh_swi_patch/extensions/chillheadhunter/md/headhuntermd.xml`**

```diff
- @name='Speeky']
+ @name='Speaky']
```

**● check_patches** `{"orders":"all","limit":10}`

```text
patches check: PASS (0 unallowed, 2 info) in 28 load orders
```

The patches now pass against SWI. One thing was broken and I fixed it.

_(The rest of Claude's summary is trimmed.)_

<!-- demo:end -->

</details>

Both packages need **Node 26 or later**.

## Install

### Claude Code plugin

```sh
claude plugin marketplace add ecarlste/x4-modkit
claude plugin install x4-modkit@x4-modkit
```

**Turn on auto-update for the marketplace.** In Claude Code, run `/plugin`, open **Marketplaces**, select `x4-modkit` and choose **Enable auto-update**. Each release pins the plugin to an exact `x4-mod-mcp` version. Without auto-update you stay on the version you installed until you update it yourself (see [Update](#update)).

### Any other MCP harness (Cursor, Codex, Claude Desktop, VS Code…)

Run the server with `npx`, from the mod repo's folder:

```json
{
  "mcpServers": {
    "x4-modkit": { "command": "npx", "args": ["-y", "x4-mod-mcp"] }
  }
}
```

Pin a version (`x4-mod-mcp@1.2.3`) if you want updates only when you choose them. The server works out its config from the folder it starts in (see [Configure](#configure)), so start it in the mod repo.

### The library, in a mod repo

```sh
npm install --save-dev x4-modkit
```

```ts
import { checkPatches, formatReport } from "x4-modkit";

const report = await checkPatches({ cwd: process.cwd() });
console.log(formatReport(report));
process.exitCode = report.status === "pass" ? 0 : 1;
```

`x4-modkit/testing` builds fake installs, with real `.cat/.dat` pairs, for a repo's own tests. `x4-modkit/zod` has `openEnum` for zod schemas that mark open enums the way modkit's do (it needs `zod` v4). The JSON Schemas for the allowlist, the check reports, tool errors and `x4.env` ship as `x4-modkit/schemas/*.json`.

## Update

Check [CHANGELOG.md](CHANGELOG.md) before you move to a new major version: breaking changes are listed under `### Breaking`.

### Claude Code plugin

With auto-update on, Claude Code picks up each release by itself. Without it:

```sh
claude plugin marketplace update x4-modkit
claude plugin update x4-modkit@x4-modkit
```

Restart Claude Code to load the new version.

### `npx x4-mod-mcp`

Unpinned (`npx -y x4-mod-mcp`), npx checks the registry each time the server starts and fetches a newer release if there is one. A copy of `x4-mod-mcp` installed in the mod repo or globally takes priority, so update that copy instead. Pinned (`x4-mod-mcp@1.2.3`), change the version in your MCP config. Either way, restart the MCP client or the server so the new version runs.

### The library

```sh
npm install --save-dev x4-modkit@latest
```

`npm update x4-modkit` stays inside the range in `package.json`, so it won't cross a major version.

## Configure

Copy [`x4.env.example`](x4.env.example) to `x4.env` in the mod repo (it is gitignored) and set:

| Key | What |
|---|---|
| `X4_PATH` | The game folder: the base game's catalogs plus `extensions/`. |
| `X4_MOD_PATH` | The mod under development, a folder holding `content.xml`. Optional when the repo has a single `content.xml` at its root or one folder down, else down to four folders. A test extension (a folder with `content.xml` and `tests.xml`) is never the mod; with one, the offline checks stack it on the mod and judge both. |
| `X4_LOG` | The debug log of one launch, for `read_log` and `checkLog`. |

Precedence, highest first:
1. explicit arguments;
2. the environment;
3. the repo's `x4.env`;
4. the main checkout's `x4.env` (from a git worktree);
5. `$XDG_CONFIG_HOME/x4-modkit/x4.env` (default `~/.config`), which is the place to set `X4_PATH` once for every repo.

Windows paths work from WSL, and `/mnt/…` paths work from Windows.

Allowed findings go in `x4-allowlist.json` at the repo root, and each entry needs a `reason`. The format is in `x4-modkit/schemas/allowlist.schema.json`.

## Versioning

Both packages share one version and follow strict [semver](https://semver.org/): a minor or patch release never breaks the contract, so a caret range is safe. The contract covers:
- core's public types (including `x4-modkit/testing` and `x4-modkit/zod`);
- MCP tool names and their input and output schemas;
- the `x4.env` keys and their precedence;
- the allowlist format;
- `npx` entry behaviour.

Some enums are **open**: check names, finding subject kinds, op-outcome kinds, `why`, error codes and id kinds. A minor release may add values to them, so handle values you don't know. They are marked `x-open-enum` in the schemas. See [ADR 0002](docs/adr/0002-versioning-and-contract.md) and the [CHANGELOG](CHANGELOG.md).

## Contributing

```sh
npm install
npm run typecheck
npm test                  # watches in a terminal; CI=1 npm test runs once
npm run contract          # contract gate: lockfiles fresh, breaks declared
npm run contract:update   # after an intended change to the public surface
```

On Windows, [docs/windows-setup.md](docs/windows-setup.md) covers the setup that makes these as fast as CI or faster: a Dev Drive, one Defender exclusion and the locale.

Every PR that touches `packages/` or `plugin/` adds an entry under `## Unreleased` in `CHANGELOG.md`. A change that breaks the contract goes under `### Breaking`. Releases are covered in [docs/releasing.md](docs/releasing.md). [docs/repo-mapping.md](docs/repo-mapping.md) maps the four X4 mod repos' tools to core.
