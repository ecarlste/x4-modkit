import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { describe, expect, test } from "vitest";
import { runner } from "./helpers.ts";
import { setup } from "./run-setup.ts";

/** Every file under `folder`, by its relative path, as bytes (base64). */
function tree(folder: string): Record<string, string> {
  const files: Record<string, string> = {};
  const visit = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) visit(path);
      else files[relative(folder, path)] = readFileSync(path).toString("base64");
    }
  };
  visit(folder);
  return files;
}

/** A playthrough's copy of the mod in the install's extensions\, older than the working tree. */
async function playthroughCopy(folder: string) {
  await mkdir(join(folder, "md"), { recursive: true });
  await writeFile(join(folder, "content.xml"), '<?xml version="1.0"?>\r\n<content id="mymod" version="90" enabled="1"/>\r\n');
  await writeFile(join(folder, "md", "mymod.xml"), "<mdscript name=\"MyMod\" old=\"1\"/>\n");
  await writeFile(join(folder, "ext_01.cat"), Buffer.from([0, 1, 2, 255, 254, 13, 10]));
  await mkdir(join(folder, "empty"));
}

describe("deploy", () => {
  test("stashes a playthrough's copy of the mod out of extensions\\ for the run and puts it back byte for byte", async () => {
    await using s = await setup();
    await playthroughCopy(s.deployed);
    const before = tree(s.deployed);
    const game = await s.script({ snapshot: { md: join(s.deployed, "md", "mymod.xml"), stash: join(s.install.path, "x4modkit.stash") } });

    const result = runner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.stderr).not.toContain("x4-mod-runner:");
    expect(result.code).toBe(0);
    const { snapshot } = game.started();
    expect(snapshot.md).toBe("<mdscript name=\"MyMod\"/>\n");
    expect(snapshot.stash).toHaveLength(1);
    expect(tree(s.deployed)).toEqual(before);
    expect(existsSync(join(s.deployed, "empty"))).toBe(true);
    expect(existsSync(join(s.install.path, "x4modkit.stash"))).toBe(false);
  });
});
