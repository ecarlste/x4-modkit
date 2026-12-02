# AGENTS.md

## Starting work

`origin/main` is the source of truth for `GLOSSARY.md`, `docs/adr/` and `docs/agents/`. A SessionStart hook fetches origin and reports where this checkout stands: its branch, how many commits it is behind `origin/main`, how many files are uncommitted, and whether its upstream is gone.

- Start each new ticket on a fresh branch: `git switch -c <branch> origin/main`.
- If the report shows you behind `origin/main`, or on a branch whose upstream is gone, move onto a fresh branch before you read those docs. If there are uncommitted changes, ask before carrying them over.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for this repo, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Uses the five default triage labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
