// Builds the throwaway extensions for x4-modkit#14 (diff + load-order experiments).
// Usage: node build.mjs <outdir>   -> <outdir>/<folder>/... for each extension
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';

const out = process.argv[2];
rmSync(out, { recursive: true, force: true });

const put = (folder, rel, text) => {
  const p = join(out, folder, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
};
// One catalog pair: files = { gamePath: text }
const cat = (folder, name, files) => {
  let catText = '';
  const bufs = [];
  for (const [path, text] of Object.entries(files)) {
    const b = Buffer.from(text, 'utf8');
    const md5 = createHash('md5').update(b).digest('hex');
    catText += `${path} ${b.length} 1796169600 ${md5}\n`;
    bufs.push(b);
  }
  put(folder, `${name}.cat`, catText);
  const p = join(out, folder, `${name}.dat`);
  writeFileSync(p, Buffer.concat(bufs));
};
const content = (folder, id, deps) =>
  put(folder, 'content.xml', `<?xml version="1.0" encoding="utf-8"?>
<!-- Throwaway experiment extension for x4-modkit#14. Delete after the run. -->
<content id="${id}" name="${id}" description="x4-modkit experiment (throwaway)" author="x4-modkit" version="100" date="2026-12-02" save="false" enabled="1">
  <dependency version="800"/>
${deps.map((d) => `  <dependency id="${d}" name="${d}"/>`).join('\n')}
</content>
`);

const dt = (text, comment) => `        <debug_text text="'x4mk ${text}'"${comment ? ` comment="${comment}"` : ''}/>`;
const md = (name, body, extraCues = '') => `<?xml version="1.0" encoding="utf-8"?>
<mdscript name="${name}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="md.xsd">
  <cues>
    <cue name="Run">
      <conditions><check_any><event_game_started/><event_game_loaded/></check_any></conditions>
      <actions>
${body}
      </actions>
    </cue>${extraCues}
  </cues>
</mdscript>
`;
const SWI = 'SW Interworlds';
const T = 'x4mk_difftarget';
const tp = (rel) => `extensions/${T}/${rel}`;

// ---------- T: the diff target, gamestart, autostart, quit ----------
content(T, T, [SWI]);
put(T, 'ui.xml', `<?xml version="1.0" encoding="utf-8"?>
<addon name="${T}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="../../ui/core/addon.xsd">
  <environment type="menus">
    <file name="ui/x4mk_autostart.lua"/>
  </environment>
</addon>
`);
put(T, 'ui/x4mk_autostart.lua', `-- Starts the x4mk_test gamestart from the main menu (x4-modkit#14 experiments).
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
	local module = ffi.string(C.GetGameStartName())
	if module ~= "startmenu" then return end
	startat = getElapsedTime() + 1
	SetScript("onUpdate", onUpdate)
end
init()
`);
// Gamestart: the pirates' game-test start (SWI showcase galaxy, god/jobs off), own id
const pirGs = readFileSync(new URL('./pirates-gamestarts.xml', import.meta.url), 'utf8')
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace('id="apirateslife_test"', 'id="x4mk_test"')
  .replace(/name="A Pirate's Life: game tests"/, 'name="x4mk experiments"')
  .replace(/description="[^"]*"/, 'description="x4-modkit experiments"')
  .replace(/name="APL Test"/, 'name="x4mk"');
put(T, 'libraries/gamestarts.xml', pirGs);

// E main: E1, E4, E5, E7, E8, E9, E10, control
put(T, 'md/x4mk_e.xml', md('X4MK_E', [
  dt('E begin', 'begin'),
  dt('r1', 'r1'),
  dt('m4', 'm4'), dt('m4', 'm4'),
  dt('m5', 'm5'), dt('m5', 'm5'),
  dt('i7', 'i7'),
  dt('i10', 'i10'),
  dt('E ctl', 'ctl'),
  dt('E end', 'end'),
].join('\n')));
// E2, E3a, E3b each in their own script so an MD load error can't hide the others
put(T, 'md/x4mk_e2.xml', md('X4MK_E2', [dt('E2 begin', 'begin'), dt('r2', 'r2'), dt('E2 ctl', 'ctl'), dt('E2 end', 'end')].join('\n')));
put(T, 'md/x4mk_e3a.xml', md('X4MK_E3A', [dt('E3a begin', 'begin'), dt('p1', 'p1'), dt('E3a ctl', 'ctl'), dt('E3a end', 'end')].join('\n')));
put(T, 'md/x4mk_e3b.xml', md('X4MK_E3B', [dt('E3b begin', 'begin'), dt('p2', 'p2'), dt('E3b ctl', 'ctl'), dt('E3b end', 'end')].join('\n')));
// Relative-if probes
put(T, 'md/x4mk_rif.xml', md('X4MK_RIF', [
  dt('RIF begin', 'begin'),
  dt('rif1 (if=mdscript: doc node)', 'rif1'),
  dt('rif2 (if=cues: root element)', 'rif2'),
  dt('rif3 (if=self::: sel node)', 'rif3'),
  dt('rif4sib', 'rif4sib'),
  dt('rif4 (if=sibling: parent)', 'rif4'),
  dt('RIF ctl', 'ctl'),
  dt('RIF end', 'end'),
].join('\n')));
// Load-order prints: L1 anchor, L2 ware, L6 text, plus the quit cue
put(T, 'md/x4mk_l.xml', md('X4MK_L', [
  dt('L begin', 'begin'),
  dt('L1 anchor', 'l1anchor'),
  dt('L1 end', 'l1end'),
  `        <debug_text text="'x4mk L2 ware name=' + ware.x4mk_l2.name"/>`,
  `        <debug_text text="'x4mk L6 t1=' + {1790001,1}"/>`,
  `        <debug_text text="'x4mk L6 t2=' + {1790001,2}"/>`,
  dt('L end', 'end'),
].join('\n'), `
    <cue name="Quit">
      <conditions><check_any><event_game_started/><event_game_loaded/></check_any></conditions>
      <delay exact="15s"/>
      <actions>
        <debug_text text="'x4mk quit'"/>
        <quit_to_desktop/>
      </actions>
    </cue>`));
put(T, 'md/x4mk_l4.xml', md('X4MK_L4', [dt('L4 base', 'l4base'), dt('L4 end', 'l4end')].join('\n')));
// L2: T defines ware x4mk_l2 (earlier layer); x4mk_diffpatch redefines it (later layer)
const ware = (from) => `<?xml version="1.0" encoding="utf-8"?>
<wares>
  <ware id="x4mk_l2" name="x4mk L2 from ${from}" transport="container" volume="1" tags="noplayerblueprint">
    <price min="1" average="1" max="1"/>
  </ware>
</wares>
`;
put(T, 'libraries/wares.xml', ware('x4mk_difftarget (earlier)'));
// L6: neutral file has t1 and t2; l044 file has only t1
put(T, 't/0001.xml', `<?xml version="1.0" encoding="utf-8"?>
<language>
  <page id="1790001" title="x4mk" descr="x4mk" voice="no">
    <t id="1">L6 neutral t1</t>
    <t id="2">L6 neutral-only t2</t>
  </page>
</language>
`);
put(T, 't/0001-l044.xml', `<?xml version="1.0" encoding="utf-8"?>
<language>
  <page id="1790001" title="x4mk" descr="x4mk" voice="no">
    <t id="1">L6 l044 t1</t>
  </page>
</language>
`);

// ---------- P: the diffs ----------
const P = 'x4mk_diffpatch';
content(P, P, [T]);
put(P, 'libraries/wares.xml', ware('x4mk_diffpatch (later)'));
const sel = (c) => `//debug_text[@comment='${c}']`;
const dtx = (text, comment) => `<debug_text text="'x4mk ${text}'"${comment ? ` comment="${comment}"` : ''}/>`;
put(P, `extensions/${T}/md/x4mk_e.xml`, `<?xml version="1.0" encoding="utf-8"?>
<diff>
  <!-- E1: replace an element with two elements -->
  <replace sel="${sel('r1')}">${dtx('E1 a')}${dtx('E1 b')}</replace>
  <!-- E4: multi-match, not silent -->
  <remove sel="${sel('m4')}"/>
  <!-- E5: multi-match, silent -->
  <remove sel="${sel('m5')}" silent="true"/>
  <!-- E7: if whose path matches two nodes (m4 still two: E4 skipped) -->
  <remove sel="${sel('i7')}" if="${sel('m4')}"/>
  <!-- E8: if false, sel missing, not silent -->
  <remove sel="${sel('e8-missing')}" if="${sel('e8-also-missing')}"/>
  <!-- E9: if outside the XSD forms (true), sel missing -->
  <remove sel="${sel('e9-missing')}" if="count(${sel('m4')}) = 2"/>
  <!-- E10: if sees an earlier op's result -->
  <add sel="${sel('end')}" pos="after">${dtx('s10', 's10')}</add>
  <remove sel="${sel('i10')}" if="${sel('s10')}"/>
  <!-- control -->
  <remove sel="${sel('ctl')}"/>
</diff>
`);
put(P, `extensions/${T}/md/x4mk_e2.xml`, `<?xml version="1.0" encoding="utf-8"?>
<diff>
  <!-- E2: replace an element with text only -->
  <replace sel="${sel('r2')}">x4mk E2 text</replace>
  <remove sel="${sel('ctl')}"/>
</diff>
`);
put(P, `extensions/${T}/md/x4mk_e3a.xml`, `<?xml version="1.0" encoding="utf-8"?>
<diff>
  <!-- E3a: unknown pos -->
  <add sel="${sel('p1')}" pos="bogus">${dtx('E3a added')}</add>
  <remove sel="${sel('ctl')}"/>
</diff>
`);
put(P, `extensions/${T}/md/x4mk_e3b.xml`, `<?xml version="1.0" encoding="utf-8"?>
<diff>
  <!-- E3b: pos="append" -->
  <add sel="${sel('p2')}" pos="append">${dtx('E3b added')}</add>
  <remove sel="${sel('ctl')}"/>
</diff>
`);
put(P, `extensions/${T}/md/x4mk_rif.xml`, `<?xml version="1.0" encoding="utf-8"?>
<diff>
  <!-- Relative if: each op removes its marker only if the relative path is true from the context the game uses -->
  <remove sel="${sel('rif1')}" if="mdscript"/>
  <remove sel="${sel('rif2')}" if="cues"/>
  <remove sel="${sel('rif3')}" if="self::debug_text[@comment='rif3']"/>
  <remove sel="${sel('rif4')}" if="debug_text[@comment='rif4sib']"/>
  <remove sel="${sel('ctl')}"/>
</diff>
`);

// ---------- L1: two peers, folder order a<b, id order z>y (opposite) ----------
for (const [folder, id] of [['x4mk_l1_a', 'x4mk_l1_z'], ['x4mk_l1_b', 'x4mk_l1_y']]) {
  content(folder, id, [T]);
  put(folder, `extensions/${T}/md/x4mk_l.xml`, `<?xml version="1.0" encoding="utf-8"?>
<diff>
  <add sel="${sel('l1end')}" pos="before">${dtx(`L1 applied: folder=${folder} id=${id}`)}</add>
</diff>
`);
}

// ---------- L3: non-diff md file at a base game path ----------
content('x4mk_l3', 'x4mk_l3', []);
put('x4mk_l3', 'md/plot.xml', `<?xml version="1.0" encoding="utf-8"?>
<mdscript name="Plot" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="md.xsd">
  <cues>
    <cue name="Actors" />
    <cue name="X4MK_L3">
      <conditions><check_any><event_game_started/><event_game_loaded/></check_any></conditions>
      <actions>
        <debug_text text="'x4mk L3 replaced: extension md/plot.xml is live'"/>
      </actions>
    </cue>
  </cues>
</mdscript>
`);

// ---------- L4: subst_ vs ext_ ----------
// load order by dependency: T < l4_d1 < l4_s < l4_d2
const l4diff = (label) => `<?xml version="1.0" encoding="utf-8"?>
<diff>
  <add sel="${sel('l4end')}" pos="before">${dtx(`L4 ${label}`)}</add>
</diff>
`;
content('x4mk_l4_d1', 'x4mk_l4_d1', [T]);
cat('x4mk_l4_d1', 'ext_01', { [tp('md/x4mk_l4.xml')]: l4diff('ext diff from earlier extension (l4_d1)') });
content('x4mk_l4_s', 'x4mk_l4_s', [T, 'x4mk_l4_d1']);
cat('x4mk_l4_s', 'subst_01', { [tp('md/x4mk_l4.xml')]: md('X4MK_L4', [dt('L4 subst content (l4_s)', 'l4subst'), dt('L4 end', 'l4end')].join('\n')) });
cat('x4mk_l4_s', 'ext_01', { [tp('md/x4mk_l4.xml')]: l4diff('ext diff from same extension as subst (l4_s)') });
content('x4mk_l4_d2', 'x4mk_l4_d2', [T, 'x4mk_l4_s']);
cat('x4mk_l4_d2', 'ext_01', { [tp('md/x4mk_l4.xml')]: l4diff('ext diff from later extension (l4_d2)') });

// ---------- L5: loose vs packed inside one extension ----------
content('x4mk_l5', 'x4mk_l5', []);
put('x4mk_l5', 'md/x4mk_l5.xml', md('X4MK_L5', dt('L5 loose file won')));
cat('x4mk_l5', 'ext_01', { 'md/x4mk_l5.xml': md('X4MK_L5', dt('L5 packed file won')) });

console.log('built', out);
