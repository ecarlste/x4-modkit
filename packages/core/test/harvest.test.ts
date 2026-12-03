/**
 * The regression harvest (#58): real bugs from the four mod repos' patch,
 * check and log tools and from their diff patches, each a minimal fixture
 * case named after its source (`// from <repo>#<n>`, an issue or PR there).
 * The cases assert the game's behaviour, which is where each repo went wrong.
 * Content is hand-written and minimal, shaped after the bug, not copied.
 */
import { mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  allowedOrders,
  buildIdIndex,
  judgeLog,
  listFiles,
  logStack,
  mergedFile,
  mergedText,
  mergedXml,
  readLog,
  resolveStack,
  type Allowlist,
} from "x4-modkit";
import { contentXml, diff, fakeInstall, layer, type DiffOp } from "x4-modkit/testing";

const PATH = "md/x4mk.xml";

/** Vanilla ships `base` at `path`; extension `patch` ships `ops` as a loose diff there. Merges the path. */
async function patchAt(path: string, base: string | undefined, ...ops: DiffOp[]) {
  await using install = await fakeInstall({
    vanilla: layer({ catalogs: [base === undefined ? { "md/other.xml": "<x/>" } : { [path]: base }] }),
    extensions: { patch: layer({ content: contentXml({ id: "patch" }), loose: { [path]: diff(...ops) } }) },
  });
  return await mergedFile(await resolveStack(install.path, "patch"), path);
}

const patch = (base: string | undefined, ...ops: DiffOp[]) => patchAt(PATH, base, ...ops);

const kinds = (file: { outcomes: { kind: string }[] }) => file.outcomes.map((o) => o.kind);

async function logFile(lines: string[]) {
  const dir = await mkdtempDisposable(join(tmpdir(), "x4-harvest-log-"));
  const path = join(dir.path, "debuglog.txt");
  await writeFile(path, ["Logfile started, time Wed Dec 02 22:18:32 2026", ...lines].map((l) => `${l}\r\n`).join(""));
  return Object.assign(dir, { file: path });
}

