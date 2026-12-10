/**
 * Builds the README demo's scenario into the folder given as the argument:
 *
 *   <dir>/game/              a tiny fake X4 install (vanilla wares.xml in 01.cat)
 *   <dir>/cheap_cells/       a mod whose diff has a typo'd ware id
 *   <dir>/x4.env             points the check at both
 *   <dir>/check-patches.ts   link to scripts/demo/check-patches.ts
 *   <dir>/merged.ts          link to scripts/demo/merged.ts
 *
 * Idempotent (it rebuilds the folder from scratch) and silent on success.
 * Usage: node scripts/demo/setup.ts <dir>
 */
import { rm, symlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { contentXml, diff, layer, writeInstall, writeLayer } from "../../packages/core/src/testing.ts";

const arg = process.argv[2];
if (!arg) {
  console.error("usage: node scripts/demo/setup.ts <dir>");
  process.exit(2);
}
const dir = resolve(arg);
const game = join(dir, "game");
const mod = join(dir, "cheap_cells");

const wares = `<?xml version="1.0" encoding="utf-8"?>
<wares>
  <ware id="energycells" name="Energy Cells" transport="container" volume="6">
    <price min="10" average="16" max="22"/>
  </ware>
  <ware id="hullparts" name="Hull Parts" transport="container" volume="12">
    <price min="146" average="196" max="246"/>
  </ware>
</wares>
`;

await rm(dir, { recursive: true, force: true });
await writeInstall(game, { vanilla: layer({ catalogs: [{ "libraries/wares.xml": wares }] }) });
await writeLayer(
  mod,
  layer({
    content: contentXml({ id: "cheap_cells", name: "Cheap Cells" }),
    loose: { "libraries/wares.xml": diff({ op: "replace", sel: "//ware[@id='energycels']/price/@max", content: "18" }) },
  }),
);
await writeFile(join(dir, "x4.env"), `X4_PATH=${game}\nX4_MOD_PATH=${mod}\n`);
for (const script of ["check-patches.ts", "merged.ts"]) await symlink(join(import.meta.dirname, script), join(dir, script));
