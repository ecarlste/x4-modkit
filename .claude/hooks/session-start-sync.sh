#!/usr/bin/env bash
# SessionStart hook: fetch origin, bring the main checkout onto an up-to-date main when it is clean,
# then report how this checkout stands against origin/main and list the other worktrees,
# so the session can see what other sessions are working on, with the probably merged ones apart as safe to remove.
# It writes only to the main checkout, and only when that has no uncommitted files: see docs/adr/0003.
# Its stdout is added to the session's context. See "Starting work" in AGENTS.md.

dir="${CLAUDE_PROJECT_DIR:-$PWD}"
git -C "$dir" rev-parse --git-dir >/dev/null 2>&1 || exit 0
g() { git -C "$dir" "$@"; }

if timeout 15 git -C "$dir" fetch --quiet --prune origin 2>/dev/null; then
  fetch="fetched origin"
else
  fetch="fetch FAILED (offline?), so origin/main may be stale"
fi

# Bring the main checkout (the first worktree) onto an up-to-date main, so every session loads the latest rules.
main_dir=$(g worktree list --porcelain | tr -d '\r' | sed -n '1s/^worktree //p')
sync=""
if [ -n "$main_dir" ] && [ -d "$main_dir" ]; then
  m() { git -C "$main_dir" "$@"; }
  if ! main_dirty=$(timeout 5 git -C "$main_dir" status --porcelain 2>/dev/null | tr -d '\r'; exit "${PIPESTATUS[0]}"); then
    sync="Could not read the main checkout's status ($main_dir), so it was left as it is, possibly on stale rules."
  elif [ -n "$main_dirty" ]; then
    sync="The main checkout ($main_dir) has uncommitted files, so it was left as it is, possibly on stale rules:
$(printf '%s\n' "$main_dirty" | sed 's/^/  /')
Before doing anything else, ask the user what to do with them."
  else
    # A clean tree loses nothing on a switch, and the branch it leaves keeps its commits.
    # A detached HEAD that no ref holds would be stranded by a switch, so it is left for the user.
    # A lock held by another session starting at the same time, or a diverged local main, makes the switch or
    # fast-forward fail: report it and carry on, since the hook must never block a session.
    before=$(m rev-parse HEAD 2>/dev/null)
    main_branch=$(m branch --show-current)
    if [ -z "$main_branch" ] && [ -n "$before" ] && [ -z "$(m for-each-ref --contains HEAD --count=1)" ]; then
      sync="The main checkout ($main_dir) is on a detached HEAD at ${before:0:7}, which no branch holds, so it was left as it is, possibly on stale rules. Before doing anything else, ask the user whether to keep that commit."
    elif [ "$main_branch" != "main" ] && ! err=$(timeout 5 git -C "$main_dir" switch --quiet main 2>&1); then
      sync="Could not switch the main checkout ($main_dir) to main, so it may be on stale rules: $(printf '%s' "$err" | head -n 1)"
    elif ! err=$(timeout 5 git -C "$main_dir" merge --quiet --ff-only origin/main 2>&1); then
      sync="Could not fast-forward the main checkout ($main_dir) to origin/main, so it may be on stale rules: $(printf '%s' "$err" | head -n 1)"
    fi
    # Claude Code may have loaded the rules from the main checkout before this hook ran.
    rules=""
    [ -n "$before" ] && rules=$(m diff --name-only "$before" HEAD -- AGENTS.md CLAUDE.md .claude/ | tr -d '\r')
    if [ -n "$rules" ]; then
      sync="${sync:+$sync
}This update changed rules in the main checkout that this session may have loaded at start, so reread them before doing anything else:
$(printf '%s\n' "$rules" | sed 's/^/  /')"
    fi
  fi
fi
[ -n "$sync" ] && echo "$sync"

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
# A worktree whose branch's upstream is gone (pruned by the fetch above, so probably merged), that has no
# uncommitted files and isn't locked is listed apart, on one line, as safe to remove; the hook removes nothing.
# One whose status can't be read stays in progress. Bare and missing (prunable) entries are skipped; each status
# call is capped so slow disks can't eat the hook's budget.
here=$(g rev-parse --show-toplevel)
others=""
removable=""
while IFS= read -r line; do
  case "$line" in
    "worktree "*) wt="${line#worktree }"; wt_branch="(detached HEAD)"; wt_locked="" ;;
    "branch refs/heads/"*) wt_branch="${line#branch refs/heads/}" ;;
    locked*) wt_locked=1 ;;
    bare) wt="" ;;
    "")
      if [ -n "$wt" ] && [ "$wt" != "$here" ] && [ -d "$wt" ]; then
        if wt_status=$(timeout 5 git -C "$wt" status --porcelain 2>/dev/null | tr -d '\r'; exit "${PIPESTATUS[0]}"); then
          wt_dirty=$(printf '%s' "$wt_status" | grep -c .)
        else
          wt_dirty="?"
        fi
        wt_track=""
        [ "$wt_branch" != "(detached HEAD)" ] && wt_track=$(g for-each-ref --format='%(upstream:track)' "refs/heads/$wt_branch")
        if [ "$wt_track" = "[gone]" ] && [ "$wt_dirty" = "0" ] && [ -z "$wt_locked" ] && [ "$wt" != "$main_dir" ]; then
          # Paths under the main checkout are named relative to it, to keep the line short.
          removable="$removable $(printf '%q,' "${wt#"$main_dir"/}")"
        else
          label="$wt"; [ "$wt" = "$main_dir" ] && label="$wt (main checkout)"
          others="$others
- $label: branch '$wt_branch', $wt_dirty uncommitted file(s)"
        fi
      fi
      wt="" ;;
  esac
done < <(g worktree list --porcelain | tr -d '\r'; echo)

if [ -n "$others" ]; then
  echo "Other worktrees, which may be other sessions' work in progress:$others"
else
  echo "No other worktrees in progress."
fi
if [ -n "$removable" ]; then
  echo "Probably merged worktrees (upstream gone, no uncommitted files), safe to remove if the user agrees, each with \`git worktree remove <path>\` run in the main checkout ($main_dir):${removable%,}"
fi
exit 0
