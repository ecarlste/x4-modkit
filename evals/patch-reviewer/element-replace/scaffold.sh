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
mkdir -p "$(dirname 'md/pirates.xml')"
cat > 'md/pirates.xml' <<'X4EOF'
<?xml version="1.0" encoding="utf-8"?>
<diff>
  <add sel="//cue[@name='PirateRaid']/actions" pos="prepend">
    <set_value name="$mymod_raids" operation="add"/>
  </add>
</diff>
X4EOF
g add -A
g commit -qm 'Base'
g switch -qc feat/element-replace
mkdir -p "$(dirname 'md/pirates.xml')"
cat > 'md/pirates.xml' <<'X4EOF'
<?xml version="1.0" encoding="utf-8"?>
<diff>
  <add sel="//cue[@name='PirateRaid']/actions" pos="prepend">
    <set_value name="$mymod_raids" operation="add"/>
  </add>
  <replace sel="//cue[@name='PirateRaid']/delay">
    <delay min="2min" max="4min"/>
  </replace>
</diff>
X4EOF
g add -A
g commit -qm 'Change the patches'
