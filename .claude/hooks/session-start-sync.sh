#!/usr/bin/env bash
# SessionStart hook: fetch origin, then report how this checkout stands against origin/main,
# and list the other worktrees so the session can see what other sessions are working on.
# Read-only apart from `git fetch --prune`: it never switches branches, pulls, or touches a working tree.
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

# Every other worktree, with its branch and uncommitted count. The first entry is the main checkout.
# Bare and missing (prunable) entries are skipped; each status call is capped so slow disks can't eat the hook's budget.
here=$(g rev-parse --show-toplevel)
others=""
main=""
while IFS= read -r line; do
  case "$line" in
    "worktree "*) wt="${line#worktree }"; wt_branch="(detached HEAD)"; [ -z "$main" ] && main="$wt" ;;
    "branch refs/heads/"*) wt_branch="${line#branch refs/heads/}" ;;
    bare) wt="" ;;
    "")
      if [ -n "$wt" ] && [ "$wt" != "$here" ] && [ -d "$wt" ]; then
        wt_dirty=$(timeout 5 git -C "$wt" status --porcelain 2>/dev/null | wc -l | tr -d ' ')
        label="$wt"; [ "$wt" = "$main" ] && label="$wt (main checkout)"
        others="$others
- $label: branch '$wt_branch', $wt_dirty uncommitted file(s)"
      fi
      wt="" ;;
  esac
done < <(g worktree list --porcelain | tr -d '\r'; echo)

if [ -n "$others" ]; then
  echo "Other worktrees, which may be other sessions' work in progress:$others"
else
  echo "No other worktrees."
fi
exit 0
