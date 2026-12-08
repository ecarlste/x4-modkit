import { mkdir, mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { ALLOWLIST_FILE, CHECK_REPORT_SCHEMA, checkPatches, formatReport, type CheckReport } from "x4-modkit";
import { contentXml, diff, fakeInstall, layer, writeLayer } from "x4-modkit/testing";
import { fromJSONSchema } from "zod";

/** Vanilla ships md/a.xml; `swi` patches it (one miss); `mod` on top of swi patches it too. */
async function install(modFiles: Record<string, string>) {
  return await fakeInstall({
    vanilla: layer({ catalogs: [{ "md/a.xml": "<r><a/></r>", "md/b.xml": "<r/>" }] }),
    extensions: {
      swi: layer({
        content: contentXml({ id: "swi" }),
        loose: { "md/a.xml": diff({ op: "remove", sel: "/r/missing" }), "md/b.xml": diff({ op: "remove", sel: "/r/gone" }) },
      }),
      mod: layer({ content: contentXml({ id: "mod", dependencies: ["swi"] }), loose: modFiles }),
    },
  });
}

const kinds = (report: CheckReport) =>
  report.findings.map((f) => [f.subject.kind === "op" && f.subject.outcome.at.layer, f.subject.kind === "op" && f.subject.outcome.kind, f.verdict, f.why]);

const validate = (report: CheckReport) => fromJSONSchema(CHECK_REPORT_SCHEMA as Parameters<typeof fromJSONSchema>[0]).parse(report);

describe("checkPatches", () => {
  test("merges the paths the top layer patches and judges every outcome there", async () => {
    await using fixture = await install({
      "md/a.xml": diff({ op: "add", sel: "/r", content: "<b/>" }, { op: "remove", sel: "/r/nope" }),
      "md/data.xml": "<r/>",
    });

    const report = await checkPatches({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report.status).toBe("fail");
    expect(report.stack?.order).toEqual(["vanilla", "swi", "mod"]);
    expect(report.runs).toEqual([{ id: "default", order: ["vanilla", "swi", "mod"] }]);
    expect(kinds(report)).toEqual([
      ["swi", "no-match", "info", "not-judged-layer"],
      ["mod", "no-match", "unallowed", undefined],
    ]);
    expect(report.findings[1]!.subject).toMatchObject({
      outcome: { op: "remove", sel: "/r/nope", at: { layer: "mod", source: "loose", gamePath: "md/a.xml" }, opIndex: 1 },
    });
    validate(report);
  });

  test("the allowlist at the repo root allows a miss", async () => {
    await using fixture = await install({ "md/a.xml": diff({ op: "remove", sel: "/r/nope" }) });
    await using repo = await mkdtempDisposable(join(tmpdir(), "x4-repo-"));
    await mkdir(join(repo.path, ".git"));
    await mkdir(join(repo.path, "sub"));
    await writeFile(
      join(repo.path, ALLOWLIST_FILE),
      JSON.stringify({ entries: [{ op: { layer: "mod", file: "md/a.xml", sel: "/r/nope", outcome: "no-match" }, reason: "r" }] }),
    );

    const report = await checkPatches({ cwd: join(repo.path, "sub"), env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report.status).toBe("pass");
    expect(report.findings.find((f) => f.subject.kind === "op" && f.subject.outcome.at.layer === "mod")).toMatchObject({
      verdict: "allowed",
      entry: { index: 0, reason: "r" },
    });
  });

  test("an allowlist path overrides the default", async () => {
    await using fixture = await install({ "md/a.xml": diff({ op: "remove", sel: "/r/nope" }) });
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-al-"));
    const path = join(dir.path, "custom.json");
    await writeFile(path, JSON.stringify({ entries: [{ op: { layer: "mod", file: "md/a.xml", sel: "/r/nope", outcome: "no-match" }, reason: "r" }] }));

    const report = await checkPatches({ cwd: dir.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" }, allowlist: path });

    expect(report.status).toBe("pass");
  });

  test("judge names the judged layers", async () => {
    await using fixture = await install({ "md/a.xml": diff({ op: "add", sel: "/r", content: "<b/>" }) });

    const report = await checkPatches({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" }, judge: ["swi"] });

    expect(kinds(report)).toEqual([
      ["swi", "no-match", "unallowed", undefined],
      ["swi", "no-match", "unallowed", undefined],
    ]);
    expect(report.findings.map((f) => f.subject.kind === "op" && f.subject.outcome.at.gamePath)).toEqual(["md/a.xml", "md/b.xml"]);
  });

  test("no diff in the judged layers is nothing-to-check", async () => {
    await using fixture = await install({ "md/data.xml": "<r/>" });

    const report = await checkPatches({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report).toMatchObject({
      status: "not-checked",
      reason: { code: "nothing-to-check", details: { judge: ["mod"] } },
      stack: { top: "mod" },
      findings: [],
    });
    validate(report);
  });

  test("dead content: a differing shadowed copy fails, an identical one is info, an unread file always fails", async () => {
    await using fixture = await fakeInstall({
      vanilla: layer({
        catalogs: [{ "libraries/wares.xml": '<wares><ware id="a" v="1"/><ware id="b" v="1"/></wares>', "md/x.xml": "<mdscript/>" }],
      }),
      extensions: {
        mod: layer({
          content: contentXml({ id: "mod" }),
          loose: {
            "libraries/wares.xml": '<wares>\n<ware id="a" v="2"/>\n<ware v="1" id="b"/>\n<ware id="new"/>\n</wares>',
            "ui/addons/ego_x/ui.xml": "<addon/>",
            "md/sub/x.xml": "<mdscript/>",
          },
        }),
      },
    });
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-al-"));
    const path = join(dir.path, "al.json");
    await writeFile(path, JSON.stringify({ entries: [{ def: { layer: "mod", kind: "ware", id: "gone" }, reason: "stale" }] }));

    const report = await checkPatches({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" }, allowlist: path });

    expect(report.status).toBe("fail");
    expect(
      report.findings.map((f) =>
        f.subject.kind === "op" ? [f.subject.outcome.kind, f.subject.outcome.at.gamePath, f.subject.outcome.definition?.id, f.verdict, f.why] : [],
      ),
    ).toEqual([
      ["shadowed", "libraries/wares.xml", "a", "unallowed", undefined],
      ["shadowed", "libraries/wares.xml", "b", "info", "identical"],
      ["unread", "md/sub/x.xml", undefined, "unallowed", undefined],
      ["unread", "ui/addons/ego_x/ui.xml", undefined, "unallowed", undefined],
    ]);
    expect(report.entries.stale).toEqual([{ index: 0, reason: "stale" }]);
    validate(report);
  });

  test("a def entry allows a differing shadowed definition", async () => {
    const PATH = "assets/props/macros/p_macro.xml";
    await using fixture = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: '<macros><macro name="p_macro"><x/></macro></macros>' }] }),
      extensions: {
        mod: layer({ content: contentXml({ id: "mod" }), loose: { [PATH]: '<macros><macro name="p_macro"><y/></macro></macros>' } }),
      },
    });
    const allowlist = { entries: [{ def: { layer: "mod", kind: "macro", id: "p_macro" }, reason: "kept for older saves" }] };

    const report = await checkPatches({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" }, allowlist });

    expect(report.status).toBe("pass");
    expect(report.findings).toMatchObject([{ verdict: "allowed", entry: { index: 0 }, subject: { outcome: { kind: "shadowed" } } }]);
  });

  test("text: an earlier write in the judged layer loses to a later one; overriding a lower layer is no finding", async () => {
    await using fixture = await fakeInstall({
      vanilla: layer({
        catalogs: [
          {
            "t/0001-l044.xml": '<language id="44"><page id="1"><t id="1">a</t><t id="3">base</t></page></language>',
            "t/0001-l049.xml": '<language id="49"><page id="1"><t id="1">a</t></page></language>',
          },
        ],
      }),
      extensions: {
        mod: layer({
          content: contentXml({ id: "mod" }),
          loose: {
            "t/0001.xml": [
              '<language><page id="1">',
              '<t id="1">first</t>',
              '<t id="2">same</t>',
              '<t id="3">override</t>',
              "</page><page id=\"1\">",
              '<t id="1">second</t>',
              '<t id="2">same</t>',
              "</page></language>",
            ].join("\n"),
          },
        }),
      },
    });

    const report = await checkPatches({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report.status).toBe("fail");
    expect(report.findings.map((f) => f.subject.kind === "op" && [f.subject.outcome.definition, f.verdict, f.why])).toEqual([
      [{ kind: "text", id: "{1,1}", winner: { layer: "mod", source: "loose", gamePath: "t/0001.xml", line: 6 }, identical: false }, "unallowed", undefined],
      [{ kind: "text", id: "{1,2}", winner: { layer: "mod", source: "loose", gamePath: "t/0001.xml", line: 7 }, identical: true }, "info", "identical"],
    ]);
    expect(report.findings[0]!.subject).toMatchObject({
      outcome: { kind: "shadowed", at: { layer: "mod", source: "loose", gamePath: "t/0001.xml", line: 2 }, target: "t/0001-l044.xml" },
    });
    validate(report);
  });

  test("a missing config key is not-checked, never a throw", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-empty-"));

    const report = await checkPatches({ cwd: dir.path, env: {} });

    expect(report).toMatchObject({ check: "patches", status: "not-checked", reason: { code: "config-missing-key", details: { key: "X4_PATH" } } });
    expect(report.stack).toBeUndefined();
    validate(report);
  });

  test("a diff that isn't well-formed is not-checked with install-xml-parse", async () => {
    await using fixture = await install({ "md/a.xml": "<diff><remove sel='/r/a'></diff>" });

    const report = await checkPatches({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report).toMatchObject({ status: "not-checked", reason: { code: "install-xml-parse", details: { gamePath: "md/a.xml" } } });
  });

  test("an invalid allowlist is not-checked with allowlist-invalid", async () => {
    await using fixture = await install({ "md/a.xml": diff({ op: "remove", sel: "/r/a" }) });
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-al-"));
    const path = join(dir.path, "bad.json");
    await writeFile(path, JSON.stringify({ entries: [{ reason: "" }] }));

    const report = await checkPatches({ cwd: dir.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" }, allowlist: path });

    expect(report).toMatchObject({ status: "not-checked", reason: { code: "allowlist-invalid", details: { path } } });
  });

  test("top defaults to X4_MOD_PATH", async () => {
    await using fixture = await install({ "md/a.xml": diff({ op: "remove", sel: "/r/nope" }) });

    const report = await checkPatches({
      cwd: fixture.path,
      env: { X4_PATH: fixture.path, X4_MOD_PATH: fixture.extension("mod") },
    });

    expect(report.stack?.top).toBe("mod");
    expect(report.status).toBe("fail");
  });

  test("a relative if in the top layer is an unallowed lint finding", async () => {
    await using fixture = await install({ "md/a.xml": diff({ op: "add", sel: "/r", if: "a", content: "<b/>" }) });

    const report = await checkPatches({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report.status).toBe("fail");
    expect(report.findings).toContainEqual(
      expect.objectContaining({ verdict: "unallowed", subject: expect.objectContaining({ kind: "lint", lint: expect.objectContaining({ kind: "relative-if" }) }) }),
    );
    expect(formatReport(report)).toMatch(/unallowed lint relative-if: mod md\/a\.xml:\d+ \(loose\) op 0 /);
    validate(report);
  });

  describe("orders", () => {
    /**
     * Peers hh and swi: swi adds /r/s and removes /r/a; hh removes both, so
     * hh's /r/s remove misses when hh loads first (the game's order) and its
     * /r/a remove misses when swi loads first. /r/nope misses in both.
     */
    async function peers() {
      return await fakeInstall({
        vanilla: layer({ catalogs: [{ "md/a.xml": "<r><a/></r>" }] }),
        extensions: {
          hh: layer({
            content: contentXml({ id: "hh" }),
            loose: {
              "md/a.xml": diff({ op: "remove", sel: "/r/s" }, { op: "remove", sel: "/r/a" }, { op: "remove", sel: "/r/nope" }),
            },
          }),
          swi: layer({
            content: contentXml({ id: "swi" }),
            loose: { "md/a.xml": diff({ op: "add", sel: "/r", content: "<s/>" }, { op: "remove", sel: "/r/a" }) },
          }),
        },
      });
    }

    test("default judges the game's order only", async () => {
      await using fixture = await peers();

      const report = await checkPatches({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "hh", extraLayers: ["swi"] } });

      expect(report.runs).toEqual([{ id: "default", order: ["vanilla", "hh", "swi"] }]);
    });

    test("all judges every allowed order together, findings naming the runs that hit them", async () => {
      await using fixture = await peers();

      const report = await checkPatches({
        cwd: fixture.path,
        env: { X4_PATH: fixture.path },
        stack: { top: "hh", extraLayers: ["swi"] },
        orders: "all",
      });

      expect(report.runs).toEqual([
        { id: "default", order: ["vanilla", "hh", "swi"] },
        { id: "order-2", order: ["vanilla", "swi", "hh"] },
      ]);
      const hh = report.findings.filter((f) => f.subject.kind === "op" && f.subject.outcome.at.layer === "hh");
      expect(hh.map((f) => [f.subject.kind === "op" && f.subject.outcome.sel, f.verdict, f.runs])).toEqual([
        ["/r/s", "unallowed", ["default"]],
        ["/r/nope", "unallowed", ["default", "order-2"]],
        ["/r/a", "unallowed", ["order-2"]],
      ]);
      validate(report);
    });

    test("an entry is stale only when it matched nothing in every order where it was active", async () => {
      await using fixture = await peers();
      const allowlist = {
        entries: [
          { op: { layer: "hh", file: "md/a.xml", sel: "/r/s", outcome: "no-match" as const }, reason: "needs swi first" },
          { op: { layer: "hh", file: "md/a.xml", sel: "/r/a", outcome: "no-match" as const }, reason: "swi removes a" },
          { op: { layer: "hh", file: "md/a.xml", sel: "/r/nope", outcome: "no-match" as const }, reason: "known" },
          { op: { layer: "hh", file: "md/a.xml", sel: "/r/nope", outcome: "no-match" as const }, reason: "9.00", when: { version: ">=9.00" } },
        ],
      };
      const options = { cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "hh", extraLayers: ["swi"] }, allowlist };

      const defaultOnly = await checkPatches(options);
      const all = await checkPatches({ ...options, orders: "all" });

      expect(defaultOnly.status).toBe("fail");
      expect(defaultOnly.entries.stale).toEqual([{ index: 1, reason: "swi removes a" }]);
      expect(all.status).toBe("pass");
      expect(all.entries).toEqual({ stale: [], unused: [], inactive: [{ index: 3, reason: "9.00" }] });
      expect(all.counts).toMatchObject({ unallowed: 0, allowed: 3, stale: 0, inactive: 1 });
    });

    test("with more allowed orders than the cap (100 per stack), the report says it judged only the first ones", async () => {
      const peer = (id: string) => layer({ content: contentXml({ id }), loose: { [`md/${id}.xml`]: "<r/>" } });
      await using fixture = await fakeInstall({
        vanilla: layer({ catalogs: [{ "md/a.xml": "<r/>" }] }),
        extensions: { m1: layer({ content: contentXml({ id: "m1" }), loose: { "md/a.xml": diff({ op: "add", sel: "/r", content: "<x/>" }) } }), m2: peer("m2"), m3: peer("m3"), m4: peer("m4"), m5: peer("m5") },
      });
      const options = { cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "m1", extraLayers: ["m2", "m3", "m4", "m5"] } };

      const all = await checkPatches({ ...options, orders: "all" });
      const two = await checkPatches({ ...options, stack: { top: "m1", extraLayers: ["m2"] }, orders: "all" });

      expect(all.runs).toHaveLength(100);
      expect(all.ordersTruncated).toBe(true);
      expect(formatReport(all)).toMatch(/only the first 100/);
      expect(two).not.toHaveProperty("ordersTruncated");
      validate(all);
    });
  });

  describe("two stacks judged together", () => {
    /** mod optionally depends on swi; swi adds /r/s, which mod removes: a miss only when swi is disabled. */
    async function optionalSwi() {
      return await fakeInstall({
        vanilla: layer({ catalogs: [{ "md/a.xml": "<r><a/></r>" }] }),
        extensions: {
          swi: layer({ content: contentXml({ id: "swi" }), loose: { "md/a.xml": diff({ op: "add", sel: "/r", content: "<s/>" }) } }),
          mod: layer({
            content: contentXml({ id: "mod", dependencies: [{ id: "swi", optional: true }] }),
            loose: { "md/a.xml": diff({ op: "remove", sel: "/r/s" }) },
          }),
        },
      });
    }
    const swiOnlyMiss = {
      entries: [{ op: { layer: "mod", file: "md/a.xml", sel: "/r/s", outcome: "no-match" as const }, reason: "s comes from swi" }],
    };

    test("alone, the full stack makes the entry for a swi-less miss stale", async () => {
      await using fixture = await optionalSwi();

      const report = await checkPatches({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" }, allowlist: swiOnlyMiss });

      expect(report.status).toBe("fail");
      expect(report.entries.stale).toEqual([{ index: 0, reason: "s comes from swi" }]);
    });

    test("with swi disabled vs full, the entry is used in one run and not stale", async () => {
      await using fixture = await optionalSwi();

      const report = await checkPatches({
        cwd: fixture.path,
        env: { X4_PATH: fixture.path },
        stack: [{ top: "mod" }, { top: "mod", disabled: ["swi"] }],
        allowlist: swiOnlyMiss,
      });

      expect(report.status).toBe("pass");
      expect(report.stack?.order).toEqual(["vanilla", "swi", "mod"]);
      expect(report.runs).toEqual([
        { id: "stack-1", order: ["vanilla", "swi", "mod"] },
        { id: "stack-2", order: ["vanilla", "mod"] },
      ]);
      expect(report.findings).toEqual([
        expect.objectContaining({ verdict: "allowed", entry: { index: 0, reason: "s comes from swi" }, runs: ["stack-2"] }),
      ]);
      expect(report.entries.stale).toEqual([]);
      validate(report);
    });
  });
});

describe("checkPatches default stack (finding the mod and its test extension)", () => {
  /** An install whose vanilla ships md/a.xml, and a repo (with `.git`) holding the layers given by folder. */
  async function repoWith(layers: Record<string, Parameters<typeof layer>[0]>) {
    const fixture = await fakeInstall({ vanilla: layer({ catalogs: [{ "md/a.xml": "<r><a/></r>" }] }) });
    const repo = await mkdtempDisposable(join(tmpdir(), "x4-repo-"));
    await mkdir(join(repo.path, ".git"));
    for (const [folder, spec] of Object.entries(layers)) await writeLayer(join(repo.path, folder), layer(spec));
    return {
      install: fixture.path,
      repo: repo.path,
      async [Symbol.asyncDispose]() {
        await repo[Symbol.asyncDispose]();
        await fixture[Symbol.asyncDispose]();
      },
    };
  }

  const MOD = { content: contentXml({ id: "hh" }), loose: { "md/a.xml": diff({ op: "remove", sel: "/r/mod_miss" }) } };
  const TESTS = {
    content: contentXml({ id: "hh_checks", dependencies: ["hh"] }),
    loose: { "tests.xml": "<tests/>", "md/a.xml": diff({ op: "remove", sel: "/r/tests_miss" }) },
  };
  const missedSels = (report: CheckReport) =>
    report.findings.map((f) => f.subject.kind === "op" && [f.subject.outcome.at.layer, f.subject.outcome.op === "remove" && f.subject.outcome.sel, f.verdict]);

  test("a nested mod is found with no x4.env and is the top layer", async () => {
    await using fixture = await repoWith({ "patch/hh_swi_patch": MOD });

    const report = await checkPatches({ cwd: fixture.repo, env: { X4_PATH: fixture.install } });

    expect(report.stack?.order).toEqual(["vanilla", "hh"]);
    expect(missedSels(report)).toEqual([["hh", "/r/mod_miss", "unallowed"]]);
  });

  test("one test extension is stacked on the mod, and both are judged", async () => {
    await using fixture = await repoWith({ "patch/hh_swi_patch": MOD, "checks/hh_swi_checks": TESTS });

    const report = await checkPatches({ cwd: fixture.repo, env: { X4_PATH: fixture.install } });

    expect(report.stack?.top).toBe("hh_checks");
    expect(report.stack?.order).toEqual(["vanilla", "hh", "hh_checks"]);
    expect(missedSels(report)).toEqual([
      ["hh", "/r/mod_miss", "unallowed"],
      ["hh_checks", "/r/tests_miss", "unallowed"],
    ]);
    validate(report);
  });

  test("an explicit top is checked as given, with only it judged", async () => {
    await using fixture = await repoWith({ "patch/hh_swi_patch": MOD, "checks/hh_swi_checks": TESTS });

    const report = await checkPatches({ cwd: fixture.repo, env: { X4_PATH: fixture.install }, stack: { top: join(fixture.repo, "patch", "hh_swi_patch") } });

    expect(report.stack?.order).toEqual(["vanilla", "hh"]);
    expect(missedSels(report)).toEqual([["hh", "/r/mod_miss", "unallowed"]]);
  });

  test("two test extensions stack neither", async () => {
    await using fixture = await repoWith({
      "patch/hh_swi_patch": MOD,
      "checks/a": TESTS,
      "checks/b": { ...TESTS, content: contentXml({ id: "hh_checks_b", dependencies: ["hh"] }) },
    });

    const report = await checkPatches({ cwd: fixture.repo, env: { X4_PATH: fixture.install } });

    expect(report.stack?.order).toEqual(["vanilla", "hh"]);
  });

  test("no mod is not-checked with mod-not-found and where core looked, never a check of vanilla", async () => {
    await using fixture = await repoWith({ "checks/hh_swi_checks": TESTS });

    const report = await checkPatches({ cwd: fixture.repo, env: { X4_PATH: fixture.install } });

    expect(report).toMatchObject({ status: "not-checked", reason: { code: "mod-not-found" } });
    expect(report.reason?.details).toEqual({
      searched: [join(fixture.repo, "x4.env")],
      folders: [
        fixture.repo,
        join(fixture.repo, "checks"),
        join(fixture.repo, "checks", "hh_swi_checks"),
        join(fixture.repo, "checks", "hh_swi_checks", "md"),
      ],
    });
    validate(report);
  });
});

describe("formatReport", () => {
  test("renders the status, counts and each finding as text", async () => {
    await using fixture = await install({ "md/a.xml": diff({ op: "remove", sel: "/r/nope" }) });
    const report = await checkPatches({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    const text = formatReport(report);

    expect(text).toMatch(/^patches check: FAIL \(1 unallowed, 0 allowed, 1 info\)/);
    expect(text).toContain("vanilla > swi > mod");
    expect(text).toMatch(/unallowed no-match: mod md\/a\.xml:\d+ \(loose\) op 0 <remove sel="\/r\/nope">/);
    expect(text).toContain("(not-judged-layer)");
    expect(text).not.toContain("\u001b[");
  });

  test("names a shadowed definition, its winner, and an unread file", async () => {
    await using fixture = await fakeInstall({
      vanilla: layer({ catalogs: [{ "libraries/jobs.xml": '<jobs><job id="j" a="1"/></jobs>' }] }),
      extensions: {
        mod: layer({
          content: contentXml({ id: "mod" }),
          loose: { "libraries/jobs.xml": '<jobs><job id="j" a="2"/></jobs>', "ui/addons/ego_x/ui.xml": "<addon/>" },
        }),
      },
    });

    const text = formatReport(await checkPatches({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } }));

    expect(text).toMatch(/unallowed shadowed: mod libraries\/jobs\.xml:1 \(loose\) job j loses to vanilla libraries\/jobs\.xml:1 \(01\.cat\)/);
    expect(text).toMatch(/unallowed unread: mod ui\/addons\/ego_x\/ui\.xml \(loose\) is never read/);
  });

  test("colours only when asked", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-empty-"));
    const report = await checkPatches({ cwd: dir.path, env: {} });

    expect(formatReport(report)).toMatch(/NOT CHECKED[\s\S]*config-missing-key/);
    expect(formatReport(report, { color: true })).toContain("\u001b[");
  });
});

describe("CHECK_REPORT_SCHEMA", () => {
  test("marks the open enums x-open-enum and leaves verdict and status closed", () => {
    const props = (CHECK_REPORT_SCHEMA as { properties: Record<string, Record<string, unknown>> }).properties;

    expect(props.check!["x-open-enum"]).toEqual(["patches", "log", "references", "game-tests"]);
    expect(props.status!.enum).toEqual(["pass", "fail", "not-checked"]);
    const text = JSON.stringify(CHECK_REPORT_SCHEMA);
    expect(text).toContain('"x-open-enum":["applied","if-false","no-match"');
    expect(text).toContain('"x-open-enum":["not-judged-layer","if-false","silent","identical","lint","run-info","test-info"]');
    expect(text).toContain('"x-open-enum":["op","lint","log","reference","test","run"]');
    expect(text).toContain('"x-open-enum":["relative-if","xsd-unknown-element"');
  });
});
