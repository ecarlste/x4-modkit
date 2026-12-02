#!/usr/bin/env bash
# SessionStart hook: fetch origin, then report how this checkout stands against origin/main.
# Read-only apart from `git fetch --prune`: it never switches branches, pulls, or touches the working tree.
# Its stdout is added to the session's context. See "Starting work" in AGENTS.md.

dir="${CLAUDE_PROJECT_DIR:-$PWD}"
git -C "$dir" rev-parse --git-dir >/dev/null 2>&1 || exit 0
g() { git -C "$dir" "$@"; }

if timeout 15 git -C "$dir" fetch --quiet --prune origin 2>/dev/null; then
  fetch="fetched origin"
else
  fetch="fetch FAILED (offline?), so origin/main may be stale"
fi

branch=$(g branch --show-current)
[ -z "$branch" ] && branch="(detached HEAD)"
behind=$(g rev-list --count HEAD..origin/main 2>/dev/null || echo "?")
ahead=$(g rev-list --count origin/main..HEAD 2>/dev/null || echo "?")
dirty=$(g status --porcelain 2>/dev/null | wc -l | tr -d ' ')

upstream=""
if [ "$branch" != "(detached HEAD)" ]; then
  track=$(g for-each-ref --format='%(upstream:track)' "refs/heads/$branch")
  if [ "$track" = "[gone]" ]; then
    upstream=" Its upstream branch is gone, so it was probably merged."
  elif [ "$branch" != "main" ] && command -v gh >/dev/null 2>&1; then
    # Squash merges leave no ancestry trace, so ask GitHub whether this branch's PR was merged.
    merged=$(cd "$dir" && timeout 10 gh pr list --head "$branch" --state merged --json number --jq '.[0].number' 2>/dev/null)
    [ -n "$merged" ] && upstream=" Its PR #$merged is already merged."
  fi
fi

echo "Git status at session start: $fetch. On branch '$branch', $behind commit(s) behind origin/main and $ahead ahead, with $dirty uncommitted file(s).$upstream See 'Starting work' in AGENTS.md."
exit 0
