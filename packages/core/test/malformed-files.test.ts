import { describe, expect, test } from "vitest";
import { buildIdIndex, checkPatches, checkReferences, findId, listFiles, resolveStack } from "x4-modkit";
import { contentXml, diff, fakeInstall, layer } from "x4-modkit/testing";

const script = (name: string, ...exacts: string[]) =>
  `<mdscript name="${name}"><cues><cue name="Start"><actions>${exacts
    .map((e) => `<set_value name="$x" exact="${e}"/>`)
    .join("")}</actions></cue></cues></mdscript>`;

/**
 * Real installs ship malformed files the game never trips over: a total
 * conversion's macro file with an unclosed element (SWI deathstar_01), a
 * leftover loose non-working-ui.xml. Here the peer `swi` ships such files
 * (one in md/, which the id index reads), and the judged `mod` doesn't touch them.
 */
async function install() {
  return await fakeInstall({
    vanilla: layer({ catalogs: [{ "libraries/wares.xml": '<wares><ware id="energycells"/></wares>' }] }),
    extensions: {
      swi: layer({
        content: contentXml({ id: "swi" }),
        catalogs: [{ "assets/units/size_xl/macros/deathstar_01.xml": '<macros><macro name="deathstar_01" class="ship_xl"></macros>' }],
        loose: { "non-working-ui.xml": "<addon><broken></addon>", "md/swi_broken.xml": '<mdscript name="Broken"><cues>' },
      }),
      mod: layer({
        content: contentXml({ id: "mod", dependencies: ["swi"] }),
        loose: {
          "libraries/wares.xml": diff({ op: "add", sel: "/wares", content: '<ware id="modware"/>' }),
          "md/mod.xml": script("Mod", "ware.modware", "ware.energycells"),
        },
      }),
    },
  });
}

describe("an unrelated malformed file doesn't break whole-stack operations", () => {
  test("listFiles lists it", async () => {
    await using fixture = await install();
    const stack = await resolveStack(fixture.path, "mod");

    const paths = (await listFiles(stack, "**")).files.map((f) => f.gamePath);

    expect(paths).toEqual(expect.arrayContaining(["md/swi_broken.xml", "non-working-ui.xml", "assets/units/size_xl/macros/deathstar_01.xml"]));
  });

  test("the id index skips it and reports it as unparsed; findId still answers", async () => {
    await using fixture = await install();
    const stack = await resolveStack(fixture.path, "mod");

    const index = await buildIdIndex(stack);
    const found = await findId(stack, "modware", { kind: "ware" });

    expect(index.unparsed).toEqual([
      { layer: "swi", source: "loose", gamePath: "md/swi_broken.xml", line: expect.any(Number), column: expect.any(Number) },
    ]);
    expect(found.kinds[0]?.definition?.at.layer).toBe("mod");
    expect(found.unparsed).toEqual(index.unparsed);
  });

  test("checkPatches and checkReferences judge the mod", async () => {
    await using fixture = await install();
    const options = { cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } };

    const patches = await checkPatches(options);
    const references = await checkReferences(options);

    expect(patches.status).toBe("pass");
    expect(references.status).toBe("pass");
  });

  test("checkReferences is not-checked when a judged layer's own file is malformed", async () => {
    await using fixture = await install();

    const references = await checkReferences({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" }, judge: ["mod", "swi"] });

    expect(references).toMatchObject({
      status: "not-checked",
      reason: { code: "install-xml-parse", details: { layer: "swi", gamePath: "md/swi_broken.xml" } },
    });
  });
});
