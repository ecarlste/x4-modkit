import { mkdir, mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { ALLOWLIST_FILE, CHECK_REPORT_SCHEMA, checkLayerFiles, formatReport, isModkitError, loadAllowlist, parseContentXml, type CheckReport } from "x4-modkit";
import { contentXml, fakeInstall, layer, writeLayer, type Files } from "x4-modkit/testing";
import { fromJSONSchema } from "zod";

const validate = (report: CheckReport) => fromJSONSchema(CHECK_REPORT_SCHEMA as Parameters<typeof fromJSONSchema>[0]).parse(report);

/** Miniatures of the base install's script schemas: element names declared globally, locally and in a group. */
const COMMON_XSD = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:group name="commonactions"><xs:choice><xs:element name="set_value"/><xs:element name="debug_text"/></xs:choice></xs:group>
</xs:schema>`;
const MD_XSD = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:include schemaLocation="common.xsd"/>
  <xs:element name="mdscript"><xs:complexType><xs:sequence><xs:element name="cues"><xs:complexType><xs:sequence>
    <xs:element ref="cue" maxOccurs="unbounded"/>
  </xs:sequence></xs:complexType></xs:element></xs:sequence></xs:complexType></xs:element>
  <xs:element name="cue"><xs:complexType><xs:sequence>
    <xs:element name="conditions"><xs:complexType><xs:choice><xs:element name="event_cue_signalled"/></xs:choice></xs:complexType></xs:element>
    <xs:element name="actions"><xs:complexType><xs:group ref="commonactions"/></xs:complexType></xs:element>
    <xs:element name="cues"/>
  </xs:sequence></xs:complexType></xs:element>
</xs:schema>`;
const AISCRIPTS_XSD = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:include schemaLocation="common.xsd"/>
  <xs:element name="aiscript"><xs:complexType><xs:sequence>
    <xs:element name="attention"><xs:complexType><xs:sequence><xs:element name="actions"><xs:complexType><xs:sequence>
      <xs:group ref="commonactions"/><xs:element name="wait"/>
    </xs:sequence></xs:complexType></xs:element></xs:sequence></xs:complexType></xs:element>
  </xs:sequence></xs:complexType></xs:element>
</xs:schema>`;
const SCHEMAS: Files = { "libraries/common.xsd": COMMON_XSD, "libraries/md.xsd": MD_XSD, "libraries/aiscripts.xsd": AISCRIPTS_XSD };

/** The judged `mod` (in folder `mod`) on the peer `swi`; `vanilla` ships one library and, unless given others, the script schemas. */
async function install(modFiles: Files, options: { modFolder?: string; swiFiles?: Files; modCatalogs?: Files[]; schemas?: Files } = {}) {
  return await fakeInstall({
    vanilla: layer({ catalogs: [{ "libraries/wares.xml": "<wares/>", "md/broken.xml": "<mdscript>", ...(options.schemas ?? SCHEMAS) }] }),
    extensions: {
      swi: layer({ content: contentXml({ id: "swi" }), loose: options.swiFiles ?? {} }),
      [options.modFolder ?? "mod"]: layer({
        content: contentXml({ id: "mod", dependencies: ["swi"] }),
        loose: modFiles,
        catalogs: options.modCatalogs ?? [],
      }),
    },
  });
}

const problems = (report: CheckReport) =>
  report.findings.map((f) => (f.subject.kind === "file" ? [f.subject.problem, f.subject.at.layer, f.subject.at.gamePath, f.verdict] : [f.subject.kind]));

describe("checkLayerFiles", () => {
  test("a judged layer whose files are all well-formed UTF-8 passes", async () => {
    await using fixture = await install({ "md/mod.xml": '<mdscript name="Mod"/>', "libraries/wares.xml": "<diff/>" });

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report).toMatchObject({ check: "layer-files", status: "pass", runs: [{ id: "default" }], findings: [] });
    validate(report);
  });

  test("content-id: content.xml's id isn't its folder name", async () => {
    await using fixture = await install({}, { modFolder: "my_mod" });

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report.status).toBe("fail");
    expect(report.findings).toEqual([
      {
        verdict: "unallowed",
        subject: {
          kind: "file",
          problem: "content-id",
          at: { layer: "mod", source: "loose", gamePath: "content.xml", line: 2 },
          detail: 'id "mod" is not the folder name "my_mod"',
        },
        runs: ["default"],
      },
    ]);
    expect(formatReport(report)).toContain('content-id: mod content.xml:2 (loose): id "mod" is not the folder name "my_mod"');
    validate(report);
  });

  test("not-utf8 and not-well-formed: every .xml in the judged layer's loose folder and catalogs, with offset or line and reason", async () => {
    const latin = Buffer.concat([Buffer.from('<mdscript name="caf'), Buffer.from([0xe9]), Buffer.from('"/>')]);
    await using fixture = await install(
      { "md/latin.xml": latin, "libraries/broken.xml": "<diff>\n<add></diff>", "readme.txt": Buffer.from([0xff, 0xfe]) },
      { modCatalogs: [{ "aiscripts/packed.xml": "<aiscript" }] },
    );

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(problems(report)).toEqual([
      ["not-well-formed", "mod", "libraries/broken.xml", "unallowed"],
      ["not-utf8", "mod", "md/latin.xml", "unallowed"],
      ["not-well-formed", "mod", "aiscripts/packed.xml", "unallowed"],
    ]);
    expect(report.findings[0]!.subject).toEqual({
      kind: "file",
      problem: "not-well-formed",
      at: { layer: "mod", source: "loose", gamePath: "libraries/broken.xml", line: 2 },
      detail: "unexpected close tag.",
    });
    expect(report.findings[1]!.subject).toMatchObject({ at: { source: "loose" }, offset: 19 });
    expect(report.findings[2]!.subject).toMatchObject({ at: { source: "ext_01.cat" } });
    validate(report);
  });

  test("unjudged layers' files are never read: a broken file in a peer or vanilla is no finding", async () => {
    await using fixture = await install({}, { swiFiles: { "md/swi.xml": "<mdscript>", "md/latin.xml": Buffer.from([0x3c, 0x72, 0xe9, 0x2f, 0x3e]) } });

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report).toMatchObject({ status: "pass", findings: [] });
  });

  test("judge names the judged layers: a judged peer's files are read too", async () => {
    await using fixture = await install({}, { swiFiles: { "md/swi.xml": "<mdscript>" } });

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" }, judge: ["mod", "swi"] });

    expect(problems(report)).toEqual([["not-well-formed", "swi", "md/swi.xml", "unallowed"]]);
  });

  test("a judged layer in no stack is nothing-to-check", async () => {
    await using fixture = await install({});

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" }, judge: ["other"] });

    expect(report).toMatchObject({ status: "not-checked", reason: { code: "nothing-to-check", details: { judge: ["other"] } } });
  });

  test("several stacks: one run each; a layer in both is one finding naming both runs", async () => {
    await using fixture = await install({}, { modFolder: "my_mod" });

    const report = await checkLayerFiles({
      cwd: fixture.path,
      env: { X4_PATH: fixture.path },
      stack: [{ top: "mod" }, { top: "mod", disabled: ["swi"] }],
    });

    expect(report.runs.map((r) => r.id)).toEqual(["stack-1", "stack-2"]);
    expect(report.findings).toMatchObject([{ subject: { problem: "content-id" }, runs: ["stack-1", "stack-2"] }]);
  });

  test("a broken file is one finding per layer, source and game path, as in the other checks: its line doesn't split it", async () => {
    await using fixture = await install({ "md/a.xml": "<mdscript>" });
    await using copy = await mkdtempDisposable(join(tmpdir(), "x4-lf-"));
    const folder = join(copy.path, "mod");
    await writeLayer(folder, layer({ content: contentXml({ id: "mod", dependencies: ["swi"] }), loose: { "md/a.xml": "\n\n<mdscript>" } }));

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: [{ top: "mod" }, { top: folder }] });

    expect(report.findings.filter((f) => f.subject.kind === "file" && f.subject.problem === "not-well-formed")).toMatchObject([
      { verdict: "unallowed", subject: { at: { layer: "mod", source: "loose", gamePath: "md/a.xml" } }, runs: ["stack-1", "stack-2"] },
    ]);
  });

  test("the file matcher allows a content-id problem in one file; an entry that allowed nothing is stale", async () => {
    await using fixture = await install({}, { modFolder: "my_mod" });
    const allowlist = {
      entries: [
        { file: { layer: "mod", file: "content.xml", problem: "content-id" }, reason: "the folder is renamed on release" },
        { file: { layer: "mod", file: "md/other.xml", problem: "content-id" }, reason: "stale" },
        { file: { layer: "mod", file: "content.xml", problem: "content-id" }, reason: "inactive", when: { labels: ["ci"] } },
      ],
    };

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" }, allowlist });

    expect(report.findings).toMatchObject([{ verdict: "allowed", entry: { index: 0, reason: "the folder is renamed on release" } }]);
    expect(report.entries).toMatchObject({ stale: [{ index: 1 }], inactive: [{ index: 2 }] });
    expect(report.status).toBe("fail");
  });

  test("the file matcher allows unknown-element, script-name and duplicate-cue in one file each", async () => {
    await using fixture = await install({
      "md/mod.xml": '<mdscript name="Wrong"><cues><cue name="A"/><cue name="A"/><bogus/></cues></mdscript>',
      "aiscripts/mod.ai.xml": '<aiscript name="mod.ai"><bogus/></aiscript>',
    });
    const entry = (file: string, problem: string) => ({ file: { layer: "mod", file, problem }, reason: problem });
    const allowlist = {
      entries: [entry("md/mod.xml", "unknown-element"), entry("md/Mod.xml", "script-name"), entry("md/mod.xml", "duplicate-cue")],
    };

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" }, allowlist });

    expect(problems(report)).toEqual([
      ["unknown-element", "mod", "aiscripts/mod.ai.xml", "unallowed"],
      ["unknown-element", "mod", "md/mod.xml", "allowed"],
      ["script-name", "mod", "md/mod.xml", "allowed"],
      ["duplicate-cue", "mod", "md/mod.xml", "allowed"],
    ]);
    expect(report.entries.stale).toEqual([]);
  });

  test("the file matcher allows text-paren, unit-lookup, at-optional and nonevent-cue in one file each", async () => {
    const script = (name: string) =>
      `<mdscript name="${name}"><cues><cue name="A"><conditions><set_value name="$a" exact="100Cr.formatted"/><set_value name="$b" exact="@$x?"/></conditions></cue></cues></mdscript>`;
    await using fixture = await install({
      "t/0001-l044.xml": '<language id="44"><page id="1"><t id="1">(dropped)</t></page></language>',
      "md/mod.xml": script("Mod"),
      "md/two.xml": script("Two"),
    });
    const entry = (file: string, problem: string) => ({ file: { layer: "mod", file, problem }, reason: problem });
    const allowlist = {
      entries: [
        entry("t/0001-l044.xml", "text-paren"),
        entry("md/mod.xml", "unit-lookup"),
        entry("md/mod.xml", "at-optional"),
        entry("md/mod.xml", "nonevent-cue"),
      ],
    };

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" }, allowlist });

    expect(problems(report)).toEqual([
      ["unit-lookup", "mod", "md/mod.xml", "allowed"],
      ["at-optional", "mod", "md/mod.xml", "allowed"],
      ["nonevent-cue", "mod", "md/mod.xml", "allowed"],
      ["unit-lookup", "mod", "md/two.xml", "unallowed"],
      ["at-optional", "mod", "md/two.xml", "unallowed"],
      ["nonevent-cue", "mod", "md/two.xml", "unallowed"],
      ["text-paren", "mod", "t/0001-l044.xml", "allowed"],
    ]);
    expect(report.entries.stale).toEqual([]);
  });

  test("the allowlist file's file entries are read from the repo root", async () => {
    await using fixture = await install({}, { modFolder: "my_mod" });
    const entries = [{ file: { layer: "mod", file: "content.xml", problem: "content-id" }, reason: "renamed on release" }];
    await writeFile(join(fixture.path, ALLOWLIST_FILE), JSON.stringify({ entries }));

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report).toMatchObject({ status: "pass", counts: { allowed: 1 } });
  });

  test("a file entry naming not-utf8 or not-well-formed is an allowlist error", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-al-"));
    const path = join(dir.path, ALLOWLIST_FILE);
    const entry = (problem: string) => ({ file: { layer: "mod", file: "md/a.xml", problem }, reason: "r" });
    await writeFile(path, JSON.stringify({ entries: [entry("not-utf8"), entry("not-well-formed"), entry("content-id")] }));

    let error: unknown;
    try {
      loadAllowlist(path);
    } catch (e) {
      error = e;
    }

    expect(isModkitError(error, "allowlist-invalid") && error.details.problems.map((p) => p.at)).toEqual([
      ["entries", 0, "file", "problem"],
      ["entries", 1, "file", "problem"],
    ]);
  });

  test("with no stack, judges the mod and its test extension, as the other checks do", async () => {
    await using fixture = await fakeInstall({ vanilla: layer({ catalogs: [{ "libraries/wares.xml": "<wares/>" }] }) });
    await using repo = await mkdtempDisposable(join(tmpdir(), "x4-repo-"));
    await mkdir(join(repo.path, ".git"));
    await writeLayer(join(repo.path, "patch", "hh"), layer({ content: contentXml({ id: "hh" }), loose: { "md/hh.xml": "<mdscript>" } }));
    await writeLayer(
      join(repo.path, "checks", "hh_checks"),
      layer({ content: contentXml({ id: "hh_checks", dependencies: ["hh"] }), loose: { "tests.xml": "<tests/>", "md/checks.xml": "<mdscript>" } }),
    );

    const report = await checkLayerFiles({ cwd: repo.path, env: { X4_PATH: fixture.path } });

    expect(problems(report)).toEqual([
      ["not-well-formed", "hh", "md/hh.xml", "unallowed"],
      ["not-well-formed", "hh_checks", "md/checks.xml", "unallowed"],
    ]);
  });

  test("unknown-element: an MD script element md.xsd and common.xsd don't declare, once per name at its first line", async () => {
    const script = `<mdscript name="Mod">
  <cues>
    <cue name="Start">
      <conditions><event_cue_signalled/></conditions>
      <actions><set_value/><debug_txt/><debug_txt/><set_valu/></actions>
    </cue>
  </cues>
</mdscript>`;
    await using fixture = await install({ "md/mod.xml": script });

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report.findings.map((f) => f.subject)).toEqual([
      {
        kind: "file",
        problem: "unknown-element",
        at: { layer: "mod", source: "loose", gamePath: "md/mod.xml", line: 5 },
        detail: "<debug_txt> is not declared in md.xsd or common.xsd",
      },
      {
        kind: "file",
        problem: "unknown-element",
        at: { layer: "mod", source: "loose", gamePath: "md/mod.xml", line: 5 },
        detail: "<set_valu> is not declared in md.xsd or common.xsd",
      },
    ]);
    expect(report.status).toBe("fail");
    validate(report);
  });

  test("script-name: <mdscript name> and <aiscript name> are the file name, ignoring case", async () => {
    await using fixture = await install({
      "md/Mod_Main.xml": '<mdscript name="mod_main"/>',
      "md/other.xml": '\n<mdscript name="Mod_Main"/>',
      "md/nameless.xml": "<mdscript/>",
      "aiscripts/order.mod.trade.xml": '<aiscript name="Order.Mod.Trade"/>',
      "aiscripts/order.mod.mine.xml": '<aiscript name="order.mod.trade"/>',
    });

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report.findings.map((f) => f.subject)).toEqual([
      {
        kind: "file",
        problem: "script-name",
        at: { layer: "mod", source: "loose", gamePath: "aiscripts/order.mod.mine.xml", line: 1 },
        detail: 'name "order.mod.trade" is not the file name "order.mod.mine"',
      },
      {
        kind: "file",
        problem: "script-name",
        at: { layer: "mod", source: "loose", gamePath: "md/nameless.xml", line: 1 },
        detail: 'no name; the file name is "nameless"',
      },
      {
        kind: "file",
        problem: "script-name",
        at: { layer: "mod", source: "loose", gamePath: "md/other.xml", line: 2 },
        detail: 'name "Mod_Main" is not the file name "other"',
      },
    ]);
    validate(report);
  });

  test("script-name: an MD or AI script whose root isn't its kind's script root has no script name", async () => {
    await using fixture = await install({
      "md/cues.xml": "<cues/>",
      "aiscripts/order.mod.xml": '<mdscript name="order.mod"/>',
    });

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report.findings.filter((f) => f.subject.kind === "file" && f.subject.problem === "script-name").map((f) => f.subject)).toEqual([
      {
        kind: "file",
        problem: "script-name",
        at: { layer: "mod", source: "loose", gamePath: "aiscripts/order.mod.xml", line: 1 },
        detail: 'the root is <mdscript>, not <aiscript name="order.mod">',
      },
      {
        kind: "file",
        problem: "script-name",
        at: { layer: "mod", source: "loose", gamePath: "md/cues.xml", line: 1 },
        detail: 'the root is <cues>, not <mdscript name="cues">',
      },
    ]);
    validate(report);
  });

  test("unknown-element: an AI script's elements against aiscripts.xsd and common.xsd", async () => {
    const script = `<aiscript name="mod.trade">
  <attention><actions><debug_text/><wait/><event_cue_signalled/></actions></attention>
</aiscript>`;
    await using fixture = await install({ "aiscripts/mod.trade.xml": script });

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report.findings.map((f) => [f.subject.kind === "file" && f.subject.problem, f.subject.kind === "file" && f.subject.detail])).toEqual([
      ["unknown-element", "<event_cue_signalled> is not declared in aiscripts.xsd or common.xsd"],
    ]);
  });

  test("duplicate-cue: a cue name used again in one MD script, nested or not; AI scripts and other scripts don't count", async () => {
    const script = `<mdscript name="Mod">
  <cues>
    <cue name="Start"><cues><cue name="Tick"/></cues></cue>
    <cue name="Tick"/>
    <cue name="Start"/>
  </cues>
</mdscript>`;
    await using fixture = await install({
      "md/mod.xml": script,
      "md/other.xml": '<mdscript name="Other"><cues><cue name="Start"/></cues></mdscript>',
      "aiscripts/mod.ai.xml": '<aiscript name="mod.ai"><cue name="A"/><cue name="A"/></aiscript>',
    });

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    const subjects = report.findings.map((f) => f.subject).filter((s) => s.kind === "file" && s.problem === "duplicate-cue");
    expect(subjects).toEqual([
      {
        kind: "file",
        problem: "duplicate-cue",
        at: { layer: "mod", source: "loose", gamePath: "md/mod.xml", line: 4 },
        detail: 'cue "Tick" is also at line 3',
      },
      {
        kind: "file",
        problem: "duplicate-cue",
        at: { layer: "mod", source: "loose", gamePath: "md/mod.xml", line: 5 },
        detail: 'cue "Start" is also at line 3',
      },
    ]);
    validate(report);
  });

  test("text-paren: a <t> with an unescaped parenthesis in a language file, written whole or in a diff; escaped ones and other folders don't count", async () => {
    const own = `<language id="44">
  <page id="1001">
    <t id="1">Fine \\(escaped\\)</t>
    <t id="2">Dropped (as a comment)</t>
  </page>
</language>`;
    const diff = `<diff>
  <add sel="/language/page[@id='1001']"><t id="3">Half) open</t></add>
