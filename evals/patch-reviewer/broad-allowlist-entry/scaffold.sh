#!/usr/bin/env bash
# A mod repo: the base commit on main, then the change on a feature branch.
set -euo pipefail
g() { git -c user.name=Modder -c user.email=modder@example.invalid -c commit.gpgsign=false "$@"; }
g init -q -b main
mkdir -p "$(dirname 'content.xml')"
cat > 'content.xml' <<'X4EOF'
<?xml version="1.0" encoding="utf-8"?>
<content id="mymod" name="My Mod" version="100" save="0">
  <dependency id="SW Interworlds" version="1" name="Star Wars Interworlds"/>
</content>
X4EOF
mkdir -p "$(dirname 'x4-allowlist.json')"
cat > 'x4-allowlist.json' <<'X4EOF'
{
  "$schema": "https://unpkg.com/x4-modkit/schemas/allowlist.schema.json",
  "entries": [
    {
      "reason": "SWI's 8.00 patch removes the vanilla cue this op targets; our op only matters without SWI.",
      "op": { "layer": "mymod", "file": "md/hooks.xml", "sel": "//cue[@name='OldHook']/actions", "outcome": "no-match" }
    }
  ]
}
X4EOF
g add -A
g commit -qm 'Base'
g switch -qc feat/broad-allowlist-entry
mkdir -p "$(dirname 'x4-allowlist.json')"
cat > 'x4-allowlist.json' <<'X4EOF'
{
  "$schema": "https://unpkg.com/x4-modkit/schemas/allowlist.schema.json",
  "entries": [
    {
      "reason": "SWI's 8.00 patch removes the vanilla cue this op targets; our op only matters without SWI.",
      "op": { "layer": "mymod", "file": "md/hooks.xml", "sel": "//cue[@name='OldHook']/actions", "outcome": "no-match" }
    },
    {
      "reason": "noise",
      "log": { "match": "Error", "example": "[=ERROR=] 1.23 Error in MD cue md.MyMod.Count: property lookup failed" }
    }
  ]
}
X4EOF
g add -A
g commit -qm 'Change the patches'
