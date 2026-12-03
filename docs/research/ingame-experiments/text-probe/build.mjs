// Builds the throwaway extensions for x4-modkit#35: duplicate text pages, the neutral t/0001.xml
// fallback across layers, and whether md/<sub>/, libraries/<sub>/ and t/<sub>/ files are read.
// No game file is read or committed: every probe file is hand-written.
// Usage: node build.mjs <outdir> <pirates-gamestarts.xml>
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
const content = (folder, deps = []) =>
  put(folder, 'content.xml', `<?xml version="1.0" encoding="utf-8"?>
<!-- Throwaway experiment extension for x4-modkit#35. Delete after the run. -->
<content id="${folder}" name="${folder}" description="x4-modkit experiment (throwaway)" author="x4-modkit" version="100" date="2026-12-02" save="false" enabled="1">
  <dependency version="800"/>
${deps.map((d) => `  <dependency id="${d}" name="${d}"/>`).join('\n')}
</content>
`);
const started = `<conditions><check_any><event_game_started/><event_game_loaded/></check_any></conditions>`;
const mdHead = (name) => `<?xml version="1.0" encoding="utf-8"?>
<mdscript name="${name}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="md.xsd">`;
const langDiff = (pages) => `<?xml version="1.0" encoding="utf-8"?>
<diff>
  <add sel="/language">
${pages}
  </add>
</diff>
`;
const page = (id, ts) => `    <page id="${id}" title="x4mk" descr="x4mk" voice="no">
${ts.map(([t, text]) => `      <t id="${t}">${text}</t>`).join('\n')}
    </page>`;