describe("x4-swi-ship-builder", () => {
  // from x4-swi-ship-builder#29 (extract/patch.ts selector subset: each form it rejected is valid in game)
  test.each([
    ["a double-quoted literal", '//a[@id="x"]'],
    ["contains()", "//a[contains(@v,'2')]"],
    ["and", "//a[@id='x' and @v='1']"],
    ["comment()", "//comment()[. = ' note ']"],
    ["(…)[n]", "(//c/d)[3]"],
    ["last()", "/r/a[last()]"],
    ["*", "/r/*[@n]"],
    ["text()", "/r/t/text()"],
    ["a union", "/r/b | /r/nothing"],
    ["!=", "//a[@v!='1']"],
    ["an unquoted number", "//a[@v=2]"],
    ["an axis", "//b/preceding-sibling::a[1]"],
    ["@*", "/r/b/@*"],
  ])("x4-swi-ship-builder#29: a sel using %s is full XPath and applies", async (_, sel) => {
    const file = await patch(
      `<r><!-- note --><a id="x" v="1"/><a id="y" v="2"/><b n="it's"/><c><d/><d/></c><c><d/></c><t>old</t></r>`,
      { op: "remove", sel },
    );

    expect(file.outcomes).toMatchObject([{ kind: "applied", matched: 1 }]);
  });

  test("x4-swi-ship-builder#29: an if using a function is full XPath", async () => {
    // from x4-swi-ship-builder#29 (if accepted only path and not(path))
    const file = await patch("<r><a/><a/><b/></r>", { op: "remove", sel: "/r/b", if: "count(/r/a) = 2" });

    expect(kinds(file)).toEqual(["applied"]);
  });

  test("x4-swi-ship-builder#29: ops apply in order, each seeing the file as the earlier ones left it", async () => {
    // from x4-swi-ship-builder#29
    const file = await patchAt(
      "libraries/wares.xml",
      '<wares><ware id="a"/></wares>',
      { op: "replace", sel: "/wares/ware[@id='a']/@id", content: "b" },
      { op: "add", sel: "/wares", content: '<ware id="a" new="1"/>' },
      { op: "add", sel: "/wares/ware[@id='b']", type: "@seen", content: "2" },
      { op: "add", sel: "/wares/ware[@id='a']", type: "@seen", content: "1" },
    );

    expect(mergedXml(file)).toBe('<wares><ware id="b" seen="2"/><ware id="a" new="1" seen="1"/></wares>');
  });

  test("x4-swi-ship-builder#29: [n] counts per parent, and chained predicates filter in turn", async () => {
    // from x4-swi-ship-builder#29
    const file = await patch(
      '<r><dock tags="s"><offset n="1"/><offset n="2"/></dock><dock tags="m"><offset/><offset/></dock>' +
        '<sound id="a" n="1"/><sound id="b"/><sound id="a" n="2"/></r>',
      { op: "remove", sel: "//dock[@tags='s']/offset[2]" },
      { op: "remove", sel: "/r/sound[@id='a'][2]" },
    );

    expect(file.outcomes).toMatchObject([
      { kind: "applied", matched: 1 },
      { kind: "applied", matched: 1 },
    ]);
    expect(mergedXml(file)).toBe(
      '<r><dock tags="s"><offset n="1"/></dock><dock tags="m"><offset/><offset/></dock><sound id="a" n="1"/><sound id="b"/></r>',
    );
  });

  test("x4-swi-ship-builder#29: an attribute replace with empty content sets it empty; one the element lacks matches nothing", async () => {
    // from x4-swi-ship-builder#29
    const file = await patch(
      '<r><a tags="x"/></r>',
      { op: "replace", sel: "/r/a/@tags", content: "" },
      { op: "remove", sel: "/r/a/@missing" },
    );

    expect(kinds(file)).toEqual(["applied", "no-match"]);
    expect(mergedXml(file)).toBe('<r><a tags=""/></r>');
  });

  test("x4-swi-ship-builder#29: a root replace wipes every entry merged below it, DLC appends included", async () => {
    // from x4-swi-ship-builder#29 (SWI's <replace sel="//ships"> in libraries/ships.xml)
    const PATH = "libraries/ships.xml";
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: '<ships><ship id="base"/></ships>' }] }),
      extensions: {
        ego_dlc_split: layer({ content: contentXml({ id: "ego_dlc_split" }), catalogs: [{ [PATH]: '<ships><ship id="dlc"/></ships>' }] }),
        swi: layer({
          content: contentXml({ id: "swi", dependencies: ["ego_dlc_split"] }),
          catalogs: [{ [PATH]: diff({ op: "replace", sel: "//ships", content: '<ships><ship id="swi"/></ships>' }) }],
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "swi"), PATH);

    expect(kinds(file)).toEqual(["applied"]);
    expect(mergedXml(file)).toBe('<ships><ship id="swi"/></ships>');
  });

  test("x4-swi-ship-builder#28: a non-diff library copy appends, and a duplicate id keeps the first definition, not the later", async () => {
    // from x4-swi-ship-builder#28 (merge.ts put the later definition in the earlier one's place)
    const PATH = "libraries/wares.xml";
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: '<wares><ware id="s1" v="base"/><ware id="s2"/></wares>' }] }),
      extensions: {
        ext: layer({ content: contentXml({ id: "ext" }), catalogs: [{ [PATH]: '<wares><ware id="s1" v="ext"/><ware id="s3"/></wares>' }] }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "ext"), PATH);

    expect(mergedXml(file)).toBe('<wares><ware id="s1" v="base"/><ware id="s2"/><ware id="s1" v="ext"/><ware id="s3"/></wares>');
    expect(file.outcomes).toMatchObject([{ kind: "shadowed", definition: { id: "s1", winner: { layer: "vanilla" } } }]);
  });

  test("x4-swi-ship-builder#27: peers with no dependency between them load by folder name, not by content id", async () => {
    // from x4-swi-ship-builder#27 (loadOrder.ts broke ties by id)
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/a.xml": "<a/>" }] }),
      extensions: {
        ego_dlc_boron: layer({ content: contentXml({ id: "zz_boron" }) }),
        ego_dlc_split: layer({ content: contentXml({ id: "aa_split" }) }),
        top: layer({ content: contentXml({ id: "top", dependencies: ["zz_boron", "aa_split"] }) }),
      },
    });

    const stack = await resolveStack(install.path, "top");

    expect(stack.layers.map((l) => l.id)).toEqual(["vanilla", "zz_boron", "aa_split", "top"]);
  });

  test("x4-swi-ship-builder#48: an unmatched remove that isn't silent, and a diff over a path no layer has, are skipped", async () => {
    // from x4-swi-ship-builder#48 (commit 90a11aaa: SWI removes wares 8.00 lacks; ea28be60: a diff for a file 8.00 deleted)
    // from x4-pirates-life-mod#134 (no file to patch)
    const removed = await patchAt("libraries/wares.xml", '<wares><ware id="a"/></wares>', {
      op: "remove",
      sel: "/wares/ware[@id='weapon_gen_m_disabler_01_mk1']",
    });
    const orphan = await patchAt("assets/structures/dock/macros/gone_macro.xml", undefined, { op: "remove", sel: "/macros/macro" });

    expect(removed.outcomes).toMatchObject([{ kind: "no-match", silent: false }]);
    expect(mergedXml(removed)).toBe('<wares><ware id="a"/></wares>');
    expect(kinds(orphan)).toEqual(["orphan"]);
  });

  test("x4-swi-ship-builder#48: an extension's neutral t/0001.xml diff applies to a language it has no file for", async () => {
    // from x4-swi-ship-builder#48 (commit 3858a384: SWI's t/0001.xml diff failed as an orphan; base has no t/0001.xml)
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "t/0001-l044.xml": '<language id="44"><page id="1"><t id="1">base</t></page></language>' }] }),
      extensions: {
        swi: layer({
          content: contentXml({ id: "swi" }),
          catalogs: [{ "t/0001.xml": diff({ op: "add", sel: "/language", content: '<page id="101475"><t id="100">swi</t></page>' }) }],
        }),
      },
    });

    const text = await mergedText(await resolveStack(install.path, "swi"), "044");

    expect(text.entries.map((e) => [e.page, e.t, e.text])).toEqual([
      [1, 1, "base"],
      [101475, 100, "swi"],
    ]);
    expect(kinds(text)).toEqual(["applied"]);
  });
});

