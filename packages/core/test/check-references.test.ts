import { mkdtempDisposable, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { checkReferences, formatReport, resolveStack, type CheckReport } from "x4-modkit";
import { contentXml, diff, fakeInstall, layer, type Files } from "x4-modkit/testing";

const WARES = '<wares><ware id="energycells"/><ware id="food"/></wares>';

const script = (name: string, ...exacts: string[]) =>
  `<mdscript name="${name}"><cues><cue name="Start"><actions>${exacts
    .map((e) => `<set_value name="$x" exact="${e}"/>`)
    .join("")}</actions></cue></cues></mdscript>`;

const dangling = (report: CheckReport) =>
  report.findings.map((f) =>
    f.subject.kind === "reference"
      ? [f.subject.idKind, f.subject.reference.id, f.subject.reference.at.layer, f.subject.reference.at.gamePath, f.verdict, f.why]
      : [f.subject.kind],
  );

async function modInstall(modFiles: Files, vanillaFiles: Record<string, string> = {}) {
  return await fakeInstall({
    vanilla: layer({ catalogs: [{ "libraries/wares.xml": WARES, ...vanillaFiles }] }),
    extensions: { mod: layer({ content: contentXml({ id: "mod" }), loose: modFiles }) },
  });
}

describe("checkReferences", () => {
  test("a judged file that isn't UTF-8 is skipped as one unallowed file finding; the rest is judged as usual", async () => {
    const bytes = Buffer.concat([Buffer.from('<mdscript name="Bad">\n<!-- '), Buffer.from([0xc3, 0x28]), Buffer.from(" --></mdscript>")]);
    await using install = await modInstall({ "md/bad.xml": bytes, "md/mod.xml": script("Mod", "ware.energycels") });

    const report = await checkReferences({ cwd: install.path, env: { X4_PATH: install.path }, stack: { top: "mod" } });

    expect(report.status).toBe("fail");
    expect(dangling(report)).toEqual([["file"], ["ware", "energycels", "mod", "md/mod.xml", "unallowed", undefined]]);
    expect(report.findings[0]).toMatchObject({
      verdict: "unallowed",
      subject: { kind: "file", problem: "not-utf8", at: { layer: "mod", source: "loose", gamePath: "md/bad.xml" }, offset: 27 },
    });
  });

  test("a judged text file that isn't well-formed is one file finding; references into it dangle", async () => {
    await using install = await modInstall({
      "t/0001-l044.xml": '<language id="44"><page id="90000"><t id="1">Hi</t></language>',
      "md/mod.xml": script("Mod", "ware.energycells", "{90000, 1}"),
    });

    const report = await checkReferences({ cwd: install.path, env: { X4_PATH: install.path }, stack: { top: "mod" } });

    expect(report.findings.map((f) => [f.subject.kind, f.verdict])).toEqual([
      ["file", "unallowed"],
      ["reference", "unallowed"],
    ]);
    expect(report.findings[0]!.subject).toMatchObject({ problem: "not-well-formed", at: { layer: "mod", gamePath: "t/0001-l044.xml" } });
  });

  test("an id the top layer names that nothing defines fails; a defined one is no finding; other layers' are info", async () => {
    await using install = await modInstall(
      { "md/mod.xml": script("Mod", "ware.energycells", "ware.energycels", "faction.argon") },
      { "md/base.xml": script("Base", "ware.gone") },
    );

    const report = await checkReferences({ cwd: install.path, env: { X4_PATH: install.path }, stack: { top: "mod" } });

    expect(report).toMatchObject({ check: "references", status: "fail", stack: { top: "mod" }, runs: [{ id: "default" }] });
    expect(dangling(report)).toEqual([
      ["ware", "gone", "vanilla", "md/base.xml", "info", "not-judged-layer"],
      ["ware", "energycels", "mod", "md/mod.xml", "unallowed", undefined],
      ["faction", "argon", "mod", "md/mod.xml", "unallowed", undefined],
    ]);
    expect(report.findings[1]!.subject).toMatchObject({
      reference: { attribute: "exact", value: "ware.energycels", via: "expression", path: "/mdscript/cues/cue/actions/set_value[2]" },
    });
    expect(formatReport(report)).toContain("dangling ware energycels: mod md/mod.xml");
  });

  test("a reference a judged layer's diff adds to a base file is that layer's", async () => {
    await using install = await modInstall(
      { "libraries/jobs.xml": diff({ op: "add", sel: "/jobs/job", content: '<basket wares="[food, nosuchware]"/>' }) },
      { "libraries/jobs.xml": '<jobs><job id="j"><basket wares="[food, missing_base]"/></job></jobs>' },
    );

    const report = await checkReferences({ cwd: install.path, env: { X4_PATH: install.path }, stack: { top: "mod" } });

    expect(dangling(report)).toEqual([
      ["ware", "missing_base", "vanilla", "libraries/jobs.xml", "info", "not-judged-layer"],
      ["ware", "nosuchware", "mod", "libraries/jobs.xml", "unallowed", undefined],
    ]);
  });

  test("a macro whose index entry names a file that doesn't define it dangles", async () => {
    await using install = await modInstall(
      { "libraries/jobs.xml": '<jobs><job id="j"><ship macro="ship_a"/><ship macro="ship_b"/></job></jobs>' },
      {
        "index/macros.xml": '<index><entry name="ship_*" value="assets\\ships\\ships"/></index>',
        "assets/ships/ships.xml": '<macros><macro name="ship_a"/></macros>',
      },
    );

    const report = await checkReferences({ cwd: install.path, env: { X4_PATH: install.path }, stack: { top: "mod" } });

    expect(dangling(report)).toEqual([["macro", "ship_b", "mod", "libraries/jobs.xml", "unallowed", undefined]]);
  });

  test("a macro reference that differs from its definition only in case resolves; a ware's still dangles", async () => {
    await using install = await modInstall(
      { "libraries/jobs.xml": '<jobs><job id="j"><ship macro="cluster_23_macro"/><basket wares="[Food]"/></job></jobs>' },
      {
        "index/macros.xml": '<index><entry name="Cluster_23_macro" value="maps\\clusters"/></index>',
        "maps/clusters.xml": '<macros><macro name="Cluster_23_macro"/></macros>',
      },
    );

    const report = await checkReferences({ cwd: install.path, env: { X4_PATH: install.path }, stack: { top: "mod" } });

    expect(dangling(report)).toEqual([["ware", "Food", "mod", "libraries/jobs.xml", "unallowed", undefined]]);
  });

  test("references built from variables are skipped silently", async () => {
    await using install = await modInstall({
      "md/mod.xml": script("Mod", "ware.{$name}", "ware.food_{$x}", "$ship.macro", "macro.{$m}", "ware.food"),
      "libraries/jobs.xml": '<jobs><job id="j"><basket wares="$wares"/><ship macro="{$m}"/></job></jobs>',
    });

    const report = await checkReferences({ cwd: install.path, env: { X4_PATH: install.path }, stack: { top: "mod" } });

    expect(report.status).toBe("pass");
    expect(report.findings).toEqual([]);
  });

  test("the default allowlist allows a dangling reference; an entry that allows nothing is stale", async () => {
    await using install = await modInstall({ "md/mod.xml": script("Mod", "ware.later") });
    await writeFile(
      join(install.path, "x4-allowlist.json"),
      JSON.stringify({
        entries: [
          { ref: { layer: "mod", kind: "ware", id: "later" }, reason: "ships with the next DLC" },
          { ref: { layer: "mod", kind: "ware", id: "fixed" }, reason: "was missing once" },
        ],
      }),
    );

    const report = await checkReferences({ cwd: install.path, env: { X4_PATH: install.path }, stack: { top: "mod" } });

    expect(report.findings).toMatchObject([{ verdict: "allowed", entry: { index: 0 } }]);
    expect(report.entries.stale).toMatchObject([{ index: 1 }]);
    expect(report.status).toBe("fail");
  });

  test("a second check of the same resolved stack reuses what was read for each order", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "libraries/wares.xml": WARES }] }),
      extensions: {
        mod: layer({ content: contentXml({ id: "mod" }), loose: { "md/mod.xml": script("Mod", "ware.nope") } }),
        peer: layer({ content: contentXml({ id: "peer" }), loose: { "md/peer.xml": script("Peer", "ware.food") } }),
      },
    });
    const stack = await resolveStack(install.path, "mod", { extraLayers: ["peer"] });
    const options = { cwd: install.path, env: { X4_PATH: install.path }, stack: { top: "mod" }, orders: "all" as const, resolveStack: async () => stack };
    const first = await checkReferences(options);

    // Reading either order's files again would now fail.
    await rm(join(install.extension("mod"), "md"), { recursive: true });
    const second = await checkReferences(options);

    expect(first.runs).toHaveLength(2);
    expect(dangling(first)).toHaveLength(1);
    expect(second).toEqual(first);
  });

  test("orders all judges every allowed order together", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "libraries/wares.xml": WARES }] }),
      extensions: {
        mod: layer({ content: contentXml({ id: "mod" }), loose: { "md/mod.xml": script("Mod", "ware.peerware") } }),
        peer: layer({ content: contentXml({ id: "peer" }), loose: { "md/peer.xml": script("Peer", "ware.food") } }),
      },
    });

    const report = await checkReferences({ cwd: install.path, env: { X4_PATH: install.path }, stack: { top: "mod", extraLayers: ["peer"] }, orders: "all" });

    expect(report.runs.map((r) => r.id)).toEqual(["default", "order-2"]);
    expect(report.findings).toMatchObject([{ verdict: "unallowed", runs: ["default", "order-2"] }]);
  });

  test("text references are judged per language, English by default, one finding naming the languages", async () => {
    const language = (entries: string) => `<language><page id="1001">${entries}</page></language>`;
    await using install = await modInstall(
      {
        "md/mod.xml": '<mdscript name="Mod"><cues><cue name="C"><actions><show_help text="{1001,1}"/><show_help text="{1001,2}"/><show_help text="{1001,9}"/></actions></cue></cues></mdscript>',
        "t/0001-l049.xml": diff({ op: "add", sel: "/language", content: '<page id="1001"><t id="3">Siehe {1001,8}</t></page>' }),
      },
      {
        "t/0001-l044.xml": language('<t id="1">One</t><t id="2">Two</t>'),
        "t/0001-l049.xml": language('<t id="1">Eins</t>'),
      },
    );
    const options = { cwd: install.path, env: { X4_PATH: install.path }, stack: { top: "mod" } };

    const english = await checkReferences(options);
    const both = await checkReferences({ ...options, languages: ["44", "049"] });

    expect(dangling(english)).toEqual([["text", "{1001,9}", "mod", "md/mod.xml", "unallowed", undefined]]);
    expect(english.findings[0]!.subject).toMatchObject({ languages: ["044"] });
    expect(
      both.findings.map((f) => (f.subject.kind === "reference" ? [f.subject.reference.id, f.subject.reference.language, f.subject.languages] : [])),
    ).toEqual([
      ["{1001,2}", undefined, ["049"]],
      ["{1001,9}", undefined, ["044", "049"]],
      ["{1001,8}", "049", ["049"]],
    ]);
    expect(formatReport(both)).toContain("dangling text {1001,9} in 044, 049: mod md/mod.xml");
  });

  test("no reference in a judged layer is nothing-to-check; a missing config key is not-checked", async () => {
    await using install = await modInstall({}, { "md/base.xml": script("Base", "ware.gone") });
    await using empty = await mkdtempDisposable(join(tmpdir(), "x4-refs-"));

    const nothing = await checkReferences({ cwd: install.path, env: { X4_PATH: install.path }, stack: { top: "mod" } });
    const missing = await checkReferences({ cwd: empty.path, env: {} });

    expect(nothing).toMatchObject({ status: "not-checked", reason: { code: "nothing-to-check", details: { judge: ["mod"] } }, stack: { top: "mod" } });
    expect(missing).toMatchObject({ status: "not-checked", reason: { code: "config-missing-key" } });
  });
});
