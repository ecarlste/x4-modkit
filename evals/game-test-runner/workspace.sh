#!/usr/bin/env bash
# Builds a game-test-runner case's workspace: a mod repo (`mymod` and its test extension `mymod_tests`) whose
# x4.env points the run archive at ./runs. Each case's scaffold.sh calls it with its mode and its own folder:
#
#   run <case>      a stand-in x4-mod-runner in node_modules/ at the version the agent pins, which replays the
#                   case's recorded run (fixture/runner.json) when the agent calls npx -y, with an .npmrc that
#                   keeps npm off the network. The case's run record
#                   (fixture/record/) is already in ./runs: the eval sandbox gives Bash no write access to the
#                   workspace, so the stand-in can't write it there itself
#   explain <case>  the case's run record already in ./runs/mymod/<run id>/
#
# Fixture files hold @REPO@ and @ARCHIVE@ where the record names the workspace and the run archive. A run case's
# record is re-dated to have ended a minute before the scaffold, its run id and folder too, so the agent replays a run
# of today rather than one weeks old (#221); an explain case's keeps its dates, since its prompt names the run id.
set -euo pipefail
mode=$1
case_dir=$(cd "$2" && pwd)
suite=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo_root=$(cd "$suite/../.." && pwd)
fixture=$case_dir/fixture
workspace=$PWD
archive=$workspace/runs

# Copies a fixture folder, filling in the workspace's paths; a third argument --redate also re-dates it.
place() {
  node "$repo_root/scripts/evals/place-fixture.ts" "$1" "$2" "$workspace" "$archive" ${3:+"$3"}
}

mkdir -p mod/md mymod_tests/md
cat > mod/content.xml <<'X4EOF'
<?xml version="1.0" encoding="utf-8"?>
<content id="mymod" name="My Mod" version="100" save="0">
  <dependency id="ego_dlc_split" name="Split Vendetta"/>
</content>
X4EOF
printf '<?xml version="1.0" encoding="utf-8"?>\n<mdscript name="MyMod"/>\n' > mod/md/mymod.xml
cat > mymod_tests/content.xml <<'X4EOF'
<?xml version="1.0" encoding="utf-8"?>
<content id="mymod_tests" name="My Mod tests" version="100" save="0" enabled="0">
  <dependency id="x4modkit_harness" name="x4-modkit harness"/>
  <dependency id="mymod" name="My Mod"/>
</content>
X4EOF
cp "$fixture/tests.xml" mymod_tests/tests.xml
printf '<?xml version="1.0" encoding="utf-8"?>\n<mdscript name="MyMod_Tests"/>\n' > mymod_tests/md/mymod_tests.xml
cat > x4.env <<EOF2
X4_PATH=/mnt/e/SteamLibrary/steamapps/common/X4 Foundations
X4_RUN_ARCHIVE=$archive
EOF2

case $mode in
  explain)
    for record in "$fixture"/record/*/; do place "$record" "$archive/mymod/$(basename "$record")"; done
    ;;
  run)
    version=$(grep -o -m1 'x4-mod-runner@[0-9][0-9A-Za-z.-]*' "$repo_root/plugin/agents/game-test-runner.md" | head -1)
    version=${version#x4-mod-runner@}
    stub=node_modules/x4-mod-runner
    mkdir -p "$stub/bin" node_modules/.bin
    printf '{"name":"x4-mod-runner","version":"%s","type":"module","bin":{"x4-mod-runner":"bin/x4-mod-runner.js"}}\n' "$version" > "$stub/package.json"
    cp "$suite/stub-runner.js" "$stub/bin/x4-mod-runner.js"
    chmod +x "$stub/bin/x4-mod-runner.js"
    ln -s ../x4-mod-runner/bin/x4-mod-runner.js node_modules/.bin/x4-mod-runner
    place "$fixture" "$stub/fixture" --redate
    if [[ -d $stub/fixture/record ]]; then
      mkdir -p "$archive/mymod"
      cp -R "$stub/fixture/record/." "$archive/mymod/"
    fi
    printf '{"name":"mymod","private":true,"devDependencies":{"x4-mod-runner":"%s"}}\n' "$version" > package.json
    # npx finds the pinned stand-in in node_modules/ without the registry, but npm's update notifier still reaches
    # registry.npmjs.org on a cold cache, which the sandbox blocks (#208). Offline, a pin the stand-in doesn't match
    # fails loudly instead of fetching the real runner.
    printf 'update-notifier=false\noffline=true\n' > .npmrc
    ;;
  *)
    echo "workspace.sh: unknown mode $mode" >&2
    exit 1
    ;;
esac
