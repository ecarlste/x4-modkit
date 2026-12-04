// Builds the throwaway extensions for x4-modkit#65: the same path in several catalogs (base and an
// extension's ext_01/ext_02), and a relative sel. No game file is read or committed: every probe
// file is hand-written, and the base readouts name real 8.00 macros whose catalog copies differ.
// Usage: node build.mjs <outdir> <pirates-gamestarts.xml>
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const [out, gamestarts] = process.argv.slice(2);
if (!gamestarts) throw new Error('usage: node build.mjs <outdir> <pirates-gamestarts.xml>');
rmSync(out, { recursive: true, force: true });

const put = (folder, rel, text) => {
  const p = join(out, folder, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
};
// A catalog pair: `.cat` lines `path size mtime md5`, the `.dat` holding the files back to back.
const catalog = (folder, name, files) => {
  const lines = [];
  const parts = [];
  for (const [path, text] of Object.entries(files)) {
    const bytes = Buffer.from(text, 'utf8');
    lines.push(`${path} ${bytes.length} 1796169600 ${createHash('md5').update(bytes).digest('hex')}`);
    parts.push(bytes);
  }
  put(folder, `${name}.cat`, lines.join('\n') + '\n');
  put(folder, `${name}.dat`, Buffer.concat(parts));
};
const content = (folder, deps = []) =>
  put(folder, 'content.xml', `<?xml version="1.0" encoding="utf-8"?>
<!-- Throwaway experiment extension for x4-modkit#65. Delete after the run. -->
<content id="${folder}" name="${folder}" description="x4-modkit experiment (throwaway)" author="x4-modkit" version="100" date="2026-12-03" save="false" enabled="1">
  <dependency version="800"/>
${deps.map((d) => `  <dependency id="${d}" name="${d}"/>`).join('\n')}
</content>
`);
const started = `<conditions><check_any><event_game_started/><event_game_loaded/></check_any></conditions>`;
const mdHead = (name) => `<?xml version="1.0" encoding="utf-8"?>
<mdscript name="${name}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="md.xsd">`;
// A script with one cue that prints each marker; a diff removes a marker to show its op applied.
const markerScript = (name, cue, markers) => `${mdHead(name)}
  <cues>
    <cue name="${cue}">
      ${started}
      <delay exact="2s"/>
      <actions>
${markers.map((m) => `        <debug_text text="'x4mk ${name} ${m}'" comment="${m}"/>`).join('\n')}
      </actions>
    </cue>
  </cues>
</mdscript>
`;
const wareDiff = (wares) => `<?xml version="1.0" encoding="utf-8"?>
<diff>
  <add sel="/wares">
${wares.map(([id, name]) => `    <ware id="${id}" name="${name}" transport="container" volume="1" tags="noplayerblueprint">
      <price min="1" average="1" max="1"/>
    </ware>`).join('\n')}
  </add>
</diff>
`;

// ---------- C2: one extension shipping the same paths in its ext_01 and ext_02 ----------
const C = 'x4mk_m_cat';
content(C);
catalog(C, 'ext_01', {
  // Same script name in both catalogs, different cue: if ext_01's copy is read at all as its own
  // script, the game logs "Script name 'X4MK_CAT' already found" (#14 L5).
  'md/x4mk_cat.xml': markerScript('X4MK_CAT', 'From01', ['ext01 copy ran']),
  'libraries/wares.xml': wareDiff([['x4mk_c01', 'x4mk c01 from ext_01'], ['x4mk_cboth', 'x4mk cboth from ext_01']]),
  // Control: a path only ext_01 has, so ext_01 is shown to load.
  'md/x4mk_cat01.xml': markerScript('X4MK_CAT01', 'Run', ['ext01-only control ran']),
});
catalog(C, 'ext_02', {
  'md/x4mk_cat.xml': markerScript('X4MK_CAT', 'From02', ['ext02 copy ran']),
  'libraries/wares.xml': wareDiff([['x4mk_c02', 'x4mk c02 from ext_02'], ['x4mk_cboth', 'x4mk cboth from ext_02']]),
});

// ---------- C3: relative sel. A target script, patched from another extension as #14 did ----------
const RT = 'x4mk_m_rt';
const RP = 'x4mk_m_rp';
content(RT);
put(RT, 'md/x4mk_rsel.xml', markerScript('X4MK_RSEL', 'Run', ['begin', 'rs1', 'rs2', 'rs3', 'rs4', 'ctl', 'end']));
put(RT, 'md/x4mk_rselctl.xml', markerScript('X4MK_RSELCTL', 'Run', ['begin', 'ctl', 'end']));
content(RP, [RT]);
const dt = (m) => `debug_text[@comment='${m}']`;
put(RP, `extensions/${RT}/md/x4mk_rsel.xml`, `<?xml version="1.0" encoding="utf-8"?>
<diff>
  <!-- Relative sel: each op removes its marker only if the path matches from the context the game uses -->
  <remove sel="mdscript/cues/cue[@name='Run']/actions/${dt('rs1')}"/>
  <remove sel="cues/cue[@name='Run']/actions/${dt('rs2')}"/>
  <remove sel=".//${dt('rs3')}"/>
  <remove sel="descendant::${dt('rs4')}"/>
  <!-- Control in the same file: absolute, after the relative ops -->
  <remove sel="//${dt('ctl')}"/>
</diff>
`);
// Control in its own script, so a load error in the probe file can't hide the result.
put(RP, `extensions/${RT}/md/x4mk_rselctl.xml`, `<?xml version="1.0" encoding="utf-8"?>
<diff>
  <remove sel="//${dt('ctl')}"/>
</diff>
`);

// ---------- Host: gamestart, autostart, readouts, quit. Depends on every probe, so it loads last. ----------
const H = 'x4mk_m_host';
content(H, [C, RT, RP]);
put(H, 'ui.xml', `<?xml version="1.0" encoding="utf-8"?>
<addon name="${H}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="../../ui/core/addon.xsd">
  <environment type="menus"><file name="ui/x4mk_autostart.lua"/></environment>
</addon>
`);
put(H, 'ui/x4mk_autostart.lua', `-- Starts the x4mk_test gamestart from the main menu (x4-modkit#65).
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

// One cue per readout, so a failed lookup can only take down its own line.
const READOUTS = [
  // C1: real 8.00 macros whose base catalog copies differ (no extension touches them)
  ['c1_betty_female', `macro.entity_betty_macro.isfemale`], // 01: no female attr (false); 05: female="1" (true)
  ['c1_destroyer_rawname', `macro.weapon_arg_l_destroyer_01_mk1_macro.rawname`], // 01: {20105,3001}; 07: {20105,3004}
  ['c1_destroyer_name', `macro.weapon_arg_l_destroyer_01_mk1_macro.name`],
  // C2: ext_01 vs ext_02 in one extension
  ['c2_c01', `ware.x4mk_c01.name`], // resolves = ext_01's diff applied too; fails = ext_02's file replaced it
  ['c2_c02', `ware.x4mk_c02.name`],
  ['c2_cboth', `ware.x4mk_cboth.name`],
];
put(H, 'md/x4mk_m.xml', `${mdHead('X4MK_M')}
  <cues>
${READOUTS.map(([id, expr]) => `    <cue name="R_${id}">
      ${started}
      <delay exact="3s"/>
      <actions>
        <debug_text text="'x4mk R ${id} = [' + (${expr}) + ']'"/>
      </actions>
    </cue>`).join('\n')}
    <cue name="Quit">
      ${started}
      <delay exact="10s"/>
      <actions>
        <debug_text text="'x4mk quit'"/>
        <quit_to_desktop/>
      </actions>
    </cue>
  </cues>
</mdscript>
`);

console.log('built', out);