describe("x4-headhunter-swi-patch", () => {
  test("x4-headhunter-swi-patch#3: a sel matching two nodes is multi-match and changes neither; one op per parent applies", async () => {
    // from x4-headhunter-swi-patch#3
    const base = '<a><p1><x v="t"/></p1><p2><x v="t"/></p2></a>';
    const bare = await patch(base, { op: "replace", sel: "//x[@v='t']/@v", content: "u" });
    const fixed = await patch(base, { op: "replace", sel: "/a/p1/x/@v", content: "u" }, { op: "replace", sel: "/a/p2/x/@v", content: "u" });

    expect(bare.outcomes).toMatchObject([{ kind: "multi-match", matched: 2 }]);
    expect(mergedXml(bare)).toBe(base);
    expect(kinds(fixed)).toEqual(["applied", "applied"]);
  });

  test("x4-headhunter-swi-patch#21: a sel that matches nothing is skipped and the file is unchanged", async () => {
    // from x4-headhunter-swi-patch#21
    // from x4-pirates-life-mod#7 (//god/bail/@value: no <bail> on 9.00)
    // from x4-pirates-life-mod#121 (a sel written for 9.00 matches nothing on 8.00)
    const base = '<mdscript name="M"><cues><cue name="Here"/></cues></mdscript>';
    const file = await patch(
      base,
      { op: "add", sel: "//cue[@name='Gone']", content: "<cue/>" },
      { op: "replace", sel: "//god/bail/@value", content: "2" },
      { op: "add", sel: "//do_if[@value='not ship_xs and $firestorpedo?']", type: "@value", content: "x" },
    );

    expect(file.outcomes).toMatchObject([
      { kind: "no-match", matched: 0 },
      { kind: "no-match", matched: 0 },
      { kind: "no-match", matched: 0 },
    ]);
    expect(mergedXml(file)).toBe(base);
  });

  test("x4-headhunter-swi-patch#21: a diff at extensions/<folder>/ patches another extension's loose file, keyed by folder, not content id", async () => {
    // from x4-headhunter-swi-patch#21 (canary C1)
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/other.xml": "<x/>" }] }),
      extensions: {
        chillheadhunter: layer({
          content: contentXml({ id: "HeadHunter" }),
          loose: { "md/headhunter.xml": '<mdscript name="HeadHunterMD"><cues><cue name="A"/></cues></mdscript>' },
        }),
        hh_swi_patch: layer({
          content: contentXml({ id: "hh_swi_patch", dependencies: ["HeadHunter"] }),
          loose: { "extensions/chillheadhunter/md/headhunter.xml": diff({ op: "add", sel: "//cue[@name='A']", content: "<x/>" }) },
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "hh_swi_patch"), "extensions/chillheadhunter/md/headhunter.xml");

    expect(kinds(file)).toEqual(["applied"]);
    expect(mergedXml(file)).toContain('<cue name="A"><x/></cue>');
  });

  test("x4-headhunter-swi-patch#14: a dependency names a content id; one naming a folder orders nothing", async () => {
    // from x4-headhunter-swi-patch#14
    // from x4-pirates-life-mod#116 (an optional dependency on "SW Interworlds" makes SWI load first)
    const setup = (dependency: string) =>
      fakeInstall({
        vanilla: layer({ catalogs: [{ "md/a.xml": "<a/>" }] }),
        extensions: {
          aa_patch: layer({ content: contentXml({ id: "aa_patch", dependencies: [{ id: dependency, optional: true }] }) }),
          starwarsmod_m1: layer({ content: contentXml({ id: "SW Interworlds" }) }),
        },
      });
    await using byFolder = await setup("starwarsmod_m1");
    await using byId = await setup("SW Interworlds");

    const order = async (path: string) =>
      (await resolveStack(path, "vanilla", { extraLayers: ["aa_patch", "SW Interworlds"] })).layers.map((l) => l.id);

    expect(await order(byFolder.path)).toEqual(["vanilla", "aa_patch", "SW Interworlds"]);
    expect(await order(byId.path)).toEqual(["vanilla", "SW Interworlds", "aa_patch"]);
  });

  test("x4-headhunter-swi-patch#5: a guarded add leaves exactly one entry in every load order of two unrelated peers", async () => {
    // from x4-headhunter-swi-patch#5 (Head Hunter adds an entry, SWI replaces the root: order decides)
    // from x4-headhunter-swi-patch#25 (the guard: add only if the entry is missing)
    const PATH = "libraries/equipmentmods.xml";
    const entry = { op: "add", sel: "/equipmentmods/ship", content: '<radarrange ware="hh"/>' } as const;
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: "<equipmentmods><ship/></equipmentmods>" }] }),
      extensions: {
        hh: layer({ content: contentXml({ id: "hh" }), loose: { [PATH]: diff(entry) } }),
        swi: layer({
          content: contentXml({ id: "swi" }),
          loose: { [PATH]: diff({ op: "replace", sel: "/equipmentmods", content: "<equipmentmods><ship/></equipmentmods>" }) },
        }),
        guard: layer({
          content: contentXml({ id: "guard", dependencies: ["hh", "swi"] }),
          loose: { [PATH]: diff({ ...entry, if: "not(//radarrange[@ware='hh'])" }) },
        }),
      },
    });
    const { orders } = await allowedOrders(await resolveStack(install.path, "guard"));

    expect(orders).toHaveLength(2);
    for (const order of orders) {
      const file = await mergedFile(await resolveStack(install.path, "guard", { order }), PATH);
      expect(mergedXml(file).match(/radarrange/g), order.join(" ")).toHaveLength(1);
    }
  });

  test("x4-headhunter-swi-patch#32: a later layer's sel sees what an earlier layer's diff removed or added", async () => {
    // from x4-headhunter-swi-patch#32
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: "<mdscript><cues><cue name='Other'><actions><do_if/></actions></cue></cues></mdscript>" }] }),
      extensions: {
        patch: layer({
          content: contentXml({ id: "patch" }),
          loose: {
            [PATH]: diff(
              { op: "remove", sel: "//cue[@name='Other']/actions/do_if" },
              { op: "add", sel: "//cue[@name='Other']/actions", content: '<do_if comment="patch"/>' },
            ),
          },
        }),
        helper: layer({
          content: contentXml({ id: "helper", dependencies: ["patch"] }),
          loose: {
            [PATH]: diff(
              { op: "add", sel: "//cue[@name='Other']/actions/do_if[not(@comment)]", pos: "before", content: "<a/>" },
              { op: "add", sel: "//cue[@name='Other']/actions/do_if[@comment='patch']", pos: "before", content: "<b/>" },
            ),
          },
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "helper"), PATH);

    expect(file.outcomes.map((o) => [o.at.layer, o.kind])).toEqual([
      ["patch", "applied"],
      ["patch", "applied"],
      ["helper", "no-match"],
      ["helper", "applied"],
    ]);
  });

  test("x4-headhunter-swi-patch#25: every op kind and pos in one diff", async () => {
    // from x4-headhunter-swi-patch#25 (tools/offline-check check.test.mjs applyDiff)
    const file = await patch(
      '<a><b x="1"/><c/></a>',
      { op: "add", sel: "/a", content: "<d/>" },
      { op: "add", sel: "/a/c", pos: "before", content: "<e/>" },
      { op: "add", sel: "/a/c", pos: "after", content: "<f/>" },
      { op: "add", sel: "/a", pos: "prepend", content: "<g/>" },
      { op: "replace", sel: "/a/b/@x", content: "2" },
      { op: "replace", sel: "/a/d", content: "<h/>" },
      { op: "remove", sel: "/a/e" },
      { op: "add", sel: "/a", if: "not(/a/h)", content: "<i/>" },
    );

    expect(kinds(file)).toEqual(["applied", "applied", "applied", "applied", "applied", "applied", "applied", "if-false"]);
    expect(mergedXml(file)).toBe('<a><g/><b x="2"/><c/><f/><h/></a>');
  });

  test("x4-headhunter-swi-patch#42: text for another extension at extensions/<folder>/t/ is never read", async () => {
    // from x4-headhunter-swi-patch#42 (commit f7b2350, showcase run 10: the read trace has nothing under extensions/chillheadhunter/t/)
    const page = '<language id="44"><page id="8008574"><t id="112">hh</t></page></language>';
    const replace = diff({ op: "replace", sel: "//page[@id='8008574']/t[@id='112']/text()", content: "patched" });
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "t/0001-l044.xml": '<language id="44"/>' }] }),
      extensions: {
        chillheadhunter: layer({ content: contentXml({ id: "HeadHunter" }), loose: { "t/0001-l044.xml": page } }),
        hh_swi_patch: layer({
          content: contentXml({ id: "hh_swi_patch", dependencies: ["HeadHunter"] }),
          loose: { "extensions/chillheadhunter/t/0001-l044.xml": replace, "extensions/chillheadhunter/t/0001.xml": replace },
        }),
      },
    });
    const stack = await resolveStack(install.path, "hh_swi_patch");

    const text = await mergedText(stack, "044");
    const file = await mergedFile(stack, "extensions/chillheadhunter/t/0001-l044.xml");

    expect(text.entries.map((e) => e.text)).toEqual(["hh"]);
    expect(kinds(file)).toEqual(["unread"]);
    expect(mergedXml(file)).toBe(page);
  });

  test("x4-headhunter-swi-patch#42: a lower file starting with a BOM parses, and a later diff matches in it", async () => {
    // from x4-headhunter-swi-patch#42 (commit a13af15: SWI's gamestarts.xml starts with a BOM)
    const PATH = "libraries/gamestarts.xml";
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: '<gamestarts><gamestart id="a"/></gamestarts>' }] }),
      extensions: {
        swi: layer({
          content: contentXml({ id: "swi" }),
          catalogs: [{ [PATH]: `﻿${diff({ op: "add", sel: "/gamestarts", content: '<gamestart id="b"/>' })}` }],
        }),
        hh: layer({
          content: contentXml({ id: "hh", dependencies: ["swi"] }),
          loose: { [PATH]: diff({ op: "add", sel: "/gamestarts/gamestart[@id='b']", pos: "after", content: '<gamestart id="c"/>' }) },
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "hh"), PATH);

    expect(kinds(file)).toEqual(["applied", "applied"]);
    expect(mergedXml(file)).toBe('<gamestarts><gamestart id="a"/><gamestart id="b"/><gamestart id="c"/></gamestarts>');
  });

  test("x4-headhunter-swi-patch#34: signature lines are not errors, and an MD cue error with an instance suffix is the script's layer's", async () => {
    // from x4-headhunter-swi-patch#34 (File I/O signature lines on loose extensions are not failures)
    // from x4-headhunter-swi-patch#24 (patterns must allow <inst:hex> after the cue name)
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/a.xml": '<mdscript name="A"/>' }] }),
      extensions: {
        chillheadhunter: layer({
          content: contentXml({ id: "HeadHunter" }),
          loose: { "md/headhunter.xml": '<mdscript name="HeadHunterMD"><cues/></mdscript>' },
        }),
      },
    });
    const stack = await logStack(await resolveStack(install.path, "HeadHunter"));
    await using log = await logFile([
      "[FileIO ] 0.00 File I/O: Failed to verify the file signature for file '.\\extensions\\chillheadhunter\\md\\headhunter.xml' (error: 14)",
      "[=ERROR=] 12.00 Error in MD cue md.HeadHunterMD.SCapturedHandler<inst:61a6432>: Can not use add_holomap_text while the map is not open.",
    ]);
    const allowlist: Allowlist = {
      entries: [
        {
          log: { match: "^Error in MD cue md\\.HeadHunterMD\\.SCapturedHandler(<inst:[0-9a-f]+>)?: Can not use add_holomap_text", example: "x" },
          reason: "the map is closed",
        },
      ],
    };

    const report = judgeLog((await readLog(log.file)).lines, allowlist, { stack });

    expect(report.findings.map((f) => [f.verdict, f.subject.kind === "log" && f.subject.line.layer])).toEqual([["allowed", "HeadHunter"]]);
  });
});

