#!/usr/bin/env bash
# Merges a ticket branch into the integration branch, checks the result and pushes it, in one command.
#
#   scripts/merge-into-integration.sh [--wait-ci] <branch> [integration-branch]
#
# The integration branch defaults to <branch>'s upstream on origin, which an implementer's worktree based on
# origin/<integration-branch> tracks. It is never main, which only takes PRs.
# With --wait-ci it then watches the pushed commit's CI run, and exits non-zero if that run fails.
# It works in the integration branch's own worktree, .claude/worktrees/<integration-branch> below the main checkout,
# creating it (with npm ci) on first use, so it never changes the main checkout's branch or working tree (#82).
set -uo pipefail

die() { echo "merge-into-integration: $*" >&2; exit 1; }

wait_ci=""
args=()
for arg in "$@"; do
  case "$arg" in
    --wait-ci) wait_ci=1 ;;
    -*) die "unknown option $arg; usage: merge-into-integration.sh [--wait-ci] <branch> [integration-branch]" ;;
    *) args+=("$arg") ;;
  esac
done
[ ${#args[@]} -eq 1 ] || [ ${#args[@]} -eq 2 ] ||
  die "usage: merge-into-integration.sh [--wait-ci] <branch> [integration-branch]"
branch=${args[0]}
integration=${args[1]:-}

git rev-parse --git-dir >/dev/null 2>&1 || die "run it inside the repository"
if [ -z "$integration" ]; then
  upstream=$(git rev-parse --abbrev-ref --symbolic-full-name "$branch@{upstream}" 2>/dev/null | tr -d '\r')
  [[ "$upstream" == origin/* ]] || die "$branch has no upstream on origin, so name the integration branch"
  integration=${upstream#origin/}
fi
[ "$integration" != "main" ] || die "the integration branch can't be main, which only takes PRs"
[ "$integration" != "$branch" ] || die "can't merge $branch into itself"
main_dir=$(git worktree list --porcelain | tr -d '\r' | sed -n '1s/^worktree //p')

git -C "$main_dir" fetch --quiet origin || die "could not fetch origin"

# The worktree that has the integration branch checked out, if any.
worktree=$(git worktree list --porcelain | tr -d '\r' | awk -v ref="branch refs/heads/$integration" '
  /^worktree / { wt = substr($0, 10) }
  $0 == ref { print wt; exit }')
if [ -z "$worktree" ]; then
  worktree="$main_dir/.claude/worktrees/$integration"
  echo "Creating the integration worktree at $worktree"
  if git show-ref --verify --quiet "refs/heads/$integration"; then
    git -C "$main_dir" worktree add --quiet "$worktree" "$integration" || die "could not create $worktree"
  else
    git -C "$main_dir" worktree add --quiet --track -b "$integration" "$worktree" "origin/$integration" ||
      die "could not create $worktree"
  fi
fi
[ "$worktree" = "$main_dir" ] &&
  die "$integration is checked out in the main checkout ($main_dir), which this script never changes. Switch that checkout back to main, then rerun."
w() { git -C "$worktree" "$@"; }

w rev-parse --quiet --verify MERGE_HEAD >/dev/null &&
  die "a merge is in progress in the integration worktree ($worktree). Resolve its conflicts and commit it there, then rerun."
dirty=$(w status --porcelain | tr -d '\r')
[ -z "$dirty" ] || die "the integration worktree ($worktree) has uncommitted changes, so nothing was merged:
$(printf '%s\n' "$dirty" | sed 's/^/  /')
Commit or discard them there, then rerun."

w pull --quiet --ff-only origin "$integration" || die "could not fast-forward $integration to origin/$integration"
# A branch that only exists on origin, such as one pushed from another machine, merges from there.
source=$branch
w show-ref --verify --quiet "refs/heads/$branch" || ! w show-ref --verify --quiet "refs/remotes/origin/$branch" ||
  source="origin/$branch"
if ! w merge --quiet --no-ff --no-edit "$source"; then
  conflicts=$(w diff --name-only --diff-filter=U | tr -d '\r')
  [ -n "$conflicts" ] || die "could not merge $branch into $integration"
  die "merging $branch left conflicts in these files, unpushed in $worktree:
$(printf '%s\n' "$conflicts" | sed 's/^/  /')
Resolve them there and commit the merge, then rerun this script to check and push it."
fi

# A branch can commit markers that merge cleanly. The same scan as CI's conflict-markers job.
markers=$(w grep -nE '^(<<<<<<<|=======|>>>>>>>)( |$)' | tr -d '\r')
[ -z "$markers" ] || die "conflict markers are left in the merge, unpushed in $worktree:
$(printf '%s\n' "$markers" | sed 's/^/  /')
Fix them on $branch, or in the integration worktree, and commit; then rerun this script."

cd "$worktree" || die "cannot enter $worktree"

# node_modules is reinstalled when the lockfile differs from the one it was last installed from, which a new
# worktree doesn't have. The stamp is in the worktree's own git dir, so it is never committed.
stamp="$(w rev-parse --absolute-git-dir)/merge-into-integration-lockfile"
lockfile=$(w hash-object package-lock.json)
if [ "$(cat "$stamp" 2>/dev/null)" != "$lockfile" ]; then
  echo "Running npm ci"
  npm ci || die "npm ci failed in $worktree"
  echo "$lockfile" > "$stamp"
fi
for check in "npm run lint" "npm run typecheck" "env CI=1 npm test" "npm run contract" "npm run contract:replay"; do
  echo "Running $check"
  $check || die "$check failed; the merge is unpushed in $worktree"
done

w push --quiet origin "HEAD:refs/heads/$integration" || die "push failed"
head=$(w rev-parse HEAD)
echo "Merged $branch into $integration and pushed ${head:0:7}."
[ -n "$wait_ci" ] || exit 0

# GitHub takes a few seconds to start the run for a push.
run_id=""
for _ in $(seq 1 30); do
  run_id=$(gh run list --commit "$head" --workflow ci.yml --json databaseId --jq '.[0].databaseId' 2>/dev/null)
  [ -n "$run_id" ] && break
  sleep 5
done
[ -n "$run_id" ] || die "no CI run started for ${head:0:7}"
if gh run watch "$run_id" --exit-status --compact; then
  echo "CI passed for ${head:0:7} (run $run_id)."
else
  die "CI failed for ${head:0:7} (run $run_id): gh run view $run_id --log-failed"
fi
