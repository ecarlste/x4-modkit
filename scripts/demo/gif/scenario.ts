/**
 * The README GIF's scenario, built into a folder:
 *
 *   <dir>/game/              a tiny fake install (vanilla wares.xml in 01.cat)
 *   <dir>/cheap_cells/       a mod whose diff patches the energycells price under a typo'd id
 *   <dir>/x4.env             points the check at both
 *   <dir>/check-patches.ts   link to ./check-patches.ts
 *   <dir>/merged.ts          link to ./merged.ts
 *
 * It rebuilds the folder from scratch. Needs no game, network or API key.
 */
import { rm, symlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { contentXml, diff, layer, writeInstall, writeLayer } from "x4-modkit/testing";

const WARES = `<?xml version="1.0" encoding="utf-8"?>
<wares>
  <ware id="energycells" name="Energy Cells" transport="container" volume="6">
    <price min="10" average="16" max="22"/>
  </ware>
  <ware id="hullparts" name="Hull Parts" transport="container" volume="12">
    <price min="146" average="196" max="246"/>
  </ware>
</wares>
`;

/** The scripts the GIF types, linked into the scenario so they run as `node <name>`. */
const SCRIPTS = ["check-patches.ts", "merged.ts"];

export async function writeScenario(folder: string): Promise<void> {
  const dir = resolve(folder);
  const install = join(dir, "game");
  const mod = join(dir, "cheap_cells");
  await rm(dir, { recursive: true, force: true });
  await writeInstall(install, { vanilla: layer({ catalogs: [{ "libraries/wares.xml": WARES }] }) });
  await writeLayer(
    mod,
    layer({
      content: contentXml({ id: "cheap_cells", name: "Cheap Cells" }),
      loose: { "libraries/wares.xml": diff({ op: "replace", sel: "//ware[@id='energycels']/price/@max", content: "18" }) },
    }),
  );
  // Relative paths resolve against x4.env's own folder, so the file says nothing about where the scenario lives.
  await writeFile(join(dir, "x4.env"), "X4_PATH=game\nX4_MOD_PATH=cheap_cells\n");
  for (const script of SCRIPTS) await symlink(join(import.meta.dirname, script), join(dir, script));
}