</diff>`;
    await using fixture = await install({
      "t/0001-l044.xml": own,
      "t/0001-l049.xml": diff,
      "libraries/mod.xml": '<texts><t id="1">Not (a text file)</t></texts>',
    });

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report.findings.map((f) => f.subject)).toEqual([
      {
        kind: "file",
        problem: "text-paren",
        at: { layer: "mod", source: "loose", gamePath: "t/0001-l044.xml", line: 4 },
        detail: 't 2 has an unescaped parenthesis (X4 drops "(...)" as a comment; write \\( and \\)): Dropped (as a comment)',
      },
      {
        kind: "file",
        problem: "text-paren",
        at: { layer: "mod", source: "loose", gamePath: "t/0001-l049.xml", line: 2 },
        detail: 't 3 has an unescaped parenthesis (X4 drops "(...)" as a comment; write \\( and \\)): Half) open',
      },
    ]);
    expect(report.status).toBe("fail");
    validate(report);
  });

  test("unit-lookup: a property lookup straight on a unit value in an MD or AI script or a diff of one; parenthesised and quoted ones don't count", async () => {
    const md = `<mdscript name="Mod">
  <cues><cue name="Start"><actions>
    <set_value name="$a" exact="($price)Cr.formatted"/>
    <set_value name="$b" exact="((($price)Cr).formatted)"/>
    <debug_text text="'100Cr.formatted' + 1.5km.formatted"/>
  </actions></cue></cues>