describe("x4-swi-bounty-hunter", () => {
  test("x4-swi-bounty-hunter#26: a diff in an extension's own md/ over a file only another extension ships patches nothing", async () => {
    // from x4-swi-bounty-hunter#26 (issue #17). In game: `Error loading MD file extensions\swibh_tests\md\kuertee_emergent_missions.xml:
    // Ignoring root node 'diff'`; SWI's own script is left as is. Patching it takes extensions/starwarsmod_m1/md/….
    const PATH = "md/kuertee_emergent_missions.xml";
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/other.xml": "<x/>" }] }),
      extensions: {
        starwarsmod_m1: layer({
          content: contentXml({ id: "SW Interworlds" }),
          catalogs: [{ [PATH]: '<mdscript name="KEM"><cues><cue name="A"/></cues></mdscript>' }],
        }),
        swibh_tests: layer({
          content: contentXml({ id: "swibh_tests", dependencies: ["SW Interworlds"] }),
          loose: { [PATH]: diff({ op: "add", sel: "//cue[@name='A']", content: "<x/>" }) },
        }),
      },
    });

    const stack = await resolveStack(install.path, "swibh_tests");
    const file = await mergedFile(stack, PATH);

    expect(kinds(file)).toEqual(["orphan"]);
    expect(mergedXml(file)).toBe('<mdscript name="KEM"><cues><cue name="A"/></cues></mdscript>');
    const [listed] = (await listFiles(stack, PATH)).files;
    expect(listed?.contributions.map((c) => [c.at.layer, c.rule])).toEqual([
      ["SW Interworlds", "2"],
      ["swibh_tests", "md-own-diff"],
    ]);
  });

  test("x4-swi-bounty-hunter#46: a diff for another extension patches its file wherever it is packed, ext_02.cat included", async () => {
    // from x4-swi-bounty-hunter#46 (issue #42: SWI 0.91 moved its scripts from ext_01.cat to ext_02.cat)
    const PATH = "md/kuertee_emergent_missions.xml";
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/other.xml": "<x/>" }] }),
      extensions: {
        starwarsmod_m1: layer({
          content: contentXml({ id: "SW Interworlds" }),
          catalogs: [{ "libraries/x.xml": "<x/>" }, { [PATH]: '<mdscript name="KEM"><cues><cue name="A"/></cues></mdscript>' }],
        }),
        swibh: layer({
          content: contentXml({ id: "swibh", dependencies: ["SW Interworlds"] }),
          loose: { [`extensions/starwarsmod_m1/${PATH}`]: diff({ op: "add", sel: "//cue[@name='A']", content: "<x/>" }) },
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "swibh"), `extensions/starwarsmod_m1/${PATH}`);

    expect(kinds(file)).toEqual(["applied"]);
    expect(file.nodes[0]).toMatchObject({ at: { layer: "SW Interworlds", source: "ext_02.cat" } });
  });

  test("x4-swi-bounty-hunter#97: x[@v='a'][2] is the second match under each parent, so two parents make it multi-match", async () => {
    // from x4-swi-bounty-hunter#97 (issue #92: ElementTree read it as one node)
    const file = await patch(
      "<mdscript><cues><cue name='Ext02Only'><actions><x v='b'/><x v='a'/><x v='a'/></actions></cue>" +
        "<cue name='Second'><actions><x v='a'/><x v='b'/><x v='a'/></actions></cue></cues></mdscript>",
      { op: "remove", sel: "/mdscript/cues/cue/actions/x[@v='a'][2]" },
      { op: "remove", sel: "//cue[@name='Second']/@name" },
      { op: "add", sel: "/mdscript/cues/cue[@name='Second'", content: "<y/>" },
      { op: "add", sel: "count(//x)", content: "<y/>" },
    );

    expect(file.outcomes).toMatchObject([
      { kind: "multi-match", matched: 2 },
      { kind: "applied", matched: 1 },
      { kind: "bad-sel" },
      { kind: "bad-sel" },
    ]);
  });

  test("x4-swi-bounty-hunter#97: md expression references count; comments, keywords and properties don't", async () => {
    // from x4-swi-bounty-hunter#97 (offline-check references.ts)
    await using install = await fakeInstall({
      vanilla: layer({
        catalogs: [
          {
            "libraries/factions.xml": '<factions><faction id="a"/><faction id="b"/></factions>',
            "libraries/wares.xml": '<wares><ware id="energycells"/></wares>',
            "libraries/loadouts.xml": '<loadouts><loadout id="own_loadout"/></loadouts>',
            "libraries/jobs.xml": '<jobs><job id="j"><loadout ref="own_loadout"/></job></jobs>',
          },
        ],
      }),
      extensions: {
        swibh: layer({
          content: contentXml({ id: "swibh" }),
          loose: {
            "md/refs.xml":
              '<mdscript name="Refs"><cues><cue name="C"><actions>' +
              '<set_value name="$f" exact="[faction.a, faction.b]"/>' +
              '<!-- <set_value name="$c" exact="ware.commented"/> -->' +
              '<set_value name="$w" exact="ware.energycells"/>' +
              '<set_value name="$p" exact="faction.player"/>' +
              '<set_value name="$i" exact="$faction.id"/><set_value name="$j" exact="$x.ware.id"/>' +
              "</actions></cue></cues></mdscript>",
          },
        }),
      },
    });

    const index = await buildIdIndex(await resolveStack(install.path, "swibh"));

    expect(index.references.map((r) => `${r.kind}:${r.id}`).sort()).toEqual([
      "faction:a",
      "faction:b",
      "loadout:own_loadout",
      "ware:energycells",
    ]);
  });
});

