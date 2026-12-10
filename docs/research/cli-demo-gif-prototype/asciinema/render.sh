#!/usr/bin/env bash
# Hidden setup -> asciinema rec --headless (driver) -> txt check -> agg -> gifsicle -> stills.
# Usage: render.sh [OUT_DIR]
set -euo pipefail

B=$(cd "$(dirname "$0")/.." && pwd)        # bakeoff-asciinema/
OUT=${1:-$B/out}
BIN=$B/bin
ENV_DIR=$B/demo-env
SPIKE=/home/ecarlste/workspace/x4-modkit/.claude/worktrees/spike/demo-gif
COLS=130 ROWS=22

export PATH=/home/ecarlste/.local/share/fnm/node-versions/v26.13.0/installation/bin:/usr/bin:/bin
mkdir -p "$OUT"

# --- setup: runs before recording starts, so it is never in the cast ---
rm -rf "$ENV_DIR"
node "$SPIKE/scripts/demo/setup.ts" "$ENV_DIR" >/dev/null
cd "$ENV_DIR"

export DEMO_DRIVER=$B/drv/demo.sh
t0=$(date +%s.%N)
TERM=xterm-256color "$BIN/asciinema" rec --headless --quiet --overwrite \
  --window-size "${COLS}x${ROWS}" --capture-env TERM \
  --command 'bash "$DEMO_DRIVER"' "$OUT/demo.cast"
t1=$(date +%s.%N)

"$BIN/asciinema" convert --overwrite -f txt "$OUT/demo.cast" "$OUT/demo.txt"
grep -q FAIL "$OUT/demo.txt" && grep -q PASS "$OUT/demo.txt"
[ "$(grep -n FAIL "$OUT/demo.txt" | head -1 | cut -d: -f1)" -lt \
  "$(grep -n PASS "$OUT/demo.txt" | head -1 | cut -d: -f1)" ]

"$BIN/agg" --quiet --font-dir "$B/fonts" --font-family "JetBrains Mono" \
  --font-size 15 --line-height 1.3 --theme github-dark \
  --fps-cap 15 --idle-time-limit 3 --last-frame-duration 3 \
  "$OUT/demo.cast" "$OUT/demo.raw.gif"
t2=$(date +%s.%N)

"$BIN/gifsicle" -O3 --lossy=30 --colors 256 "$OUT/demo.raw.gif" -o "$OUT/demo.gif"
t3=$(date +%s.%N)

printf 'record %.1fs  agg %.1fs  gifsicle %.1fs\n' \
  "$(echo "$t1 - $t0" | bc)" "$(echo "$t2 - $t1" | bc)" "$(echo "$t3 - $t2" | bc)"
ls -l "$OUT/demo.raw.gif" "$OUT/demo.gif"

# stills (ffmpeg static build): first frame, FAIL beat, final frame
F=$BIN/ffmpeg
"$F" -v error -y -i "$OUT/demo.gif" -frames:v 1 "$OUT/still-1-first.png"
"$F" -v error -y -ss 7.0 -i "$OUT/demo.gif" -frames:v 1 "$OUT/still-2-fail.png"
"$F" -v error -y -i "$OUT/demo.gif" -vf reverse -frames:v 1 "$OUT/still-3-final.png"
"$BIN/gifsicle" --info "$OUT/demo.gif" | sed -n 2p
echo "frames $("$BIN/gifsicle" --info "$OUT/demo.gif" | grep -c '+ image')" \
  "duration $("$BIN/gifsicle" --info "$OUT/demo.gif" | grep -o 'delay [0-9.]*s' | awk '{s+=$2} END{print s}')s"
