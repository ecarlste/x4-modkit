#!/usr/bin/env bash
# Tiny demo-magic-style driver: print a prompt, "type" each command one
# character at a time, then run it for real. Run inside `asciinema rec`.
# Tunables via env: TYPE_MS (per char), BEAT_S (pause after output).
set -u

TYPE_MS=${TYPE_MS:-50}
BEAT_S=${BEAT_S:-2}
PROMPT=$'\e[1;32m$\e[0m '

prompt() { printf '%s' "$PROMPT"; }

# type_run CMD [PAUSE_AFTER]
type_run() {
  local cmd=$1 pause=${2:-$BEAT_S} i ms
  for ((i = 0; i < ${#cmd}; i++)); do
    printf '%s' "${cmd:i:1}"
    # +/-20 ms jitter so the typing doesn't look mechanical
    ms=$((TYPE_MS - 20 + RANDOM % 41))
    sleep "0.$(printf '%03d' "$ms")"
  done
  sleep 0.4                    # beat before "pressing Enter"
  printf '\n'
  eval "$cmd" || true          # FAIL beat exits 1; keep going
  printf '\n'                  # blank line between beats
  prompt                       # next prompt shows during the pause, like a real shell
  sleep "$pause"
}

clear
prompt
sleep 0.8
type_run "cat cheap_cells/libraries/wares.xml"
type_run "node check-patches.ts" 2.5
type_run "sed -i 's/energycels/energycells/' cheap_cells/libraries/wares.xml" 1.2
type_run "node check-patches.ts"
type_run "node merged.ts libraries/wares.xml //price" 0.5
exit 0