</mdscript>`;
    const diff = `<diff>
  <add sel="//cue[@name='Start']/actions"><set_value name="$c" exact="100Cr.formatted"/></add>
  <replace sel="//set_value[@name='$d']/@exact">($t)s.formatted</replace>
  <replace sel="//set_value[@name='$e']/@exact">(($t)s).formatted</replace>
</diff>`;
    await using fixture = await install({
      "md/mod.xml": md,
      "aiscripts/mod.ai.xml": '<aiscript name="mod.ai"><attention><actions><wait exact="(2)min.ceil"/></actions></attention></aiscript>',
      "md/swi_main.xml": diff,
      "libraries/mod.xml": '<things><thing value="100Cr.formatted"/></things>',
    });

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    const found = report.findings.map((f) => f.subject).filter((s) => s.kind === "file" && s.problem === "unit-lookup");
    const at = (gamePath: string, line: number) => ({ layer: "mod", source: "loose", gamePath, line });
    const needs = "a property lookup on a numeric unit expression needs parentheses";
    expect(found).toEqual([
      { kind: "file", problem: "unit-lookup", at: at("aiscripts/mod.ai.xml", 1), detail: `exact="(2)min.ceil": ${needs}` },
      { kind: "file", problem: "unit-lookup", at: at("md/mod.xml", 3), detail: `exact="($price)Cr.formatted": ${needs}` },
      { kind: "file", problem: "unit-lookup", at: at("md/mod.xml", 5), detail: `text="'100Cr.formatted' + 1.5km.formatted": ${needs}` },
      { kind: "file", problem: "unit-lookup", at: at("md/swi_main.xml", 2), detail: `exact="100Cr.formatted": ${needs}` },
      { kind: "file", problem: "unit-lookup", at: at("md/swi_main.xml", 3), detail: `@exact="($t)s.formatted": ${needs}` },
    ]);
    validate(report);
  });

  test("at-optional: an expression term combining @ with ? in an MD or AI script or a diff of one; quoted ones and a diff op's own XPath don't count", async () => {
    const md = `<mdscript name="Mod">
  <cues><cue name="Start"><actions>
    <signal_cue_instantly cue="Run"><param name="tracker" value="@global.$Tracker.{$v2}?"/></signal_cue_instantly>
    <set_value name="$b" exact="@$x"/>
    <set_value name="$c" exact="$x?"/>
    <set_value name="$d" exact="@$x and $y?"/>
    <debug_text text="'@$x?' + 1"/>
    <set_value name="$e" exact="[@$a.b?, $c]"/>
    <set_value name="$f" exact="$a ?@? $b"/>
  </actions></cue></cues>
