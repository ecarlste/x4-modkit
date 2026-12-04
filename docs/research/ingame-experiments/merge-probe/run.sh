#!/usr/bin/env bash
# Runs the x4-modkit#65 merge probes (catalog copies, relative sel): builds and installs the throwaway extensions, launches X4 8.00 once
# on its own profile 90000501, saves the debuglog, removes the extensions. Meant to run under the lock:
#   x4-pirates-life-mod/tools/game-lock.sh --what x4modkit-merge -- run.sh <pirates-gamestarts.xml>
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
GS=${1:?usage: run.sh <pirates-gamestarts.xml>}
X="/mnt/e/SteamLibrary/steamapps/common/X4 Foundations - 8.00"
PROOT="/mnt/c/Users/ecarl/OneDrive/Documents/Egosoft/X4"
PID_ID=90000501
PROF="$PROOT/$PID_ID"
EXTS=(x4mk_m_cat x4mk_m_rt x4mk_m_rp x4mk_m_host)
RES="$HERE/results"
BUILD=$(mktemp -d)
mkdir -p "$RES"

running() { tasklist.exe 2>/dev/null | grep -i -E '^X4(_nonsteam)?\.exe' ; }
cleanup() {
  for e in "${EXTS[@]}"; do rm -rf "$X/extensions/$e"; done
  rm -rf "$BUILD"
  echo "cleanup: extensions removed"
}
trap cleanup EXIT

if running; then echo "X4 is running; refusing"; exit 1; fi

node "$HERE/build.mjs" "$BUILD" "$GS" || exit 1
for e in "${EXTS[@]}"; do rm -rf "$X/extensions/$e"; cp -r "$BUILD/$e" "$X/extensions/$e"; done

# Profile: SWI, the DLCs and the probes on; every other installed extension off.
mkdir -p "$PROF"
cp "$PROOT/90000301/config.xml" "$PROF/config.xml"
{
  printf '<?xml version="1.0" encoding="utf-8"?>\n<content>\n'
  for d in "$X"/extensions/*/; do
    id=$(tr '\n' ' ' < "$d/content.xml" | grep -o -m1 '<content[^>]*' | grep -o ' id="[^"]*"' | head -n1 | sed 's/ id="//; s/"$//')
    [ -n "$id" ] || continue
    case "$id" in
      "SW Interworlds"|ego_dlc_*|x4mk_m_*) on=true ;;
      *) on=false ;;
    esac
    printf '  <extension id="%s" enabled="%s" />\n' "$id" "$on"
  done
  printf '</content>\n'
} > "$PROF/content.xml"
cp "$PROF/content.xml" "$RES/profile-content.xml"

launch() { # $1 = label, rest = extra args
  local label=$1; shift
  rm -f "$PROF/debuglog.txt"
  ( cd "$X" && ./X4_nonsteam.exe -skipintro -disablesound -nocputhrottle -nosoundthrottle -debug all -logfile debuglog.txt -scriptlogfiles \
      -personalfolderid "$PID_ID" "$@" >/dev/null 2>&1 & )
  local t=0
  while (( t < 360 )); do
    sleep 5; t=$((t+5))
    if [[ -f "$PROF/debuglog.txt" ]] && grep -q "x4mk quit" "$PROF/debuglog.txt"; then echo "$label: quit seen at ${t}s"; break; fi
    if (( t > 30 )) && ! running >/dev/null; then echo "$label: game exited at ${t}s"; break; fi
  done
  local w=0
  while running >/dev/null && (( w < 30 )); do sleep 2; w=$((w+2)); done
  if running >/dev/null; then echo "$label: killing X4"; taskkill.exe /IM X4_nonsteam.exe /F >/dev/null 2>&1; taskkill.exe /IM X4.exe /F >/dev/null 2>&1; sleep 3; fi
  cp "$PROF/debuglog.txt" "$RES/$label.debuglog.txt" 2>/dev/null || echo "$label: no debuglog"
}

launch run-plain
echo done
