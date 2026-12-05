# Plugin skills and subagents packaging (research for #120)

Question ([#120](https://github.com/ecarlste/x4-modkit/issues/120)): what are the current rules for shipping skills and subagents in a Claude Code plugin? Skill frontmatter and triggering, subagent frontmatter (tool allowlists including the plugin's own MCP tools, model, background running), how a plugin's skills and agents are discovered and named, whether a subagent can run shell commands on the Windows side from WSL, and limits on bundling with `.mcp.json`.

Facts only, gathered 2026-12-04 against Claude Code 2.1.322 (the version installed here). Sources:

- [P] Plugin manifest reference: https://code.claude.com/docs/en/plugins-reference
- [C] Add components to a plugin: https://code.claude.com/docs/en/plugins/components
- [S] Skills: https://code.claude.com/docs/en/skills
- [A] Subagents: https://code.claude.com/docs/en/sub-agents
- [M] MCP: https://code.claude.com/docs/en/mcp
- [SB] Sandboxing: https://code.claude.com/docs/en/sandboxing
- [WF] Microsoft, Working across file systems (WSL interop): https://learn.microsoft.com/en-us/windows/wsl/filesystems
- [WC] Microsoft, wsl.conf: https://learn.microsoft.com/en-us/windows/wsl/wsl-config
- [L] Local checks on this machine (commands and output quoted below)

## 1. Discovery and layout

- Default locations under the plugin root: `skills/<name>/SKILL.md`, `agents/*.md`, `.mcp.json`, `hooks/hooks.json`, `bin/`. Only `.claude-plugin/plugin.json` goes inside `.claude-plugin/`. [P "Standard layout"]
- The manifest `skills` key **adds to** the default `skills/` scan; the `agents` key **replaces** the default `agents/` scan and takes `.md` files only (no directories). `mcpServers` **merges** with `.mcp.json` (`.mcp.json` first; a later server with the same name replaces it). [P "How each key combines with its default location"]
- With no manifest keys, a plugin with `skills/` and `agents/` loads both by convention; no `plugin.json` change is required. [P "Manifest file", "Standard layout"]
- Agent files may sit in subfolders of `agents/`; they load recursively and each subfolder becomes a name segment. [C "Organize agents in subfolders"]
- A `CLAUDE.md` at the plugin root is not loaded; instructions belong in a skill. [P, C]
- `bin/` executables are on the Bash tool's `PATH` while the plugin is enabled, after the user's own entries. claude.ai and Cowork don't install a plugin with a top-level `bin/`. [C "Executables"]
- After adding components, `/reload-plugins` or a new session picks them up; `claude plugin validate <dir>` checks them (`--strict` turns warnings into failures). Live change detection covers `SKILL.md` text; `.mcp.json` and `agents/` changes need `/reload-plugins`. [C, P, S]
- `claude plugin validate ./plugin` on the current plugin: `✔ Validation passed`. [L]

## 2. Naming

- Every component is namespaced under the manifest `name` (`x4-modkit`). [P "name"]
- Skill: `/<plugin>:<directory>`; frontmatter `name` replaces the last segment only, the prefix stays. A `name` already starting with the plugin prefix isn't prefixed again (v2.1.246+). The bare `/<name>` also works unless another command uses it. [S "How a skill gets its command name", C "Skills"]
  - So `plugin/skills/x4-md-cues/SKILL.md` would be `/x4-modkit:x4-md-cues`.
- Agent: `<plugin>:<name>`, `<name>` from frontmatter `name` or else the file name; subfolders add segments (`agents/review/security.md` -> `my-plugin:review:security`); a file listed in the manifest `agents` key drops subfolder segments. Invoke with `@agent-<plugin>:<name>`. Agent `name` max 256 chars, must not contain `:` or start with `-`. [C "Agents", A "Frontmatter fields"]
- Plugin MCP server: `plugin:<plugin>:<server>` in `/mcp`. Tools: `mcp__plugin_<plugin>_<server>__<tool>`, any char outside `A-Za-z0-9_-` replaced with `_`. This is the name for permission rules and hook matchers; a matcher on the bare server key (`mcp__<server>__...`) never fires for a plugin server. [C "Server names, tool names, and reloads", M]
  - Today's `plugin/.mcp.json` key is `x4-modkit`, so its tools are `mcp__plugin_x4-modkit_x4-modkit__<tool>`, and the whole server is `mcp__plugin_x4-modkit_x4-modkit__*`.
- Plugin name rules: no spaces, `@`, `:`, path separators; names starting `claude-`/`anthropic-` are reserved. [P "name"]

## 3. Skill frontmatter and triggering

Fields (all optional; unknown fields ignored) [S "Frontmatter reference"]:

| Field | Meaning |
| - | - |
| `name` | Command name; defaults to directory name |
| `description` | What it does and when to use it; Claude matches against it. Falls back to first body line |
| `when_to_use` | Extra trigger text appended to `description` in the listing |
| `argument-hint`, `arguments` | Autocomplete hint; named positional args for `$name` |
| `disable-model-invocation` | `true`: only the user can invoke; description not in context; can't be preloaded into a subagent |
| `user-invocable` | `false`: hidden from `/` menu, only Claude invokes |
| `allowed-tools` / `disallowed-tools` | Tools usable without prompting / removed while the skill is active |
| `model`, `effort` | Model / effort for the turn |
| `context: fork` + `agent` + `background` | Run the skill in a forked subagent of type `agent` (built-ins `Explore`, `Plan`, `general-purpose`, or a custom subagent; default `general-purpose`); `background: false` waits |
| `hooks` | Hooks scoped to the skill |
| `paths` | Globs of files that activate the skill |
| `shell` | `bash` or `powershell` for `!` blocks |

Triggering and limits [S]:

- The skill listing (names + descriptions) is always in context; the body loads only when invoked. Claude auto-invokes when the request matches `description`; the user invokes with `/name`.
- `description` + `when_to_use` are capped at 1,536 chars per entry in the listing (`skillListingMaxDescChars`). The whole listing budget is 1% of the context window (`skillListingBudgetFraction`, `SLASH_COMMAND_TOOL_CHAR_BUDGET`); on overflow, descriptions of least-used skills are dropped first (names stay).
- Keep `SKILL.md` under 500 lines; move reference material to sibling files that `SKILL.md` points at.
- `!`command`` blocks run before the content reaches Claude; a non-zero exit aborts the whole invocation.
- `${CLAUDE_SKILL_DIR}` is the skill's own directory; `${CLAUDE_PLUGIN_ROOT}` and `${CLAUDE_PLUGIN_DATA}` are substituted in plugin skill and agent Markdown bodies (not exported to Bash). [S, P "Environment variables"]
- Once invoked, the rendered skill stays in the conversation and isn't re-read; after compaction only the first 5,000 tokens per skill (25,000 total) are re-attached.
- Plugin evals: `claude plugin eval` runs `evals/**/case.yaml` (or `prompt.md` + `graders/*.md`) with a no-plugin baseline arm; a `tool_used: Skill` grader measures triggering. [S "Troubleshooting", `claude plugin --help` L]

## 4. Subagent frontmatter

Fields [A "Frontmatter fields"]; `name` and `description` required; unknown fields ignored:

`name`, `description`, `tools`, `disallowedTools`, `model`, `permissionMode`, `maxTurns`, `autoCompactWindow`, `skills`, `mcpServers`, `hooks`, `memory` (`user`/`project`/`local`), `background`, `effort`, `isolation` (`worktree`), `color`, `initialPrompt`, `omitClaudeMd`, `experimental.cacheTtl`.

**In a plugin agent** [C "Frontmatter fields in plugin agents", A]:

- Supported: `name`, `description`, `model`, `effort`, `maxTurns`, `autoCompactWindow`, `tools`, `disallowedTools`, `skills`, `memory`, `background`, `omitClaudeMd`, `isolation` (`"worktree"` only), `color`, `experimental.cacheTtl`.
- **Ignored: `permissionMode`, `hooks`, `mcpServers`, `initialPrompt`.** An agent file can't add hooks or MCP servers itself; ship them as plugin `hooks/hooks.json` and `.mcp.json`.
- Unparseable frontmatter: the agent still loads, named after the file, with description `Agent from <plugin> plugin`.

Tools [A "Available tools"]:

- Omitting `tools` inherits the built-in and MCP tools of the main conversation (minus a short always-removed list). `disallowedTools` applies first; a tool in both lists is removed.
- MCP entries are server-level: `mcp__<server>__*` in `tools` grants a whole server; `mcp__*` in `disallowedTools` withholds all MCP. Without the trailing `__*` nothing matches. If nothing in `tools` resolves, the subagent usually fails to launch.
- A plugin's `.mcp.json` servers apply whenever the plugin is enabled, so they are part of the main conversation's MCP tools. Combining this with section 2, the plugin's own tools would be listed as `mcp__plugin_x4-modkit_x4-modkit__*`. The docs show no example of a plugin agent's `tools` naming its own plugin server; that combination is inferred, not documented. Verify with a smoke test.
- A `disallowedTools` entry with a specifier (`Bash(git push *)`) removes the whole tool; per-command limits need permission rules instead.

Model [A "Model resolution"]: `sonnet`, `opus`, `haiku`, `fable`, a full model ID, or `inherit`. Order: per-invocation alias > frontmatter `model` > `CLAUDE_CODE_SUBAGENT_MODEL` > parent's model.

Background [A "Run subagents in foreground or background"]:

- By default a custom subagent Claude spawns from the main conversation starts in the background. In interactive sessions fork mode is on by default (v2.1.302+), and while it is, Claude can't wait for a subagent (except `web-fetch`); `CLAUDE_CODE_FORK_SUBAGENT=0` or `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1` changes that.
- Background subagents keep every MCP tool plus `Read`, `Grep`, `Glob`, `LSP`, `Bash`, `PowerShell`, `Edit`, `Write` and a few more; most other built-ins are removed even if listed in `tools`. Permission prompts surface in the main session naming the subagent.
- `background: true` keeps a subagent in the background even when Claude asks to wait.

Invocation and limits [A]:

- Automatic delegation by `description`, natural language, `@agent-<name>`, or `claude --agent <name>`.
- Combined subagent descriptions over 15,000 tokens raise a startup warning (all still load).
- Plugin agents are the lowest-priority scope (managed > `--agents` > `.claude/agents/` > `~/.claude/agents/` > plugin); a same-named project or user agent shadows them.
- `skills:` preloads up to 32 skills' full content at startup; without it the subagent can still invoke project, user and plugin skills via the Skill tool. The docs only show bare skill names in `skills:`; whether a plugin-prefixed name (`x4-modkit:x4-md-cues`) is required there isn't stated.
- Subagents can nest up to three layers below the main conversation (`CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH`).
- The skill `agent:` field documents built-ins and "any custom subagent from `.claude/agents/`"; whether it accepts a plugin agent (`x4-modkit:<name>`) isn't stated.

## 5. Running Windows commands from WSL

- A subagent's Bash tool runs in the same environment as the main session; nothing in the subagent docs restricts it to Linux binaries. [A "Available tools"]
- WSL interop runs Windows executables directly from a Linux shell as `<tool>.exe` (for example `cmd.exe /C dir`, `powershell.exe`). They run as the active Windows user, keep the WSL working directory "for the most part", support pipes, redirects and backgrounding; the extension and case must match; batch scripts and CMD built-ins go through `cmd.exe /C`. Arguments are passed unmodified, so paths must be Windows-form (`wslpath -w` converts). [WF "Run Windows tools from Linux"]
- Interop is controlled per distro in `/etc/wsl.conf` `[interop]`: `enabled` (default `true`) and `appendWindowsPath` (default `true`). It can also be toggled per session via `/proc/sys/fs/binfmt_misc/WSLInterop`. [WC, WF]
- Claude Code's sandbox on WSL2 uses bubblewrap. A launch of `cmd.exe`, `powershell.exe` or anything under `/mnt/c/` goes to the Windows host over a Unix socket, so whether a sandboxed command can launch one follows the sandbox Unix-socket settings (`allowAllUnixSockets` allows it). `sandbox.excludedCommands` runs matching commands outside the sandbox. [SB]
- Local check on this machine [L]: `WSLInterop` is `enabled`; `cmd.exe`, `powershell.exe` and `wslpath` are on `PATH`. `cmd.exe /C ver` from the repo directory printed `UNC paths are not supported. Defaulting to Windows directory.` then the version, so a Windows command started from a `\\wsl.localhost\...` working directory falls back to the Windows directory rather than the WSL path.

## 6. Bundling with `.mcp.json`

- `.mcp.json` at the plugin root is the default; it may also omit the `mcpServers` wrapper. `${CLAUDE_PLUGIN_ROOT}`, `${CLAUDE_PLUGIN_DATA}`, `${CLAUDE_PROJECT_DIR}` substitute in `command`, `args`, `env`. [C "MCP servers", P]
- Plugin servers are added and removed by installing or uninstalling the plugin, not `/mcp add`; the user can toggle one off in `/mcp`. [M "Plugin-provided MCP servers"]
- `claude plugin validate` (v2.1.281+) errors on an entry Claude Code would drop at load, an undeclared `${user_config.KEY}`, or an invalid remote URL. [P "Validate the manifest"]
- A local stdio server runs in Claude Code and in local Cowork, not on claude.ai. [C "Reach users on claude.ai and Cowork"]
- Startup timeout `MCP_TIMEOUT`; per-server `timeout` field or `MCP_TOOL_TIMEOUT` for tool calls. [M]
- `/reload-plugins` keeps unchanged servers connected, reconnects changed ones. [C]
- Nothing in these sources limits a plugin to MCP-only or forbids shipping skills and agents alongside `.mcp.json`; the reference layout shows them together. Plugin agents can't declare their own `mcpServers`, so any server an agent uses must be in the plugin's `.mcp.json` (or `mcpServers` manifest key), where it is active for the whole session. [P "Standard layout", C]

## Open points (not settled by the docs)

1. Whether a plugin agent's `tools: mcp__plugin_x4-modkit_x4-modkit__*` resolves as expected (inferred from sections 2 and 4, not shown in the docs).
2. Whether `skills:` in a plugin agent needs the `x4-modkit:` prefix.
3. Whether a skill's `agent:` can name a plugin agent.
4. Whether the user's sandbox settings (if sandboxing is on) allow `.exe` launches; this depends on `allowAllUnixSockets` / `excludedCommands`.