</mdscript>`;
    const diff = `<diff>
  <add sel="//cue[@name='a?']/actions"><set_value name="$f" exact="@$y?"/></add>
  <replace sel="//set_value[@name='$g']/@exact">@$t.owner?</replace>
  <replace sel="//set_value[@name='$h']/@exact">$t.owner?</replace>
</diff>`;
    await using fixture = await install({
      "md/mod.xml": md,
      "aiscripts/mod.ai.xml": '<aiscript name="mod.ai"><attention><actions><wait exact="@$x?"/></actions></attention></aiscript>',
      "md/swi_main.xml": diff,
      "libraries/mod.xml": '<things><thing value="@$x?"/></things>',
    });

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    const found = report.findings.map((f) => f.subject).filter((s) => s.kind === "file" && s.problem === "at-optional");
    const at = (gamePath: string, line: number) => ({ layer: "mod", source: "loose", gamePath, line });
    const drop = "'@' cannot be combined with '?': drop the '@', since '?' alone tolerates a missing value";
    expect(found).toEqual([
      { kind: "file", problem: "at-optional", at: at("aiscripts/mod.ai.xml", 1), detail: `exact="@$x?": ${drop}` },
      { kind: "file", problem: "at-optional", at: at("md/mod.xml", 3), detail: `value="@global.$Tracker.{$v2}?": ${drop}` },
      { kind: "file", problem: "at-optional", at: at("md/mod.xml", 8), detail: `exact="[@$a.b?, $c]": ${drop}` },
      { kind: "file", problem: "at-optional", at: at("md/swi_main.xml", 2), detail: `exact="@$y?": ${drop}` },
      { kind: "file", problem: "at-optional", at: at("md/swi_main.xml", 3), detail: `@exact="@$t.owner?": ${drop}` },
    ]);
    validate(report);
  });

  test("at-optional: an operator ends a term, so '@' and '?' on two terms it joins don't combine, unless it sits inside a {…} lookup", async () => {
    // from x4-headhunter-swi-patch#52: its at-optional check passes "@$a+$b?" (its "joined" case), two terms an operator joins
    const md = `<mdscript name="Mod">
  <cues><cue name="Start"><actions>
    <set_value name="$a" exact="@$a+$b?"/>
    <set_value name="$b" exact="@$a-$b? * @$c/$d? - @$e - $f?"/>
    <set_value name="$c" exact="@$a!=$b? or @$a&lt;$b? or @$a&gt;=$b?"/>
    <set_value name="$d" exact="@$a|$b? and @$a&amp;$b? and @$a:$b?"/>
    <set_value name="$e" exact="@$x.{$y-1}?"/>
    <set_value name="$f" exact="@$x?+1"/>
    <set_value name="$g" exact="@$x.{'a+b'}?"/>
    <set_value name="$h" exact="@$x.{$y.{$z+1}}?"/>
  </actions></cue></cues>
