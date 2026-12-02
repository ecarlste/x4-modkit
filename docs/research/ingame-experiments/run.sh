#!/usr/bin/env bash
# Runs the x4-modkit#14 experiments: installs the throwaway extensions, launches X4 8.00 twice
# (plain, then -prefersinglefiles) on its own profile 90000501, saves each debuglog, removes the
# extensions. Meant to run under the game lock: game-lock.sh --what x4modkit-exp -- run.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
X="/mnt/e/SteamLibrary/steamapps/common/X4 Foundations - 8.00"
PROOT="/mnt/c/Users/ecarl/OneDrive/Documents/Egosoft/X4"
PID_ID=90000501
PROF="$PROOT/$PID_ID"
EXTS=(x4mk_difftarget x4mk_diffpatch x4mk_l1_a x4mk_l1_b x4mk_l3 x4mk_l4_d1 x4mk_l4_s x4mk_l4_d2 x4mk_l5)
RES="$HERE/results"
mkdir -p "$RES"

running() { tasklist.exe 2>/dev/null | grep -i -E '^X4(_nonsteam)?\.exe' ; }
cleanup() {
  for e in "${EXTS[@]}"; do rm -rf "$X/extensions/$e"; done
  echo "cleanup: extensions removed"
}
trap cleanup EXIT

if running; then echo "X4 is running; refusing"; exit 1; fi

node "$HERE/build.mjs" "$HERE/ext" || exit 1
for e in "${EXTS[@]}"; do rm -rf "$X/extensions/$e"; cp -r "$HERE/ext/$e" "$X/extensions/$e"; done

mkdir -p "$PROF"
cp "$PROOT/90000301/config.xml" "$PROF/config.xml"
{
  printf '<?xml version="1.0" encoding="utf-8"?>\n<content>\n'
  printf '  <extension id="SW Interworlds" enabled="true" />\n'
  for id in apirateslife apirateslife_tests apirateslife_release_tests ws_2992233767 hh_swi_checks hh_swi_patch \
            hh_swi_selftest_real_timings hh_swi_selftest_showcase hh_swi_selftest_universe EquipmentTooltips \
            ws_2042901274 "Reaper's Ship Pack (SWI)" kuerteeUIExtensionsAndHUD; do
    printf '  <extension id="%s" enabled="false" />\n' "$id"
  done
  for id in x4mk_difftarget x4mk_diffpatch x4mk_l1_z x4mk_l1_y x4mk_l3 x4mk_l4_d1 x4mk_l4_s x4mk_l4_d2 x4mk_l5; do
    printf '  <extension id="%s" enabled="true" />\n' "$id"
  done
  printf '</content>\n'
} > "$PROF/content.xml"

launch() { # $1 = label, rest = extra args
  local label=$1; shift
  rm -f "$PROF/debuglog.txt"
  ( cd "$X" && ./X4_nonsteam.exe -skipintro -disablesound -debug all -logfile debuglog.txt -scriptlogfiles \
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

launch run1-plain
launch run2-prefersinglefiles -prefersinglefiles
echo done