describe("x4-pirates-life-mod", () => {
  test("x4-pirates-life-mod#12: a non-diff root holding diff ops appends them as data and runs none", async () => {
    // from x4-pirates-life-mod#12 (libraries/god.xml rooted <god>: the game logs `The key name "replace" is not recognized`)
    const PATH = "libraries/god.xml";
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: '<god><bail value="1"/></god>' }] }),
      extensions: {
        apirateslife: layer({
          content: contentXml({ id: "apirateslife" }),
          loose: { [PATH]: '<god><replace sel="//god/bail/@value">2</replace></god>' },
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "apirateslife"), PATH);

    expect(file.outcomes).toEqual([]);
    expect(mergedXml(file)).toBe('<god><bail value="1"/><replace sel="//god/bail/@value">2</replace></god>');
  });

  test("x4-pirates-life-mod#23: a double hyphen inside a comment makes the file not well-formed", async () => {
    // from x4-pirates-life-mod#23 (libxml2: `Double hyphen within comment`; the whole MD file is not loaded)
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/other.xml": "<x/>" }] }),
      extensions: {
        apirateslife: layer({
          content: contentXml({ id: "apirateslife" }),
          loose: { "md/apirateslife_config.xml": "<mdscript name='C'>\n<!-- use --set -->\n</mdscript>" },
        }),
      },
    });

    const error = await mergedFile(await resolveStack(install.path, "apirateslife"), "md/apirateslife_config.xml").catch((e: unknown) => e);

    expect(error).toMatchObject({ code: "install-xml-parse", details: { gamePath: "md/apirateslife_config.xml", line: 2 } });
  });

  test("x4-pirates-life-mod#157: a sel that matches on vanilla matches nothing once SWI's diff replaces the block", async () => {
    // from x4-pirates-life-mod#157 (issue #117: md/notifications.xml with and without SWI)
    const PATH = "md/notifications.xml";
    const op = { op: "add", sel: "//set_value[@name='$damageminpercent']", pos: "after", content: "<x/>" } as const;
    await using install = await fakeInstall({
      vanilla: layer({
        catalogs: [{ [PATH]: "<mdscript><cues><cue name='PlayerOwnedShipAttacks'><do_if value='1'><set_value name='$damageminpercent'/></do_if></cue></cues></mdscript>" }],
      }),
      extensions: {
        starwarsmod_m1: layer({
          content: contentXml({ id: "SW Interworlds" }),
          catalogs: [{ [PATH]: diff({ op: "replace", sel: "//cue[@name='PlayerOwnedShipAttacks']//do_if[@value='1']", content: "<do_if value='2'/>" }) }],
        }),
        apirateslife: layer({
          content: contentXml({ id: "apirateslife", dependencies: [{ id: "SW Interworlds", optional: true }] }),
          loose: { [PATH]: diff(op) },
        }),
      },
    });

    const full = await mergedFile(await resolveStack(install.path, "apirateslife"), PATH);
    const vanilla = await mergedFile(await resolveStack(install.path, "apirateslife", { disabled: ["SW Interworlds"] }), PATH);

    expect(full.outcomes.map((o) => [o.at.layer, o.kind])).toEqual([
      ["SW Interworlds", "applied"],
      ["apirateslife", "no-match"],
    ]);
    expect(vanilla.outcomes.map((o) => [o.at.layer, o.kind])).toEqual([["apirateslife", "applied"]]);
  });

  test("x4-pirates-life-mod#157: two pos=before inserts land in load order, the later one next to the target", async () => {
    // from x4-pirates-life-mod#157
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: "<mdscript><actions><roll/></actions></mdscript>" }] }),
      extensions: {
        apirateslife: layer({
          content: contentXml({ id: "apirateslife" }),
          loose: { [PATH]: diff({ op: "add", sel: "//roll", pos: "before", content: "<hook/>" }) },
        }),
        tests: layer({
          content: contentXml({ id: "tests", dependencies: ["apirateslife"] }),
          loose: { [PATH]: diff({ op: "add", sel: "//roll", pos: "before", content: "<insert/>" }) },
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "tests"), PATH);

    expect(mergedXml(file)).toBe("<mdscript><actions><hook/><insert/><roll/></actions></mdscript>");
  });

  test("x4-pirates-life-mod#34: a sel delimited with &quot; can hold single quotes", async () => {
    // from x4-pirates-life-mod#34
    const file = await patch(
      "<mdscript><do_elseif value=\"$section == 'x'\"/><do_elseif value=\"$section == 'y'\"/></mdscript>",
      { op: "add", sel: "//do_elseif[@value=\"$section == 'x'\"]", content: "<a/>" },
    );

    expect(file.outcomes).toMatchObject([{ kind: "applied", matched: 1 }]);
  });

  test("x4-pirates-life-mod#134: a sel joining two names with or matches both, so it is multi-match", async () => {
    // from x4-pirates-life-mod#134
    const file = await patch("<cues><cue name='Start'/><cue name='Second'/></cues>", {
      op: "remove",
      sel: "//cue[@name='Start' or @name='Second']",
    });

    expect(file.outcomes).toMatchObject([{ kind: "multi-match", matched: 2 }]);
  });

  test("x4-pirates-life-mod#134: a DLC's full copy of a base file appends instead of replacing, so a mod's sel on a base entry still matches", async () => {
    // from x4-pirates-life-mod#134 (DLCs were applied as replacements, in folder order)
    const PATH = "libraries/wares.xml";
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: '<wares><ware id="base"/></wares>' }] }),
      extensions: {
        ego_dlc_pirate: layer({ content: contentXml({ id: "ego_dlc_pirate" }), catalogs: [{ [PATH]: '<wares><ware id="dlc"/></wares>' }] }),
        apirateslife: layer({
          content: contentXml({ id: "apirateslife", dependencies: ["ego_dlc_pirate"] }),
          loose: {
            [PATH]: diff(
              { op: "add", sel: "/wares/ware[@id='base']", type: "@m", content: "1" },
              { op: "add", sel: "/wares/ware[@id='dlc']", type: "@m", content: "1" },
            ),
          },
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "apirateslife"), PATH);

    expect(kinds(file)).toEqual(["applied", "applied"]);
    expect(mergedXml(file)).toBe('<wares><ware id="base" m="1"/><ware id="dlc" m="1"/></wares>');
  });

  test("x4-pirates-life-mod#187: a log entry matches the text after the channel and time, exactly as written", async () => {
    // from x4-pirates-life-mod#187 (AllowedErrors: exact, case-sensitive; near misses stay errors)
    await using log = await logFile([
      "[=ERROR=] 14.06 Error importing AI order [0xc]: Order definition 'APiratesLife_Capture' not found",
      "[=ERROR=] 14.06 Error importing AI order [0xc]: Order definition 'APiratesLife_CaptureEscort' not found",
      "[=ERROR=] 14.07 Error in AI script order.apirateslife.capture: script not found",
    ]);
    const allowlist: Allowlist = {
      entries: [
        {
          log: {
            match: "^Error importing AI order \\[0x[0-9a-f]+\\]: Order definition 'APiratesLife_Capture' not found$",
            example: "Error importing AI order [0xc]: Order definition 'APiratesLife_Capture' not found",
          },
          reason: "the order loads after its first use",
        },
      ],
    };

    const report = judgeLog((await readLog(log.file)).lines, allowlist);

    expect(report.findings.map((f) => f.verdict)).toEqual(["allowed", "unallowed", "unallowed"]);
  });
});