</mdscript>`;
    await using fixture = await install({ "md/mod.xml": md });

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    const found = report.findings.map((f) => f.subject).filter((s) => s.kind === "file" && s.problem === "at-optional");
    const at = (line: number) => ({ layer: "mod", source: "loose", gamePath: "md/mod.xml", line });
    const drop = "'@' cannot be combined with '?': drop the '@', since '?' alone tolerates a missing value";
    expect(found).toEqual([
      { kind: "file", problem: "at-optional", at: at(7), detail: `exact="@$x.{$y-1}?": ${drop}` },
      { kind: "file", problem: "at-optional", at: at(8), detail: `exact="@$x?+1": ${drop}` },
      { kind: "file", problem: "at-optional", at: at(9), detail: `exact="@$x.{'a+b'}?": ${drop}` },
      { kind: "file", problem: "at-optional", at: at(10), detail: `exact="@$x.{$y.{$z+1}}?": ${drop}` },
    ]);
    validate(report);
  });

  test("nonevent-cue: an MD cue, written whole in a script or added by a diff, whose conditions are all non-event ones with no checkinterval, checktime or onfail", async () => {
    const md = `<mdscript name="Mod">
  <cues>
    <cue name="Polls"><conditions><check_value value="$x"/></conditions><cues>
      <cue name="Nested"><conditions><check_any><check_value value="$y"/></check_any></conditions></cue>
    </cues></cue>
    <cue name="Event"><conditions><event_cue_signalled/><check_value value="$x"/></conditions></cue>
    <cue name="Timed" checkinterval="1s"><conditions><check_value value="$x"/></conditions></cue>
    <cue name="At" checktime="player.age + 1s"><conditions><check_value value="$x"/></conditions></cue>
    <cue name="Once" onfail="cancel"><conditions><check_value value="$x"/></conditions></cue>
    <cue name="Empty"><conditions/></cue>
    <cue name="None"/>
  </cues>
