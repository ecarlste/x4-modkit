# AGENTS.md

## Starting work

`origin/main` is the source of truth for `GLOSSARY.md`, `docs/adr/` and `docs/agents/`.

- Start each new ticket in its own worktree: `git worktree add .claude/worktrees/<branch> -b <branch> origin/main`, then `npm ci` inside it, and work from there. Every session shares the main checkout, so commit nowhere in it.
- A SessionStart hook fetches origin and keeps the main checkout on an up-to-date `main`, so each session loads the latest merged rules. It reports where this checkout stands, then lists the other worktrees in progress. Those are other sessions' work: leave them as they are. On a separate line it names the worktrees that are probably merged (upstream gone, no uncommitted files, not locked) as safe to remove with `git worktree remove <path>`. It removes nothing: removing them is the user's call.
- If the hook reports the rules changed, reread the files it names before anything else. If it reports uncommitted files in the main checkout, it left that checkout alone: ask the user what to do with them before anything else.
- If you resume a ticket in its worktree and the report shows it behind `origin/main`, or its upstream gone, move to a fresh worktree before you read those docs. If it has uncommitted changes, ask before carrying them over.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for this repo, via the `gh` CLI. See `docs/agents/issue-tracker.md`, also before publishing or changing a spec.

### Triage labels

Uses the five default triage labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Codebase

Before changing `packages/`, `plugin/`, `evals/` or `scripts/`, read `docs/agents/codebase.md`: its seams, conventions, test seams and commands.
