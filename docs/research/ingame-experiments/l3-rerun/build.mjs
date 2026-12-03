// Builds the throwaway extensions for x4-modkit#24: does a non-diff md/ or aiscripts/ file at a
// base game path replace the base script? Re-runs #14's inconclusive L3 so the outcome shows either way.
// Usage: node build.mjs <outdir> <pirates-gamestarts.xml>
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';

const [out, gamestarts] = process.argv.slice(2);
rmSync(out, { recursive: true, force: true });

const put = (folder, rel, text) => {
  const p = join(out, folder, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
};
const cat = (folder, name, files) => {
  let catText = '';
  const bufs = [];
  for (const [path, text] of Object.entries(files)) {
    const b = Buffer.from(text, 'utf8');
    catText += `${path} ${b.length} 1796169600 ${createHash('md5').update(b).digest('hex')}\n`;
    bufs.push(b);
  }
  put(folder, `${name}.cat`, catText);
  writeFileSync(join(out, folder, `${name}.dat`), Buffer.concat(bufs));
};
const content = (folder, deps = []) =>
  put(folder, 'content.xml', `<?xml version="1.0" encoding="utf-8"?>
<!-- Throwaway experiment extension for x4-modkit#24. Delete after the run. -->
<content id="${folder}" name="${folder}" description="x4-modkit experiment (throwaway)" author="x4-modkit" version="100" date="2026-12-02" save="false" enabled="1">
  <dependency version="800"/>
${deps.map((d) => `  <dependency id="${d}" name="${d}"/>`).join('\n')}
</content>
`);
const started = `<conditions><check_any><event_game_started/><event_game_loaded/></check_any></conditions>`;
const mdHead = (name) => `<?xml version="1.0" encoding="utf-8"?>
<mdscript name="${name}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="md.xsd">`;
const say = (text) => `<debug_text text="'x4mk ${text}'"/>`;
// A cue that prints once the game has started
const printCue = (cueName, text) => `
    <cue name="${cueName}">
      ${started}
      <actions>${say(text)}</actions>
    </cue>`;

// ---------- H: host: gamestart, autostart, checkers, aiscript orders, quit ----------
const H = 'x4mk_r_host';
content(H, ['SW Interworlds']);
put(H, 'ui.xml', `<?xml version="1.0" encoding="utf-8"?>
<addon name="${H}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="../../ui/core/addon.xsd">
  <environment type="menus"><file name="ui/x4mk_autostart.lua"/></environment>
</addon>
`);
put(H, 'ui/x4mk_autostart.lua', `-- Starts the x4mk_test gamestart from the main menu (x4-modkit#24 experiments).
local ffi = require("ffi")
local C = ffi.C
ffi.cdef[[ const char* GetGameStartName(); ]]
local startat
local started = false
local function onUpdate()
	if started or getElapsedTime() < startat then return end
	started = true
	DebugError("[x4mk] autostart: starting gamestart x4mk_test")
	NewGame("x4mk_test")
end
local function init()
	if ffi.string(C.GetGameStartName()) ~= "startmenu" then return end
	startat = getElapsedTime() + 1
	SetScript("onUpdate", onUpdate)
end
init()
`);
put(H, 'libraries/gamestarts.xml', readFileSync(gamestarts, 'utf8')
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace('id="apirateslife_test"', 'id="x4mk_test"')
  .replace(/name="A Pirate's Life: game tests"/, 'name="x4mk experiments"')
  .replace(/description="[^"]*"/, 'description="x4-modkit experiments"')
  .replace(/name="APL Test"/, 'name="x4mk"'));

// One checker script per lookup, so an unresolved cue reference can only take down its own script.
// Each prints "begin" first, then the looked-up value, 3 s after start (after the cues under test fire).
const checker = (id, expr) => put(H, `md/x4mk_chk_${id}.xml`, `${mdHead(`X4MK_CHK_${id.toUpperCase()}`)}
  <cues>
    <cue name="Run">
      ${started}
      <delay exact="3s"/>
      <actions>
        ${say(`CHK ${id} begin`)}
        <debug_text text="'x4mk CHK ${id} ${expr.replace(/'/g, '')} = ' + ${expr}"/>
      </actions>
    </cue>
  </cues>
</mdscript>
`);
checker('m1_new', 'md.Plot.X4MK_M1.state');
checker('m1_base', 'md.Plot.Actors.state');
checker('m1p_new', 'md.GS_Tutorial.X4MK_M1P.state');
checker('m1p_base', 'md.GS_Tutorial.Start.state');
checker('m2_new', 'md.GS_Fight.X4MK_M2.state');
checker('m2_base', 'md.GS_Fight.Start.state');
checker('m3_new', 'md.X4MK_M3.Run.state');
checker('m3_base', 'md.GS_Discover.Start.state');

// A0 control: an aiscript with a new name and order id; proves the order mechanism prints
put(H, 'aiscripts/x4mk_a0.xml', `<?xml version="1.0" encoding="utf-8"?>
<aiscript name="x4mk_a0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="aiscripts.xsd" version="1">
  <order id="X4MK_A0" name="x4mk A0" description="x4mk A0" category="internal"/>
  <attention min="unknown">
    <actions>
      <debug_text text="'x4mk A0 control aiscript ran'"/>
    </actions>
  </attention>
</aiscript>
`);
const ship = (name) => `
        <create_ship name="${name}" macro="gauntlet_macro" sector="player.sector">
          <owner exact="faction.player" overridenpc="true"/>
          <loadout ref="sw_gauntlet_outcast"/>
          <pilot><select faction="faction.galempire" tags="tag.aipilot"/></pilot>
          <safepos object="player.occupiedship" x="${name === '$ShipA0' ? 2 : 3}km" allowyaxis="true"/>
        </create_ship>`;
put(H, 'md/x4mk_r.xml', `${mdHead('X4MK_R')}
  <cues>
    <cue name="Orders">
      ${started}
      <delay exact="1s"/>
      <actions>
        ${say('R begin')}${ship('$ShipA0')}${ship('$ShipA1')}
        <debug_text text="'x4mk A ships: ' + $ShipA0.knownname + ' / ' + $ShipA1.knownname"/>
        <create_order id="'X4MK_A0'" object="$ShipA0" immediate="true"/>
        <!-- A1: base order id of aiscripts/move.race.xml, no params: base would fail on $checkpoints = null -->
        <create_order id="'MoveRaceCheckpoints'" object="$ShipA1" immediate="true"/>
        ${say('R orders given')}
      </actions>
      <cues>
        <cue name="Report">
          <delay exact="3s"/>
          <actions>
            <debug_text text="'x4mk A0 order now=' + @$ShipA0.order.id + ' A1 order now=' + @$ShipA1.order.id"/>
          </actions>
        </cue>
      </cues>
    </cue>
    <cue name="Quit">
      ${started}
      <delay exact="15s"/>
      <actions>
        <debug_text text="'x4mk quit'"/>
        <quit_to_desktop/>
      </actions>
    </cue>
  </cues>
</mdscript>
`);

// ---------- M1: loose md/plot.xml, same script name, base cue kept + a new cue (= #14's L3) ----------
content('x4mk_r_m1');
put('x4mk_r_m1', 'md/plot.xml', `${mdHead('Plot')}
  <cues>
    <cue name="Actors" />${printCue('X4MK_M1', 'M1 replaced: extension md/plot.xml (loose) is live')}
  </cues>
</mdscript>
`);

// ---------- M1p: the same, packed in ext_01.cat, on md/gs_tutorial.xml ----------
content('x4mk_r_m1p');
cat('x4mk_r_m1p', 'ext_01', { 'md/gs_tutorial.xml': `${mdHead('GS_Tutorial')}
  <cues>
    <cue name="Start" namespace="this" module="x4ep1_gamestart_tutorial" comment="Young Gun">
      <conditions><event_cue_signalled cue="md.Setup.GameStart" /></conditions>
      <actions></actions>
    </cue>${printCue('X4MK_M1P', 'M1p replaced: extension md/gs_tutorial.xml (packed) is live')}
  </cues>
</mdscript>
` });

// ---------- M2: a new path whose script name is a base script's (GS_Fight) ----------
content('x4mk_r_m2');
put('x4mk_r_m2', 'md/x4mk_m2.xml', `${mdHead('GS_Fight')}
  <cues>
    <cue name="Start" namespace="this" module="x4ep1_gamestart_fight" comment="The Dedicated Warrior">
      <conditions><event_cue_signalled cue="md.Setup.GameStart" /></conditions>
      <actions></actions>
    </cue>${printCue('X4MK_M2', 'M2 name collision: extension md/x4mk_m2.xml named GS_Fight is live')}
  </cues>
</mdscript>
`);

// ---------- M3: a base path (md/gs_discover.xml) holding a script with a new name ----------
content('x4mk_r_m3');
put('x4mk_r_m3', 'md/gs_discover.xml', `${mdHead('X4MK_M3')}
  <cues>${printCue('Run', 'M3 new name at base path: extension md/gs_discover.xml (X4MK_M3) is live')}
  </cues>
</mdscript>
`);

// ---------- A1: loose aiscripts/move.race.xml, same name and order id, prints instead of racing ----------
content('x4mk_r_a1');
put('x4mk_r_a1', 'aiscripts/move.race.xml', `<?xml version="1.0" encoding="utf-8"?>
<aiscript name="move.race" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="aiscripts.xsd" version="19">
  <order id="MoveRaceCheckpoints" name="{1041, 541}" description="{1041, 542}" category="internal">
    <params>
      <param name="checkpoints" type="internal" default="null"></param>
      <param name="checkpointleniency" type="internal" default="null"></param>
    </params>
  </order>
  <attention min="unknown">
    <actions>
      <debug_text text="'x4mk A1 replaced: extension aiscripts/move.race.xml is live'"/>
    </actions>
  </attention>
</aiscript>
`);

console.log('built', out);
