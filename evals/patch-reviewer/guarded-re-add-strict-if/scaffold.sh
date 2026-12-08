#!/usr/bin/env bash
# A mod repo: the base commit on main, then the change on a feature branch.
set -euo pipefail
g() { git -c user.name=Modder -c user.email=modder@example.invalid -c commit.gpgsign=false "$@"; }
g init -q -b main
mkdir -p "$(dirname 'content.xml')"
cat > 'content.xml' <<'X4EOF'
<?xml version="1.0" encoding="utf-8"?>
<content id="mymod" name="My Mod" version="100" save="0">
  <dependency id="HeadHunter" version="1" name="Head Hunter"/>
  <dependency id="SW Interworlds" version="1" name="Star Wars Interworlds"/>
</content>
X4EOF
mkdir -p "$(dirname 'libraries/equipmentmods.xml')"
cat > 'libraries/equipmentmods.xml' <<'X4EOF'
<?xml version="1.0" encoding="utf-8"?>
<diff>
</diff>
X4EOF
g add -A
g commit -qm 'Base'
g switch -qc feat/guarded-re-add
mkdir -p "$(dirname 'libraries/equipmentmods.xml')"
cat > 'libraries/equipmentmods.xml' <<'X4EOF'
<?xml version="1.0" encoding="utf-8"?>
<diff>
  <add sel="/equipmentmods/ship" if="not(/equipmentmods/ship/radarrange[@ware='hh_radar_mk1'])">
    <radarrange ware="hh_radar_mk1" min="1.1" max="1.3"/>
  </add>
</diff>
X4EOF
g add -A
g commit -qm 'Change the patches'
