#!/usr/bin/env bash
# A minimal test extension: content.xml, tests.xml and one MD script.
set -euo pipefail
mkdir -p "$(dirname 'mymod_tests/content.xml')"
cat > 'mymod_tests/content.xml' <<'X4EOF'
<?xml version="1.0" encoding="utf-8"?>
<content id="mymod_tests" name="My Mod tests" version="100" save="0" enabled="false">
  <dependency id="x4modkit_harness" name="x4-modkit harness"/>
  <dependency id="mymod" name="My Mod"/>
</content>
X4EOF
mkdir -p "$(dirname 'mymod_tests/tests.xml')"
cat > 'mymod_tests/tests.xml' <<'X4EOF'
<?xml version="1.0" encoding="utf-8"?>
<tests marker="[mymod-test]">
  <tier name="fast" gamestart="mymod_test_start"/>
  <tier name="full" gamestart="mymod_test_start" timing="real"/>
  <test id="board filled" cue="md.MyMod_Tests.Test_Board_Filled" tiers="fast full">
    <limit timing="default" value="10s"/>
    <limit timing="real" value="10s"/>
    <param name="min" value="3"/>
  </test>
</tests>
X4EOF
mkdir -p "$(dirname 'mymod_tests/md/mymod_tests.xml')"
cat > 'mymod_tests/md/mymod_tests.xml' <<'X4EOF'
<?xml version="1.0" encoding="utf-8"?>
<mdscript name="MyMod_Tests" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="md.xsd">
  <cues>
    <cue name="Ready">
      <conditions>
        <event_cue_signalled cue="md.MyMod.Setup_Done"/>
      </conditions>
      <actions>
        <signal_cue cue="md.X4Modkit_Harness.Ready"/>
      </actions>
    </cue>
    <cue name="Test_Board_Filled" instantiate="true">
      <conditions>
        <event_cue_signalled/>
      </conditions>
      <actions>
        <set_value name="$test" exact="event.param"/>
        <do_if value="global.$mymod_board? and global.$mymod_board.count ge $test.$min">
          <signal_cue_instantly cue="md.X4Modkit_Harness.Report" param="table[$result = 'PASS', $detail = '%s bounties on the board'.[global.$mymod_board.count]]"/>
        </do_if>
        <do_else>
          <signal_cue_instantly cue="md.X4Modkit_Harness.Report" param="table[$result = 'FAIL', $detail = 'fewer than %s bounties on the board'.[$test.$min]]"/>
        </do_else>
      </actions>
    </cue>
    <cue name="Test_Patrol_Returns" instantiate="true">
      <conditions>
        <event_cue_signalled/>
      </conditions>
      <actions>
        <set_value name="$test" exact="event.param"/>
        <signal_cue_instantly cue="md.MyMod.Start_Patrol" param="$test.$ships"/>
      </actions>
      <cues>
        <cue name="Patrol_Back">
          <conditions>
            <event_cue_signalled cue="md.MyMod.Patrol_Returned"/>
          </conditions>
          <actions>
            <signal_cue_instantly cue="md.X4Modkit_Harness.Report" param="table[$result = 'PASS', $detail = 'patrol of %s returned'.[parent.$test.$ships]]"/>
          </actions>
        </cue>
      </cues>
    </cue>
  </cues>
</mdscript>
X4EOF