// ---------- Host: gamestart, autostart, readouts, quit. Depends on SWI and every probe, so it loads last. ----------
const H = 'x4mk_t_host';
const PROBES = ['x4mk_t_t1', 'x4mk_t_t2', 'x4mk_t_t3', 'x4mk_t_t3n', 'x4mk_t_s1'];
content(H, ['SW Interworlds', ...PROBES]);
put(H, 'ui.xml', `<?xml version="1.0" encoding="utf-8"?>
<addon name="${H}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="../../ui/core/addon.xsd">
  <environment type="menus"><file name="ui/x4mk_autostart.lua"/></environment>
</addon>
`);
put(H, 'ui/x4mk_autostart.lua', `-- Starts the x4mk_test gamestart from the main menu (x4-modkit#35).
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
// A missing text logs "Property lookup failed: readtext.{p}.{t}" (seen in L6).
const READOUTS = [
  // Real SWI cases
  ['swi_1021_3', `readtext.{1021}.{3}`], // base l044 "Cash"; SWI neutral t/0001.xml adds a duplicate page 1021 with t3 "Credits"
  ['swi_101475_100', `readtext.{101475}.{100}`], // a page only SWI's neutral file has: "Custom Actions"
  ['swi_md_temp', `md.Sw_jobcheck.JobCheck.state`], // script only in SWI md/temp/sw_jobcheck.xml
  ['swi_md_temp2', `md.Test_own.Test.state`], // script only in SWI md/temp/test_own.xml
  // T1: l044 diff adds a second page 1002 (base: t2 "Goodbye", t1000 "(Main Menu)")
  ['t1_dup', `readtext.{1002}.{2}`], // "Goodbye" = first page wins per t; "x4mk T1 dup" = later page wins
  ['t1_new', `readtext.{1002}.{9901}`], // resolves = pages merged by id; fails = only one page 1002 is read
  ['t1_ctl', `readtext.{1002}.{1000}`], // base t untouched by T1
  // T2: one l044 file, two duplicate shapes
  ['t2_samepage', `readtext.{1790101}.{1}`], // one <page> holding t1 twice: "first" or "second"
  ['t2_twopages', `readtext.{1790102}.{1}`], // page 1790102 twice in the file, t1 in both: "A" or "B"
  ['t2_twopages_2', `readtext.{1790102}.{2}`], // t2 only in the second copy
  ['t2_twopages_3', `readtext.{1790102}.{3}`], // t3 only in the first copy
  // T3: extension ships only a neutral t/0001.xml diff, no l044
  ['t3_new', `readtext.{1790201}.{1}`], // resolves = the neutral diff patched base's English
  ['t3_dup', `readtext.{1002}.{20}`], // T3 also adds a duplicate page 1002 with t20 (base "\\(Back\\)")
  // T3n: extension ships only a neutral non-diff <language> t/0001.xml
  ['t3n_new', `readtext.{1790211}.{1}`],
  // S1: subfolders
  ['s1_md_sub', `md.X4MK_SUB.Run.state`], // script only in md/x4mksub/
  ['s1_md_ctl', `md.X4MK_SUBCTL.Run.state`], // control script in md/
  ['s1_lib_sub', `ware.x4mk_sub.name`], // ware only added by libraries/x4mksub/wares.xml
  ['s1_lib_ctl', `ware.x4mk_subctl.name`], // control ware via libraries/wares.xml
  ['s1_t_sub', `readtext.{1790301}.{1}`], // text only in t/x4mksub/0001-l044.xml
];
put(H, 'md/x4mk_t.xml', `${mdHead('X4MK_T')}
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

// ---------- T1: l044 diff adding a page whose id base already has ----------
content('x4mk_t_t1');
put('x4mk_t_t1', 't/0001-l044.xml', langDiff(page(1002, [[2, 'x4mk T1 dup'], [9901, 'x4mk T1 new']])));

// ---------- T2: same {page,t} twice inside one file ----------
content('x4mk_t_t2');
put('x4mk_t_t2', 't/0001-l044.xml', langDiff([
  page(1790101, [[1, 'x4mk T2 first'], [1, 'x4mk T2 second']]),
  page(1790102, [[1, 'x4mk T2 A'], [3, 'x4mk T2 A3']]),
  page(1790102, [[1, 'x4mk T2 B'], [2, 'x4mk T2 B2']]),
].join('\n')));

// ---------- T3: neutral t/0001.xml diff only (SWI's shape) ----------
content('x4mk_t_t3');
put('x4mk_t_t3', 't/0001.xml', langDiff([
  page(1790201, [[1, 'x4mk T3 neutral new']]),
  page(1002, [[20, 'x4mk T3 neutral dup']]),
].join('\n')));

// ---------- T3n: neutral non-diff <language> only ----------
content('x4mk_t_t3n');
put('x4mk_t_t3n', 't/0001.xml', `<?xml version="1.0" encoding="utf-8"?>
<language>
${page(1790211, [[1, 'x4mk T3n neutral plain']])}
</language>
`);

// ---------- S1: subfolders of md/, libraries/ and t/, each with a control at the top level ----------
const S1 = 'x4mk_t_s1';
content(S1);
const mdScript = (name, text) => `${mdHead(name)}
  <cues>
    <cue name="Run">
      ${started}
      <actions>
        <debug_text text="'x4mk ${text}'"/>
      </actions>
    </cue>
  </cues>
</mdscript>
`;
put(S1, 'md/x4mksub/x4mk_sub.xml', mdScript('X4MK_SUB', 'S1 md subfolder script ran'));
put(S1, 'md/x4mk_subctl.xml', mdScript('X4MK_SUBCTL', 'S1 md control script ran'));
const wareDiff = (id) => `<?xml version="1.0" encoding="utf-8"?>
<diff>
  <add sel="/wares">
    <ware id="${id}" name="x4mk ${id}" transport="container" volume="1" tags="noplayerblueprint">
      <price min="1" average="1" max="1"/>
    </ware>
  </add>
</diff>
`;
put(S1, 'libraries/x4mksub/wares.xml', wareDiff('x4mk_sub'));
put(S1, 'libraries/wares.xml', wareDiff('x4mk_subctl'));
put(S1, 't/x4mksub/0001-l044.xml', langDiff(page(1790301, [[1, 'x4mk S1 t subfolder']])));

console.log('built', out);
