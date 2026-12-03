// Builds the throwaway extensions for x4-modkit#29: outside libraries/, md/ and aiscripts/, does a
// non-diff XML file at an existing game path replace the file below, or append its root children?
// Base macro files are read from the install at build time; no game file is committed.
// Usage: node build.mjs <outdir> <install dir> <pirates-gamestarts.xml>
import { mkdirSync, writeFileSync, rmSync, readFileSync, openSync, readSync, closeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';

const [out, install, gamestarts] = process.argv.slice(2);
if (!gamestarts) throw new Error('usage: node build.mjs <outdir> <install dir> <pirates-gamestarts.xml>');
rmSync(out, { recursive: true, force: true });

// The newest base copy of a game path: the last base catalog that has it wins.
const baseFile = (gamePath) => {
  let found;
  for (let n = 1; n <= 99; n++) {
    const catPath = join(install, `${String(n).padStart(2, '0')}.cat`);
    let catText;
    try { catText = readFileSync(catPath, 'utf8'); } catch { continue; }
    let offset = 0;
    for (const line of catText.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const parts = line.split(' ');
      const size = Number(parts.at(-3));
      if (parts.slice(0, -3).join(' ').toLowerCase() === gamePath) found = { dat: catPath.replace(/\.cat$/, '.dat'), offset, size };
      offset += size;
    }
  }
  if (!found) throw new Error(`not in base catalogs: ${gamePath}`);
  const b = Buffer.alloc(found.size);
  const fd = openSync(found.dat, 'r');
  try { readSync(fd, b, 0, found.size, found.offset); } finally { closeSync(fd); }
  return b.toString('utf8').replace(/^﻿/, '');
};
const macroPath = (name) => `assets/units/size_s/macros/${name}.xml`;
const setHull = (xml, hull) => {
  const next = xml.replace(/<hull max="\d+"/, `<hull max="${hull}"`);
  if (next === xml) throw new Error('no <hull max> to change');
  return next;
};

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
<!-- Throwaway experiment extension for x4-modkit#29. Delete after the run. -->
<content id="${folder}" name="${folder}" description="x4-modkit experiment (throwaway)" author="x4-modkit" version="100" date="2026-12-02" save="false" enabled="1">
  <dependency version="800"/>
${deps.map((d) => `  <dependency id="${d}" name="${d}"/>`).join('\n')}
</content>
`);
const started = `<conditions><check_any><event_game_started/><event_game_loaded/></check_any></conditions>`;
const mdHead = (name) => `<?xml version="1.0" encoding="utf-8"?>
<mdscript name="${name}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="md.xsd">`;

// ---------- H: host: gamestart, autostart + UI check, one ship script per macro, quit ----------
const H = 'x4mk_p_host';
content(H, ['SW Interworlds']);
put(H, 'ui.xml', `<?xml version="1.0" encoding="utf-8"?>
<addon name="${H}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="../../ui/core/addon.xsd">
  <environment type="menus"><file name="ui/x4mk_autostart.lua"/></environment>
</addon>
`);
// U1 readout: X4MK_U1 is set only by the extension's Lua (its ui.xml was read); DebugConfig and
// ToReprString are globals that only base ui/addons/ego_debug/debug.lua defines (the base ui.xml survived).
put(H, 'ui/x4mk_autostart.lua', `-- Reports the U1 probe, then starts the x4mk_test gamestart from the main menu (x4-modkit#29).
local ffi = require("ffi")
local C = ffi.C
ffi.cdef[[ const char* GetGameStartName(); ]]
local startat
local started = false
local function onUpdate()
	if started or getElapsedTime() < startat then return end
	started = true
	DebugError("[x4mk] U1 X4MK_U1=" .. tostring(X4MK_U1) .. " DebugConfig=" .. type(DebugConfig) .. " ToReprString=" .. type(ToReprString))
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

// One script per macro, so a macro the game can't resolve can only take down its own script.
// Each prints "begin" first, then whether the ship exists and its max hull.
const shipCheck = (id, macro, x) => put(H, `md/x4mk_ship_${id}.xml`, `${mdHead(`X4MK_SHIP_${id.toUpperCase()}`)}
  <cues>
    <cue name="Run">
      ${started}
      <delay exact="2s"/>
      <actions>
        <debug_text text="'x4mk SHIP ${id} begin (${macro})'"/>
        <create_ship name="$Ship" macro="macro.${macro}" sector="player.sector">
          <owner exact="faction.player" overridenpc="true"/>
          <safepos object="player.occupiedship" x="${x}km" allowyaxis="true"/>
        </create_ship>
        <debug_text text="'x4mk SHIP ${id} ${macro} exists=' + @$Ship.exists + ' maxhull=' + @$Ship.maxhull"/>
      </actions>
    </cue>
  </cues>
</mdscript>
`);
shipCheck('s1_base', 'ship_par_s_fighter_01_b_macro', 2); // base 4400; missing if S1's file replaced it
shipCheck('s1_new', 'x4mk_s1_macro', 3); // 1111 if S1's file was read at all
shipCheck('s2', 'ship_arg_s_fighter_01_b_macro', 4); // base 3800, S2 file 2222
shipCheck('s2p', 'ship_tel_s_fighter_01_b_macro', 5); // base 4600, S2p file 3333
shipCheck('c', 'ship_arg_s_heavyfighter_01_b_macro', 6); // control, untouched: 5300

put(H, 'md/x4mk_p.xml', `${mdHead('X4MK_P')}
  <cues>
    <cue name="Quit">
      ${started}
      <delay exact="12s"/>
      <actions>
        <debug_text text="'x4mk quit'"/>
        <quit_to_desktop/>
      </actions>
    </cue>
  </cues>
</mdscript>
`);

// ---------- S1: loose assets/ macro file at a base path holding only a NEW macro ----------
// Replace: the base macro ship_par_s_fighter_01_b_macro is gone. Append: both exist.
const S1 = 'x4mk_p_s1';
content(S1);
const par = baseFile(macroPath('ship_par_s_fighter_01_b_macro'));
const s1 = setHull(par.replace('name="ship_par_s_fighter_01_b_macro"', 'name="x4mk_s1_macro"'), 1111);
if (!s1.includes('name="x4mk_s1_macro"')) throw new Error('S1 rename failed');
put(S1, macroPath('ship_par_s_fighter_01_b_macro'), s1);
put(S1, 'index/macros.xml', `<?xml version="1.0" encoding="utf-8"?>
<diff>
  <add sel="/index">
    <entry name="x4mk_s1_macro" value="assets\\units\\size_s\\macros\\ship_par_s_fighter_01_b_macro" />
  </add>
</diff>
`);

// ---------- S2: loose full copy of a base macro, same name, hull changed (the real-stack pattern) ----------
// 3800 = the base definition won (append, first wins). 2222 = the extension's won (replace, or last wins).
const S2 = 'x4mk_p_s2';
content(S2);
put(S2, macroPath('ship_arg_s_fighter_01_b_macro'), setHull(baseFile(macroPath('ship_arg_s_fighter_01_b_macro')), 2222));

// ---------- S2p: the same, packed in ext_01.cat ----------
const S2P = 'x4mk_p_s2p';
content(S2P);
cat(S2P, 'ext_01', { [macroPath('ship_tel_s_fighter_01_b_macro')]: setHull(baseFile(macroPath('ship_tel_s_fighter_01_b_macro')), 3333) });

// ---------- U1: loose ui/addons/ego_debug/ui.xml listing only the extension's own Lua ----------
// Replace: base debug.lua isn't loaded (DebugConfig nil). Append: both load.
const U1 = 'x4mk_p_u1';
content(U1);
put(U1, 'ui/addons/ego_debug/ui.xml', `<?xml version="1.0" encoding="UTF-8"?>
<addon name="ego_debug" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="../../core/coreaddon.xsd">
  <environment type="menus">
    <file name="x4mk_u1.lua" />
  </environment>
</addon>
`);
put(U1, 'ui/addons/ego_debug/x4mk_u1.lua', `-- x4-modkit#29 U1: proves the extension's ui/addons/ego_debug/ui.xml was read
X4MK_U1 = true
DebugError("[x4mk] U1 extension lua loaded; DebugConfig at load=" .. type(DebugConfig))
`);

// ---------- A1 control: #24's loose aiscripts/move.race.xml (known: appended, logs at load) ----------
const A1 = 'x4mk_p_a1';
content(A1);
put(A1, 'aiscripts/move.race.xml', `<?xml version="1.0" encoding="utf-8"?>
<aiscript name="move.race" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="aiscripts.xsd" version="19">
  <order id="MoveRaceCheckpoints" name="{1041, 541}" description="{1041, 542}" category="internal">
    <params>
      <param name="checkpoints" type="internal" default="null"></param>
      <param name="checkpointleniency" type="internal" default="null"></param>
    </params>
  </order>
  <attention min="unknown">
    <actions>
      <debug_text text="'x4mk A1 control'"/>
    </actions>
  </attention>
</aiscript>
`);

console.log('built', out);
