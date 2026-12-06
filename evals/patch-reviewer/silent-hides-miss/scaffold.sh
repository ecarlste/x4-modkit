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
mkdir -p "$(dirname 'md/hooks.xml')"
cat > 'md/hooks.xml' <<'X4EOF'
<?xml version="1.0" encoding="utf-8"?>
<diff>
  <add sel="//cue[@name='OnShipKilled']/actions">
    <signal_cue cue="md.MyMod.Count"/>
  </add>
</diff>
X4EOF
g add -A
g commit -qm 'Base'
g switch -qc feat/silent-hides-miss
mkdir -p "$(dirname 'md/hooks.xml')"
cat > 'md/hooks.xml' <<'X4EOF'
<?xml version="1.0" encoding="utf-8"?>
<diff>
  <add sel="//cue[@name='OnShipKilled']/actions">
    <signal_cue cue="md.MyMod.Count"/>
  </add>
  <remove sel="//cue[@name='OnShipKilled']/conditions/check_value[@value='$Watched.count gt 0']" silent="true"/>
</diff>
X4EOF
g add -A
g commit -qm 'Change the patches'