</mdscript>`;
    const diff = `<diff>
  <add sel="/mdscript/cues"><cue name="Added"><conditions><check_value value="$z"/></conditions></cue></add>
</diff>`;
    await using fixture = await install({
      "md/mod.xml": md,
      "md/swi_main.xml": diff,
      "aiscripts/mod.ai.xml": '<aiscript name="mod.ai"><cue name="A"><conditions><check_value value="$x"/></conditions></cue></aiscript>',
    });

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    const found = report.findings.map((f) => f.subject).filter((s) => s.kind === "file" && s.problem === "nonevent-cue");
    const at = (gamePath: string, line: number) => ({ layer: "mod", source: "loose", gamePath, line });
    const detail = (cue: string) => `cue "${cue}" has only non-event conditions: give it checkinterval, checktime or onfail (X4: event condition required)`;
    expect(found).toEqual([
      { kind: "file", problem: "nonevent-cue", at: at("md/mod.xml", 3), detail: detail("Polls") },
      { kind: "file", problem: "nonevent-cue", at: at("md/mod.xml", 4), detail: detail("Nested") },
      { kind: "file", problem: "nonevent-cue", at: at("md/swi_main.xml", 2), detail: detail("Added") },
    ]);
    validate(report);
  });

  test("text-paren: a replace of a <t>'s text() in a language file diff sets text that counts; escaped ones don't", async () => {
    const diff = `<diff>
  <replace sel="/language/page[@id='1']/t[@id='2']/text()">Foo (bar)</replace>
  <replace sel="/language/page[@id='1']/t[@id='3']/text()">Foo \\(bar\\)</replace>
  <replace sel="//t[last()]/text()">Odd (one)</replace>
  <replace sel="/language/page[@id='1']/t[@id='4']/@id">(5)</replace>
