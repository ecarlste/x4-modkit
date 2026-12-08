import { mkdir, mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { ALLOWLIST_FILE, CHECK_REPORT_SCHEMA, checkLayerFiles, formatReport, isModkitError, loadAllowlist, parseContentXml, type CheckReport } from "x4-modkit";
import { contentXml, fakeInstall, layer, writeLayer, type Files } from "x4-modkit/testing";
import { fromJSONSchema } from "zod";

const validate = (report: CheckReport) => fromJSONSchema(CHECK_REPORT_SCHEMA as Parameters<typeof fromJSONSchema>[0]).parse(report);

/** The judged `mod` (in folder `mod`) on the peer `swi`; `vanilla` ships one library. */
async function install(modFiles: Files, options: { modFolder?: string; swiFiles?: Files; modCatalogs?: Files[] } = {}) {
  return await fakeInstall({
    vanilla: layer({ catalogs: [{ "libraries/wares.xml": "<wares/>", "md/broken.xml": "<mdscript>" }] }),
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
