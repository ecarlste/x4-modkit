# x4-modkit

Build and check X4: Foundations mods against the real game, its DLC and total conversions such as SWI. Everything is read straight from the install's catalogs, with no unpacking.

`x4-modkit` is a Node library. It merges any game file through the layer stack the way the game does, with provenance and an outcome for every diff op. It also checks patches, references and debug logs against an allowlist, and answers schema and id lookups.

For agents, [`x4-mod-mcp`](https://www.npmjs.com/package/x4-mod-mcp) offers the same features as read-only MCP tools.

Needs **Node 26 or later**.

## Install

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

## Configure

Copy [`x4.env.example`](https://github.com/ecarlste/x4-modkit/blob/main/x4.env.example) to `x4.env` in the mod repo (it is gitignored) and set:

| Key | What |
|---|---|
| `X4_PATH` | The game folder: the base game's catalogs plus `extensions/`. |
| `X4_MOD_PATH` | The mod under development, a folder holding `content.xml`. Optional when the repo has a single `content.xml` at its root or one folder down, else down to four folders. A test extension (a folder with `content.xml` and `tests.xml`) is never the mod; with one, the offline checks stack it on the mod and judge both. |
| `X4_LOG` | The debug log of one launch, for `checkLog`. |

Precedence, highest first:
1. explicit arguments;
2. the environment;
3. the repo's `x4.env`;
4. the main checkout's `x4.env` (from a git worktree);
5. `$XDG_CONFIG_HOME/x4-modkit/x4.env` (default `~/.config`), which is the place to set `X4_PATH` once for every repo.

Windows paths work from WSL, and `/mnt/…` paths work from Windows.

Allowed findings go in `x4-allowlist.json` at the repo root, and each entry needs a `reason`. The format is in `x4-modkit/schemas/allowlist.schema.json`.

## Versioning

`x4-modkit` and `x4-mod-mcp` share one version and follow strict [semver](https://semver.org/): a minor or patch release never breaks the contract, so a caret range is safe. The contract covers core's public types (including `x4-modkit/testing` and `x4-modkit/zod`), the `x4.env` keys and their precedence, and the allowlist format.

Some enums are **open**: check names, finding subject kinds, op-outcome kinds, `why`, error codes and id kinds. A minor release may add values to them, so handle values you don't know. They are marked `x-open-enum` in the schemas. See the [CHANGELOG](https://github.com/ecarlste/x4-modkit/blob/main/CHANGELOG.md).

## More

The [repository](https://github.com/ecarlste/x4-modkit) has the Claude Code plugin, the contributing guide and the design records.

## License

MIT
