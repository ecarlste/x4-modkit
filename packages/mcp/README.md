# x4-mod-mcp

An MCP server for building and checking X4: Foundations mods against the real game, its DLC and total conversions such as SWI. Everything is read straight from the install's catalogs, with no unpacking.

It offers the features of the [`x4-modkit`](https://www.npmjs.com/package/x4-modkit) library as read-only tools for agents: `config`, `stack`, `list_files`, `get_merged_file`, `check_patches`, `check_references`, `check_layer_files`, `find_id`, `schema` and `read_log`.

Needs **Node 26 or later**.

## Install

### Claude Code plugin

The `x4-modkit` plugin runs this server for you:

```sh
claude plugin marketplace add ecarlste/x4-modkit
claude plugin install x4-modkit@x4-modkit
```

**Turn on auto-update for the marketplace.** In Claude Code, run `/plugin`, open **Marketplaces**, select `x4-modkit` and choose **Enable auto-update**. Each release pins the plugin to an exact `x4-mod-mcp` version. Without auto-update you stay on the version you installed until you run `claude plugin marketplace update x4-modkit`.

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

## Configure

Copy [`x4.env.example`](https://github.com/ecarlste/x4-modkit/blob/main/x4.env.example) to `x4.env` in the mod repo (it is gitignored) and set:

| Key | What |
|---|---|
| `X4_PATH` | The game folder: the base game's catalogs plus `extensions/`. |
| `X4_MOD_PATH` | The mod under development, a folder holding `content.xml`. Optional when the repo has a single `content.xml` at its root or one folder down, else down to four folders. A test extension (a folder with `content.xml` and `tests.xml`) is never the mod; with one, the offline checks stack it on the mod and judge both. |
| `X4_LOG` | The debug log of one launch, for `read_log`. |

Precedence, highest first:
1. tool arguments, such as `read_log`'s `path` and `stack`'s `top`;
2. the environment;
3. the repo's `x4.env`;
4. the main checkout's `x4.env` (from a git worktree);
5. `$XDG_CONFIG_HOME/x4-modkit/x4.env` (default `~/.config`), which is the place to set `X4_PATH` once for every repo.

The server starts even with keys missing. The `config` tool shows each resolved key and where it came from. Windows paths work from WSL, and `/mnt/…` paths work from Windows.

Allowed findings go in `x4-allowlist.json` at the repo root, and each entry needs a `reason`. The format is in `x4-modkit/schemas/allowlist.schema.json`.

## Versioning

`x4-mod-mcp` and `x4-modkit` share one version and follow strict [semver](https://semver.org/): a minor or patch release never breaks the contract. The contract covers the tool names and their input and output schemas, the `x4.env` keys and their precedence, the allowlist format and `npx` entry behaviour.

Some enums are **open**: check names, finding subject kinds, op-outcome kinds, `why`, error codes and id kinds. A minor release may add values to them, so handle values you don't know. They are marked `x-open-enum` in the schemas. See the [CHANGELOG](https://github.com/ecarlste/x4-modkit/blob/main/CHANGELOG.md).

## More

The [repository](https://github.com/ecarlste/x4-modkit) has the library, the contributing guide and the design records.

## License

MIT
