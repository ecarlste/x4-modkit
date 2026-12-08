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

  test("a judged layer's malformed file is one unallowed file finding in checkReferences; the rest is judged", async () => {
    await using fixture = await install();

    const references = await checkReferences({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" }, judge: ["mod", "swi"] });

    expect(references.status).toBe("fail");
    expect(references.findings).toEqual([
      {
        verdict: "unallowed",
        subject: {
          kind: "file",
          problem: "not-well-formed",
          at: { layer: "swi", source: "loose", gamePath: "md/swi_broken.xml", line: expect.any(Number) },
          detail: expect.any(String),
        },
        runs: ["default"],
      },
    ]);
  });

  test("an unjudged layer's file that isn't UTF-8 is read leniently, as before", async () => {
    const bytes = Buffer.concat([Buffer.from('<mdscript name="Latin"><!-- caf'), Buffer.from([0xe9]), Buffer.from(' --><cues><cue name="Start"><actions><set_value name="$x" exact="ware.nosuchware"/></actions></cue></cues></mdscript>')]);
    await using fixture = await fakeInstall({
      vanilla: layer({ catalogs: [{ "libraries/wares.xml": '<wares><ware id="energycells"/></wares>' }] }),
      extensions: {
        swi: layer({ content: contentXml({ id: "swi" }), loose: { "md/latin.xml": bytes } }),
        mod: layer({ content: contentXml({ id: "mod", dependencies: ["swi"] }), loose: { "md/mod.xml": script("Mod", "ware.energycells") } }),
      },
    });

    const references = await checkReferences({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(references.status).toBe("pass");
    expect(references.findings.map((f) => [f.subject.kind, f.verdict, f.why])).toEqual([["reference", "info", "not-judged-layer"]]);
  });

  test("a broken text file is skipped alone: the rest of its language still defines ids", async () => {
    await using fixture = await fakeInstall({
      vanilla: layer({
        catalogs: [
          {
            "libraries/wares.xml": '<wares><ware id="energycells"/></wares>',
            "t/0001-l044.xml": '<language id="44"><page id="1001"><t id="1">Base</t></page></language>',
          },
        ],
      }),
      extensions: {
        swi: layer({ content: contentXml({ id: "swi" }), loose: { "t/0001-l044.xml": '<language><page id="1"><t id="1">x</language>' } }),
        mod: layer({
          content: contentXml({ id: "mod", dependencies: ["swi"] }),
          loose: {
            "t/0001-l044.xml": '<language id="44"><page id="90000"><t id="1">Mine</t></page></language>',
            "md/mod.xml": script("Mod", "ware.energycells", "{1001, 1}", "{90000, 1}"),
          },
        }),
      },
    });
    const stack = await resolveStack(fixture.path, "mod");

    const index = await buildIdIndex(stack);
    const references = await checkReferences({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(index.unparsed).toEqual([expect.objectContaining({ layer: "swi", gamePath: "t/0001-l044.xml" })]);
    expect(index.definitions.filter((d) => d.kind === "text").map((d) => d.id)).toEqual(expect.arrayContaining(["{1001,1}", "{90000,1}"]));
    expect(references.status).toBe("pass");
    expect(references.findings.filter((f) => f.verdict !== "info")).toEqual([]);
  });

  test("checkPatches still finds a judged text write another replaced when an unjudged text file is broken", async () => {
    await using fixture = await fakeInstall({
      vanilla: layer({ catalogs: [{ "t/0001-l044.xml": '<language id="44"><page id="1001"><t id="1">Base</t></page></language>' }] }),
      extensions: {
        swi: layer({ content: contentXml({ id: "swi" }), loose: { "t/0001-l044.xml": '<language><page id="1"><t id="1">x</language>' } }),
        mod: layer({
          content: contentXml({ id: "mod", dependencies: ["swi"] }),
          loose: { "t/0001-l044.xml": '<language id="44"><page id="90000"><t id="1">a</t><t id="1">b</t></page></language>' },
        }),
      },
    });

    const patches = await checkPatches({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(patches.findings.map((f) => [f.subject.kind, f.verdict])).toEqual([["op", "unallowed"]]);
    expect(patches.findings[0]!.subject).toMatchObject({ outcome: { kind: "shadowed", target: "t/0001-l044.xml" } });
  });
});

