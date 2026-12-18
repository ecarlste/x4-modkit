#!/usr/bin/env bash
# The WSL twin of bench.ps1, for the frozen WSL reference: the same workflows, runs and warm-ups, timed with
# $EPOCHREALTIME (no extra process per measurement), written in the same format so summarize.mjs reads both.
#
#   bench/bench.sh <clone> [--runs 10] [--slow-runs 5] [--warmup 1] [--only "npm-ci probes git hook typecheck contract test git-write"]
#                          [--out <folder>] [--label <name>]
#
# Like bench.ps1 it needs a clean clone on a branch (on main only at origin/main, since the hook fast-forwards it),
# strips X4_MODKIT_* and X4MK_* and refuses any variable that mentions profile 91000001.
set -euo pipefail

repo="" runs=10 slow=5 warmup=1 only="npm-ci probes git hook typecheck contract test git-write" out="" label=""
while [ $# -gt 0 ]; do
  case "$1" in
    --runs) runs=$2; shift 2 ;;
    --slow-runs) slow=$2; shift 2 ;;
    --warmup) warmup=$2; shift 2 ;;
    --only) only=$2; shift 2 ;;
    --out) out=$2; shift 2 ;;
    --label) label=$2; shift 2 ;;
    -*) echo "unknown option $1" >&2; exit 2 ;;
    *) repo=$1; shift ;;
  esac