</diff>`;
    await using fixture = await install({ "t/0001-l044.xml": diff });

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    const at = (line: number) => ({ layer: "mod", source: "loose", gamePath: "t/0001-l044.xml", line });
    const detail = (id: string, text: string) => `t ${id} has an unescaped parenthesis (X4 drops "(...)" as a comment; write \\( and \\)): ${text}`;
    expect(report.findings.map((f) => f.subject)).toEqual([
      { kind: "file", problem: "text-paren", at: at(2), detail: detail("2", "Foo (bar)") },
      { kind: "file", problem: "text-paren", at: at(4), detail: detail("?", "Odd (one)") },
    ]);
    validate(report);
  });

  test("unit-lookup, at-optional and nonevent-cue judge a script or a diff for another extension, under extensions/<folder>/md/ or aiscripts/; text-paren never reads its t/", async () => {
    const diff = `<diff>
  <add sel="/mdscript/cues"><cue name="Added"><conditions><check_value value="$z"/></conditions><actions><set_value name="$a" exact="100Cr.formatted"/></actions></cue></add>
  <replace sel="//set_value[@name='$b']/@exact">@$t.owner?</replace>
</diff>`;
    await using fixture = await install({
      "extensions/ego_dlc_boron/md/x.xml": diff,
      "extensions/ego_dlc_boron/aiscripts/x.xml": '<diff><add sel="/aiscript/attention/actions"><wait exact="(2)min.ceil"/><wait exact="@$x?"/></add></diff>',
      "extensions/ego_dlc_boron/md/y.xml": '<mdscript name="Y"><cues><cue name="A" checkinterval="1s"><actions><set_value name="$a" exact="@$x?"/></actions></cue></cues></mdscript>',
      "extensions/ego_dlc_boron/t/0001-l044.xml": '<diff><add sel="/language/page[@id=\'1\']"><t id="1">Never (read)</t></add></diff>',
    });

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(problems(report)).toEqual([
      ["unit-lookup", "mod", "extensions/ego_dlc_boron/aiscripts/x.xml", "unallowed"],
      ["at-optional", "mod", "extensions/ego_dlc_boron/aiscripts/x.xml", "unallowed"],
      ["unit-lookup", "mod", "extensions/ego_dlc_boron/md/x.xml", "unallowed"],
      ["at-optional", "mod", "extensions/ego_dlc_boron/md/x.xml", "unallowed"],
      ["nonevent-cue", "mod", "extensions/ego_dlc_boron/md/x.xml", "unallowed"],
      ["at-optional", "mod", "extensions/ego_dlc_boron/md/y.xml", "unallowed"],
    ]);
    validate(report);
  });

  test("the element-name, script-name and duplicate-cue rules don't read diffs under md/ and aiscripts/: those are left to checkPatches", async () => {
    await using fixture = await install({
      "md/swi_main.xml": '<diff><add sel="/mdscript/cues"><cue name="A"/><cue name="A"/><bogus/></add></diff>',
      "aiscripts/order.trade.xml": '<diff><add sel="/aiscript/attention/actions"><bogus/></add></diff>',
    });

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report).toMatchObject({ status: "pass", findings: [] });
  });

  test("elements-unchecked: with no md.xsd or aiscripts.xsd, that element-name rule is skipped as an info finding per script; the other rules still run", async () => {
    await using fixture = await install(
      {
        "md/mod.xml": '<mdscript name="Wrong"><cues><bogus/></cues></mdscript>',
        "md/two.xml": '<mdscript name="two"><bogus/></mdscript>',
        "aiscripts/mod.ai.xml": '<aiscript name="mod.ai"><bogus/></aiscript>',
      },
      { schemas: { "libraries/common.xsd": COMMON_XSD, "libraries/aiscripts.xsd": AISCRIPTS_XSD } },
    );

    const report = await checkLayerFiles({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report.findings.map((f) => [f.verdict, f.why, f.subject.kind === "file" && f.subject.problem, f.subject.kind === "file" && f.subject.at.gamePath])).toEqual([
      ["unallowed", undefined, "unknown-element", "aiscripts/mod.ai.xml"],
      ["info", "no-schema", "elements-unchecked", "md/mod.xml"],
      ["unallowed", undefined, "script-name", "md/mod.xml"],
      ["info", "no-schema", "elements-unchecked", "md/two.xml"],
    ]);
    expect(report.findings[1]).toMatchObject({
      subject: { at: { layer: "mod", source: "loose", line: 1 }, detail: "element names not checked: the base layer has no libraries/md.xsd" },
    });
    expect(report.status).toBe("fail");
    validate(report);
  });

  test("a missing config key is not-checked", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-lf-"));

    const report = await checkLayerFiles({ cwd: dir.path, env: {} });

    expect(report).toMatchObject({ check: "layer-files", status: "not-checked", reason: { code: "config-missing-key" } });
  });
});

describe("parseContentXml", () => {
  const at = { layer: "mod", source: "loose", gamePath: "content.xml" };
  const parse = (xml: string) => parseContentXml(Buffer.from(xml), at);

  test("reads id, version, content-id dependencies and enabled", () => {
    expect(parse('<content id="mod" version="120" enabled="0"><dependency id="swi" optional="true"/><dependency version="800"/></content>')).toEqual({
      id: "mod",
      version: "120",
      enabled: false,
      dependencies: [{ id: "swi", optional: true }],
    });
  });

  test("enabled is true unless the attribute says 0 or false", () => {
    expect([parse('<content id="a"/>'), parse('<content id="a" enabled="1"/>'), parse('<content id="a" enabled="false"/>')].map((c) => c.enabled)).toEqual([
      true,
      true,
      false,
    ]);
  });
});
