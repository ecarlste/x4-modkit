# Claude Code plugin evals (`claude plugin eval`)

Research for [#119](https://github.com/ecarlste/x4-modkit/issues/119), under map [#118](https://github.com/ecarlste/x4-modkit/issues/118). Facts only; no design decisions.

Sources:

- **[DOC]** Claude Code docs, "Test plugins with evals": https://code.claude.com/docs/en/plugin-evals.md (fetched 2026-12-04).
- **[HELP]** `claude plugin eval --help` and `claude plugin eval init --help`, Claude Code 2.1.322 on this machine.
- **[BARE]** Output of `claude plugin eval init --bare demo` in a scratch plugin (2.1.322).
- **[REPO]** `plugin/.claude-plugin/plugin.json`, `plugin/.mcp.json`, `packages/mcp/README.md` on `origin/main`.

## Summary

- A suite is a directory of cases (`evals/` by default), each case a `prompt.md` (frontmatter + prompt body) and/or `case.yaml`, plus graders as `graders/<name>.md`. `claude plugin eval init` writes cases through an interview; `--bare <name>` writes a blank template. [DOC, HELP]
- Six grader types: four free deterministic ones (`regex`, `tool_used`, `tool_order`, `file_exists`) and two model-judged ones (`llm`, `baseline`). There are no custom-code graders. [DOC]
- A no-plugin baseline is built in: by default each case runs a with-plugin arm and a no-plugin arm and reports `WITH`, `W/OUT` and `Δ`. The baseline removes the **whole plugin**, not one skill; `--ablation` accepts only `none` or `with-without`. [DOC, HELP]
- Runs are isolated `claude -p` children with a temp home, workspace and config; only the plugin under test loads. MCP servers are **mocked by default** and the plugin's real servers start only with `--allow-real-servers` or `--mocks off` plus an `--allow-tools` grant. [DOC]
- Output: a summary table, `aggregate-result.json` (`schemaVersion: 1`) and a self-contained `report.html`, optionally published to claude.ai. [DOC]
- CI-ready: `--trust-plugin`, `--json`, `--threshold`, pinned `--model`/`--judge-model`, `--max-cost-usd`, `--no-publish`, and documented exit codes. [DOC]

## Suite format

Layout [DOC "Eval suite reference"]:

```text
evals/
├── <case>/
│   ├── prompt.md          # frontmatter: case and run fields; body: the prompt
│   ├── case.yaml          # optional: context.* fields, or the whole case
│   ├── graders/<name>.md  # one grader per file
│   ├── mocks/             # optional per-case MCP mocks
│   └── <fixtures, scripts, transcripts>
├── mocks/<server>/<tool>.md   # optional suite-wide MCP mocks
└── results/<timestamp>/       # written by runs; gitignore it
```

- A directory is a case when it holds `prompt.md` or `case.yaml`; a case without at least one grader fails to load. Cases can be grouped by nesting under a non-case directory. [DOC]
- The eval directory can move via `"experimental": { "evals": "<rel dir>" }` in `plugin.json`, or `--eval-dir`. [DOC, HELP]
- The bare template [BARE]: `prompt.md` with frontmatter `max_turns: 10`, `allowed_tools: [Read, Glob, Grep, Skill]`; `graders/criteria.md` with `type: llm`, `weight: 1`.
- Each run starts in an **empty working directory**; `@path` mentions in the prompt are not expanded. [DOC]

`prompt.md` frontmatter (unknown keys are errors) [DOC]: `schema_version` ("1.1"), `name`, `description`, `tags`, `plugins` (plugin dirs relative to the case; default nearest enclosing plugin), `runs` (default 3, 1-50), `expected_outcome`, `model`, `max_turns` (default 10, max 200), `timeout_seconds` (default 300, max 3600), `allowed_tools`, `disallowed_tools`, `append_system_prompt`, `env` (keys must match `EVAL_[A-Z0-9_]*`).

`case.yaml`-only fields [DOC]: `context.scaffold_script` (Bash run in the empty workspace before Claude starts; only with `--scaffold`; minimal env; 120 s limit), `context.history_file` (`.jsonl` transcript to resume; the prompt becomes the next turn), `context.add_dirs` (case-local dirs Claude may read, read-only), `execution.prompt`, `graders` (list). Requires `schema_version: "1.1"` and `name`.

## Graders

Common keys: `type` (required), `weight` (default 1), `arm` (`with-only` or `both`). [DOC]

| Type | Cost | Options | Passes when [DOC] |
|---|---|---|---|
| `regex` | free | `pattern`, `flags`, `match` (`not_contains`, `count:N`), `target` | JS regex found in the target |
| `tool_used` | free | `tool`, `input_match`, `min` (1), `max` | count of matching calls in [min, max]; `min: 0, max: 0` asserts never called |
| `tool_order` | free | `before`, `after` | first `before` call precedes first `after` call |
| `file_exists` | free | `path` (glob), `exists` | a file **created during the run** matches |
| `llm` | judge | `criteria` (file body), `focus` | judge votes PASS in at least 2 of 3 votes |
| `baseline` | judge | `baseline_file`, `criteria` | run is at least as good as a reference `.jsonl` transcript |

`target`/`focus` values: `last_message` (default), `trace` (session JSON per line; an `llm` judge sees only the first 12 and last 12 messages), `files` (list of created paths, not contents), `{ source: file, path: <path> }` (one file's contents; images go to the judge as images, other binaries are refused), `mock_calls`. [DOC]

Skill-firing check, as documented [DOC]:

```markdown
---
type: tool_used
tool: Skill
input_match: '"skill"\s*:\s*"(?:[\w-]+:)?your-skill-name"'
---
```

Judge model: default is the model Claude Code uses for background tasks (help says `haiku`); override with `--judge-model`. [DOC, HELP] The docs advise `regex` over file contents for long output, `llm` only for short output with concrete PASS/FAIL rubrics, and one outcome grader plus one process grader (`tool_used`/`tool_order`) per case. [DOC]

## With vs without baseline

- Default: each case runs N times with the plugin and N times with **no plugin loaded**; the summary shows `WITH`, `W/OUT`, `Δ = WITH − W/OUT`. [DOC]
- `--ablation none | with-without` is the only control. There is no per-skill or per-component ablation in the docs or help. [DOC, HELP]
- Single-arm cases: `--ablation none`; a `context.history_file` case when the target is a path (override with `--ablation with-without`); cases where no plugin resolved. [DOC]
- Graders that cannot pass without the plugin are reported with `scored: false` (a "plugin-fired indicator") and excluded from **both** arms' scores: every `tool_used` with `tool: Skill`, `mock_calls` graders when every mocked server is the plugin's own, and any grader marked `arm: with-only`. `arm: both` forces scoring in both arms. If every grader in a case would be excluded, they are all scored. Under `--ablation none` nothing is excluded. [DOC]
- In the without-arm, dispatching a plugin agent fails with `Agent type '<plugin>:<agent>' not found`; that is expected. [DOC]
- Relevance here [REPO]: the `x4-modkit` plugin today ships only an MCP server (`x4-modkit`, running `npx -y x4-mod-mcp@1.0.0`). The no-plugin arm removes skills **and** that MCP server together.

## Sandbox and reach

Isolation [DOC "How runs are isolated"]:

- Each run gets a temporary home directory, working directory and Claude Code config; the agent is a `claude -p` child with only the target plugin loaded.
- No personal or project config loads: no user settings, hooks, `CLAUDE.md`, personal MCP servers, other plugins, memory or skills; no `.claude/`, `CLAUDE.md` or `.mcp.json` from the workspace or above. Anything a case depends on must ship in the plugin under test.
- Shell env is withheld except an allowlist (`PATH`, locale, proxy/cert, provider auth vars, most `ANTHROPIC_*`/`CLAUDE_CODE_*`) and `EVAL_*`.
- The eval directory is hidden from the agent. The Artifact tool is off. Managed settings still apply.

Tools [DOC "Grant tools"]:

- Runs never prompt. Read-only tools listed in `allowed_tools` (`Read`, `Glob`, `Grep`, `Skill`, `Agent`, `TodoWrite`, task tools) are pre-approved. `Bash`, `Write`, `Edit`, `WebFetch`, `WebSearch` are removed unless granted run-wide with `--allow-tools` (supports `Tool(pattern:*)`). `--disallow-tools` / `disallowed_tools` remove built-ins.
- Reads outside the workspace need an explicit rule, e.g. `--allow-tools "Read(//data/**)"`; listing `Read` alone does not pre-approve every path.
- Any Bash grant runs commands under the OS sandbox: writes confined to the workspace, home and Claude config unreadable, network limited to `WebFetch(domain:…)` grants. With no sandbox backend, runs are refused. On Linux this needs `bubblewrap` and `socat`. (This machine: `bwrap` present, `socat` not installed.)

MCP servers [DOC "Mock MCP servers"]:

- Default `--mocks record`: the plugin's real MCP servers are **not started**. Each server is replaced by a substitute under its own name; tools with a mock file at `evals/mocks/<server>/<tool>.md` answer from it (no grant needed), tools without one are unavailable.
- Mocks support `{{input.<field>}}` and `{{file:fixtures/...}}` substitutions, `expect:` input guards (violation aborts the run at score 0), `error: true`, and `type: agent` (the judge model plays the server; budget 4 × `max_turns` calls per run). `_tools.json` supplies the real `tools/list` schemas; `_server.md` is one agent for several tools. Agent-mock answers can be recorded and replayed from `mocks/.replay/`.
- Real servers: `--allow-real-servers` (start real servers that have no mock) or `--mocks off` (ignore mocks, start all). Their tools then need a grant such as `--allow-tools "mcp__plugin_<plugin>_<server>__*"`. Real servers run as you, **outside** the sandbox, and can reach any host. For this repo that would be `mcp__plugin_x4-modkit_x4-modkit__*` [REPO + DOC naming rule].

X4 install reach:

- The agent's own file tools can read a path such as an X4 install only via a `Read(//…)` grant (or `add_dirs`, which must be inside the case directory). [DOC]
- A real `x4-mod-mcp` process is not sandboxed, so it can read the install. [DOC] It resolves `X4_PATH`/`X4_MOD_PATH`/`X4_LOG` from tool arguments, environment, `x4.env` in its start folder or main checkout, then `$XDG_CONFIG_HOME/x4-modkit/x4.env` (default `~/.config`). [REPO]
- **Not verified:** which environment and working directory a real plugin MCP server inherits inside a run. The docs state the temp home and env allowlist for the agent session but do not say whether the MCP child gets the same; if it does, neither `X4_PATH` from the shell nor `~/.config/x4-modkit/x4.env` would reach it. Needs an empirical run to settle.
- Hooks and real MCP servers run outside the sandbox, so the docs call scores advisory unless the run itself is in an isolated environment (container, CI runner). [DOC]

## Report format

- Summary table: `CASE WITH W/OUT Δ RUNS COST NOTES` (single-arm: `SCORE`, `PASS%`), then `Report:` path and optional `Published:` URL. [DOC]
- `<eval dir>/results/<timestamp>/` holds `aggregate-result.json` and `report.html` (`--output-dir`, `--report` to relocate). [DOC, HELP]
- `report.html`: self-contained, no external requests; verdict line, tiles (suite score, ablation Δ, baseline, cases passing, perfect runs), per-case cards with per-run grader verdicts, judge votes and evidence, then prompt and grader definitions. Published as a private claude.ai artifact when the account supports it; `--no-publish` keeps it local; runs started from a Claude Code session stay local unless `--publish-report`. [DOC]
- JSON (`--json [path]`, same as `aggregate-result.json`): `schemaVersion: 1`, camelCase, additive. Key fields: `partial`/`partialReason`, `aggregates.overallScore|casesPassed|casesTotal|meanDelta`, `cases[].aggregates.score|delta`, `cases[].arms.with[]` / `.without[]` with `error`, `aborted`, `skippedPaidGraders`, plus `costUsd`, `durationSeconds`, `claudeVersion`. [DOC]

## Cost and model controls

- Every run and judge call is a real model call on your credentials (plan usage or API bill); reported cost is a list-price estimate. [DOC]
- Volume: about cases × runs agent runs per arm (two arms by default, `runs` default 3), plus 3 judge calls per `llm`/`baseline` grader per run. [DOC]
- Controls: `--model` (agent under test; else case `model`, else `ANTHROPIC_MODEL`, else default), `--judge-model`, `--runs`, `--ablation none` (halves runs), `--case`/`--tag` filters, `-j/--concurrency` 1-8 (shares one rate limit), `max_turns`/`timeout_seconds` per case, `--max-cost-usd` (checked before each run launches; exit 2 with partial results; once breached, paid graders are skipped and free graders still score). [DOC, HELP]

## CI suitability

- Documented CI recipe: `claude plugin eval . --trust-plugin --json results.json --threshold 0.8 --model <pinned> --judge-model <pinned> --no-publish --max-cost-usd 20`. [DOC]
- Exit codes: 0 pass; 1 below threshold, load failure, no cases, run start failure, API-error run, untrusted dir without `--trust-plugin`, bad option; 2 partial (cost ceiling or auth rejected); 130 interrupted; 143 terminated. `Δ` never affects the exit code. Default `--threshold` is 1.0. [DOC]
- Runner needs a Claude Code install (v2.1.269+), credentials in env (e.g. `ANTHROPIC_API_KEY`), git ≥ 2.31 if git is installed, and a sandbox backend if Bash is granted. `init` needs a TTY; use `init --bare` in CI. [DOC]
- Docs suggest free-grader-only suites with `--ablation none` for every-change runs, and leaving `partial: true` or `skippedPaidGraders` runs out of trends. [DOC]

## Adjacent

- The skill-creator plugin runs a similar with/without comparison for one skill with its own `evals/evals.json` format; neither tool reads the other's files. [DOC]
- `claude plugin details <name>` shows a plugin's component inventory and projected token cost. [HELP]