done
[ -n "$repo" ] || { echo "usage: bench.sh <clone> [options]" >&2; exit 2; }
repo=$(cd "$repo" && pwd)
here=$(cd "$(dirname "$0")" && pwd)
[ -n "$out" ] || out="$here/results/$(date +%Y%m%d-%H%M%S)${label:+-$label}"
mkdir -p "$out/logs" "$out/vitest"
out=$(cd "$out" && pwd)
case "$out/" in "$repo"/*) echo "The output folder must be outside the clone: $out" >&2; exit 1 ;; esac
has() { case " $only " in *" $1 "*) return 0 ;; *) return 1 ;; esac; }

for v in $(compgen -e); do case "$v" in X4_MODKIT_*|X4MK_*) unset "$v" ;; esac; done
if env | grep -q 91000001; then echo "An environment variable mentions profile 91000001, the user's own playthrough. Unset it first." >&2; exit 1; fi

results="$out/results.csv"
echo "workflow,run,ms,exit" > "$results"
cd "$repo"
g() { git -C "$repo" "$@"; }
slug() { printf '%s' "$1" | tr -cs 'A-Za-z0-9' '-' | sed 's/^-//; s/-$//' | tr '[:upper:]' '[:lower:]'; }

# once <log> <cmd...>: runs a command with stdin closed and output to <log>; sets $ms and $code.
once() {
  local log=$1; shift
  local t0=$EPOCHREALTIME
  set +e; "$@" </dev/null >"$log" 2>&1; code=$?; set -e
  local t1=$EPOCHREALTIME
  ms=$(awk -v a="$t0" -v b="$t1" 'BEGIN { printf "%.1f", (b - a) * 1000 }')
}

# measure <name> <n> <before-fn|-> <cmd...>: warm-ups, then n timed runs, each after the untimed <before-fn>.
measure() {
  local name=$1 n=$2 before=$3; shift 3
  local s i failed=0; s=$(slug "$name")
  for ((i = 1; i <= warmup; i++)); do [ "$before" = - ] || "$before" 0; once "$out/logs/$s-warmup$i.log" "$@"; done
  for ((i = 1; i <= n; i++)); do
    [ "$before" = - ] || "$before" "$i"
    once "$out/logs/$s-$i.log" "$@"
    echo "$name,$i,$ms,$code" >> "$results"
    [ "$code" = 0 ] || failed=$((failed + 1))
  done
  printf '%-40s %s run(s)%s\n' "$name" "$n" "$([ $failed = 0 ] || echo ", $failed FAILED (see logs)")"
}

assert_clean() {
  local dirty; dirty=$(g status --porcelain)
  [ -z "$dirty" ] || { printf 'The clone has uncommitted files %s; the bench needs a clean tree:\n%s\n' "$1" "$dirty" >&2; exit 1; }
}

branch=$(g branch --show-current)
[ -n "$branch" ] || { echo "The clone is on a detached HEAD; switch it to a branch" >&2; exit 1; }
assert_clean "before the bench"
crlf=$(g ls-files --eol | grep -c 'w/crlf' || true)
[ "$crlf" = 0 ] || { echo "$crlf tracked file(s) have CRLF line endings on disk. Renormalize with 'git rm -r --cached -q .' then 'git reset --hard'" >&2; exit 1; }
g fetch --quiet --prune origin
head=$(g rev-parse HEAD)
if [ "$branch" = main ] && [ "$head" != "$(g rev-parse origin/main)" ]; then
  echo "main is not at origin/main, and the hook would fast-forward it mid-bench: run 'git merge --ff-only origin/main' first" >&2; exit 1
fi

mount_of() { [ -n "$1" ] && df --output=target,fstype "$1" 2>/dev/null | tail -1 || true; }
B_LABEL=$label B_REPO=$repo B_HEAD=$head B_BRANCH=$branch B_RUNS=$runs B_SLOW=$slow B_WARMUP=$warmup B_ONLY=$only \
B_KERNEL=$(uname -r) B_CPU=$(grep -m1 'model name' /proc/cpuinfo | cut -d: -f2- | sed 's/^ *//') \
B_MEM=$(awk '/MemTotal/ { printf "%.0f GB visible to WSL", $2 / 1048576 }' /proc/meminfo) \
B_WORKTREES=$(g worktree list --porcelain | grep -c '^worktree ') \
B_TEMP=${TMPDIR:-/tmp} B_NPM_CACHE=$(npm config get cache 2>/dev/null || true) \
B_REPO_MOUNT=$(mount_of "$repo") B_TEMP_MOUNT=$(mount_of "${TMPDIR:-/tmp}") \
B_NODE=$(node --version) B_NPM=$(npm --version) B_GIT=$(git --version) B_GH=$(gh --version 2>/dev/null | head -1 || true) \
node -e '
const e = process.env;
const drive = (path, mount) => { const [drive, fs] = (mount || "").trim().split(/\s+/); return { path, drive, fs }; };
require("node:fs").writeFileSync(process.argv[1], JSON.stringify({
  label: e.B_LABEL, date: new Date().toISOString(), platform: "wsl", kernel: e.B_KERNEL, cpu: e.B_CPU, memory: e.B_MEM,
  repo: e.B_REPO, commit: e.B_HEAD, branch: e.B_BRANCH, worktrees: Number(e.B_WORKTREES),
  drives: { repo: drive(e.B_REPO, e.B_REPO_MOUNT), temp: drive(e.B_TEMP, e.B_TEMP_MOUNT), npmCache: drive(e.B_NPM_CACHE, e.B_REPO_MOUNT) },
  tools: { node: e.B_NODE, npm: e.B_NPM, git: e.B_GIT, bash: e.BASH_VERSION, gh: e.B_GH },
  runs: { runs: Number(e.B_RUNS), slowRuns: Number(e.B_SLOW), warmup: Number(e.B_WARMUP), only: e.B_ONLY.split(" ") },
}, null, 2));
' "$out/context.json"
echo "Bench of $repo at ${head:0:7} on '$branch', results in $out"

if has npm-ci; then
  clean_modules() { rm -rf "$repo/node_modules"; }
  [ "$warmup" -ge 1 ] || once "$out/logs/npm-ci-cache-fill.log" npm ci
  measure "npm ci" "$slow" clean_modules npm ci
elif [ ! -d node_modules ]; then
  echo "The clone has no node_modules; include npm-ci or run npm ci first" >&2; exit 1
fi

if has probes; then
  help=(--conditions=x4-modkit-source packages/runner/src/bin.ts --help)
  measure "probe: node -e 0" "$runs" - env -u NODE_COMPILE_CACHE node -e 0
  measure "probe: runner --help (no compile cache)" "$runs" - env -u NODE_COMPILE_CACHE node "${help[@]}"
  once "$out/logs/compile-cache-fill.log" env NODE_COMPILE_CACHE="$out/compile-cache" node "${help[@]}"
  measure "probe: runner --help (warm compile cache)" "$runs" - env NODE_COMPILE_CACHE="$out/compile-cache" node "${help[@]}"
  measure "probe: bash -c :" "$runs" - bash -c :
  measure "probe: git --version" "$runs" - git --version
fi

if has git; then
  measure "git status" "$runs" - git status
  measure "git log" "$runs" - git log -50 --oneline
  measure "git diff" "$runs" - git diff --stat HEAD~20 HEAD
  measure "git worktree list" "$runs" - git worktree list --porcelain
  measure "git fetch" "$runs" - git fetch --quiet --prune origin
fi

if has hook; then
  # shellcheck disable=SC2016 # expanded by the inner bash, as .claude/settings.json's command is
  measure "SessionStart hook" "$runs" - env CLAUDE_PROJECT_DIR="$repo" bash -c '"$CLAUDE_PROJECT_DIR"/.claude/hooks/session-start-sync.sh'
  [ "$(g rev-parse HEAD)" = "$head" ] || echo "warning: the hook moved HEAD: later workflows ran at a different commit" >&2
fi

has typecheck && measure "npm run typecheck" "$runs" - npm run typecheck
has contract && measure "npm run contract" "$runs" - npm run contract

if has test; then
  for ((i = 1; i <= warmup; i++)); do once "$out/logs/npm-test-warmup$i.log" env CI=1 npm test -- --reporter=default; done
  failed=0
  for ((i = 1; i <= slow; i++)); do
    once "$out/logs/npm-test-$i.log" env CI=1 npm test -- --reporter=default --reporter=json "--outputFile.json=$out/vitest/$i.json"
    echo "npm test,$i,$ms,$code" >> "$results"
    [ "$code" = 0 ] || failed=$((failed + 1))
  done
  printf '%-40s %s run(s)%s\n' "npm test" "$slow" "$([ $failed = 0 ] || echo ", $failed FAILED (see logs)")"
fi

if has git-write; then
  assert_clean "after the read-only workflows"
  scratch="bench-$(date +%Y%m%d%H%M%S)"
  g switch --quiet -c "$scratch"
  stage() { echo "run $1 $RANDOM" > "$repo/bench-scratch.txt"; g add bench-scratch.txt; }
  restore() { g switch --quiet --force "$branch"; g branch -D --quiet "$scratch" 2>/dev/null || true; rm -f "$repo/bench-scratch.txt"; }
  trap restore EXIT
  measure "git commit" "$runs" stage git commit --quiet -m bench
  restore; trap - EXIT
  back=$(g rev-parse HEAD~10)
  trap 'g switch --quiet "$branch"' EXIT
  for ((i = 1; i <= warmup; i++)); do once /dev/null git switch --quiet --detach "$back"; once /dev/null git switch --quiet "$branch"; done
  failed=0
  for ((i = 1; i <= runs; i++)); do
    if ((i % 2)); then once "$out/logs/git-switch-$i.log" git switch --quiet --detach "$back"
    else once "$out/logs/git-switch-$i.log" git switch --quiet "$branch"; fi
    echo "git switch,$i,$ms,$code" >> "$results"
    [ "$code" = 0 ] || failed=$((failed + 1))
  done
  g switch --quiet "$branch"; trap - EXIT
  printf '%-40s %s run(s)%s\n' "git switch" "$runs" "$([ $failed = 0 ] || echo ", $failed FAILED (see logs)")"
fi

echo
node "$here/summarize.mjs" "$out"
