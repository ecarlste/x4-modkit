import { mkdir, mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { ALLOWLIST_FILE, CHECK_REPORT_SCHEMA, checkPatches, formatReport, resolveStack, type CheckReport } from "x4-modkit";
import { contentXml, diff, fakeInstall, layer, writeLayer, type Files } from "x4-modkit/testing";
import { fromJSONSchema } from "zod";

/** Vanilla ships md/a.xml; `swi` patches it (one miss); `mod` on top of swi patches it too. */
async function install(modFiles: Files) {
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

  test("a relative allowlist path is found against cwd", async () => {
    await using fixture = await install({ "md/a.xml": diff({ op: "remove", sel: "/r/nope" }) });
    await using repo = await mkdtempDisposable(join(tmpdir(), "x4-repo-"));
    await mkdir(join(repo.path, ".git"));
    await writeFile(
      join(repo.path, "mine.json"),
      JSON.stringify({ entries: [{ op: { layer: "mod", file: "md/a.xml", sel: "/r/nope", outcome: "no-match" }, reason: "r" }] }),
    );
    expect(process.cwd()).not.toBe(repo.path);

    const report = await checkPatches({ cwd: repo.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" }, allowlist: "mine.json" });

    expect(report.status).toBe("pass");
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

  test("a judged diff that isn't well-formed is one unallowed file finding; the rest is judged as usual", async () => {
    await using fixture = await install({
      "md/a.xml": "<diff>\n<remove sel='/r/a'></diff>",
      "md/b.xml": diff({ op: "remove", sel: "/r/nope" }),
    });

    const report = await checkPatches({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report.status).toBe("fail");
    expect(report.findings.map((f) => [f.subject.kind, f.verdict])).toEqual([
      ["file", "unallowed"],
      ["op", "info"],
      ["op", "unallowed"],
    ]);
    expect(report.findings[0]!.subject).toEqual({
      kind: "file",
      problem: "not-well-formed",
      at: { layer: "mod", source: "loose", gamePath: "md/a.xml", line: 2 },
      detail: "unexpected close tag.",
    });
    expect(report.findings[2]!.subject).toMatchObject({ outcome: { at: { layer: "mod", gamePath: "md/b.xml" }, sel: "/r/nope" } });
    expect(formatReport(report)).toContain("not-well-formed: mod md/a.xml:2 (loose): unexpected close tag.");
    validate(report);
  });

  test("a judged file that isn't UTF-8 is one unallowed file finding with the offset of its first bad byte", async () => {
    const bytes = Buffer.concat([Buffer.from("<diff><add sel='/r'><b name='caf"), Buffer.from([0xe9]), Buffer.from("'/></add></diff>")]);
    await using fixture = await install({ "md/a.xml": bytes, "md/b.xml": diff({ op: "remove", sel: "/r/nope" }) });

    const report = await checkPatches({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } });

    expect(report.findings.map((f) => [f.subject.kind, f.verdict])).toEqual([
      ["file", "unallowed"],
      ["op", "info"],
      ["op", "unallowed"],
    ]);
    expect(report.findings[0]!.subject).toEqual({
      kind: "file",
      problem: "not-utf8",
      at: { layer: "mod", source: "loose", gamePath: "md/a.xml" },
      offset: 32,
    });
    expect(formatReport(report)).toContain("not-utf8: mod md/a.xml (loose) at byte 32");
    validate(report);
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

    test("every order of a stack is judged on one resolve of it", async () => {
      await using fixture = await peers();
      const resolver = vi.fn(resolveStack);

      const report = await checkPatches({
        cwd: fixture.path,
        env: { X4_PATH: fixture.path },
        stack: { top: "hh", extraLayers: ["swi"] },
        orders: "all",
        resolveStack: resolver,
      });

      expect(report.runs.map((r) => r.order)).toEqual([["vanilla", "hh", "swi"], ["vanilla", "swi", "hh"]]);
      expect(resolver).toHaveBeenCalledTimes(1);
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

describe("checkPatches with strict if", () => {
  /**
   * Peers hh and swi, in either order. hh's guarded add of /r/s runs when hh
   * loads first and is skipped when swi (which adds /r/s) does; hh's remove
   * guarded by /r/never is skipped in both. swi has such an op too.
   */
  async function guards() {
    return await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/a.xml": "<r><a/></r>" }] }),
      extensions: {
        hh: layer({
          content: contentXml({ id: "hh" }),
          loose: {
            "md/a.xml": diff(
              { op: "add", sel: "/r", if: "not(/r/s)", content: "<s/>" },
              { op: "remove", sel: "/r/a", if: "/r/never" },
            ),
          },
        }),
        swi: layer({
          content: contentXml({ id: "swi" }),
          loose: { "md/a.xml": diff({ op: "add", sel: "/r", content: "<s/>" }, { op: "remove", sel: "/r/a", if: "/r/never" }) },
        }),
      },
    });
  }
  const ifFindings = (report: CheckReport) =>
    report.findings.flatMap((f) => (f.subject.kind === "if" ? [{ ...f.subject, verdict: f.verdict, why: f.why, runs: f.runs }] : []));

  test("an op whose if is false in every load order never runs; a guard true in one order is no finding", async () => {
    await using fixture = await guards();

    const report = await checkPatches({
      cwd: fixture.path,
      env: { X4_PATH: fixture.path },
      stack: { top: "hh", extraLayers: ["swi"] },
      orders: "all",
      strictIf: true,
    });

    expect(report.status).toBe("fail");
    expect(ifFindings(report)).toEqual([
      {
        kind: "if",
        problem: "never-runs",
        op: "remove",
        sel: "/r/a",
        if: "/r/never",
        at: { layer: "hh", source: "loose", gamePath: "md/a.xml", line: 4 },
        target: "md/a.xml",
        opIndex: 1,
        verdict: "unallowed",
        why: undefined,
        runs: ["default", "order-2"],
      },
      expect.objectContaining({ problem: "never-runs", at: expect.objectContaining({ layer: "swi" }), verdict: "info", why: "not-judged-layer" }),
    ]);
    expect(report.counts.unallowed).toBe(1);
    validate(report);
  });

  test("off by default: if-false stays info with why if-false, and nothing judges the if", async () => {
    await using fixture = await guards();

    const report = await checkPatches({
      cwd: fixture.path,
      env: { X4_PATH: fixture.path },
      stack: { top: "hh", extraLayers: ["swi"] },
      orders: "all",
    });

    expect(report.status).toBe("pass");
    expect(ifFindings(report)).toEqual([]);
    expect(kinds(report).filter(([layer]) => layer === "hh")).toEqual([
      ["hh", "if-false", "info", "if-false"],
      ["hh", "if-false", "info", "if-false"],
    ]);
  });

  test("strictIf in x4-allowlist.json turns it on; an explicit strictIf overrides the file", async () => {
    await using fixture = await guards();
    await using repo = await mkdtempDisposable(join(tmpdir(), "x4-repo-"));
    await mkdir(join(repo.path, ".git"));
    await writeFile(join(repo.path, ALLOWLIST_FILE), JSON.stringify({ strictIf: true, entries: [] }));
    const options = { cwd: repo.path, env: { X4_PATH: fixture.path }, stack: { top: "hh", extraLayers: ["swi"] } };

    const fromFile = await checkPatches(options);
    const overridden = await checkPatches({ ...options, strictIf: false });

    expect(fromFile.status).toBe("fail");
    expect(ifFindings(fromFile).map((f) => [f.at.layer, f.problem, f.verdict])).toEqual([
      ["hh", "never-runs", "unallowed"],
      ["swi", "never-runs", "info"],
    ]);
    expect(overridden.status).toBe("pass");
    expect(ifFindings(overridden)).toEqual([]);
  });

  test("an if entry with problem never-runs allows it; one for an op that runs in some order is stale", async () => {
    await using fixture = await guards();
    const allowlist = {
      entries: [
        { if: { layer: "hh", file: "md/a.xml", sel: "/r/a", problem: "never-runs" }, reason: "kept for 9.00" },
        { if: { layer: "hh", file: "md/a.xml", sel: "/r", problem: "never-runs" }, reason: "wrong" },
      ],
    };
    const options = { cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "hh", extraLayers: ["swi"] }, orders: "all" as const, allowlist };

    const strict = await checkPatches({ ...options, strictIf: true });
    const lax = await checkPatches(options);

    expect(ifFindings(strict).filter((f) => f.at.layer === "hh")).toEqual([
      expect.objectContaining({ sel: "/r/a", verdict: "allowed", runs: ["default", "order-2"] }),
    ]);
    expect(strict.findings.find((f) => f.subject.kind === "if" && f.verdict === "allowed")?.entry).toEqual({ index: 0, reason: "kept for 9.00" });
    expect(strict.entries.stale).toEqual([{ index: 1, reason: "wrong" }]);
    expect(lax.status).toBe("pass");
    expect(lax.entries).toEqual({ stale: [], unused: [], inactive: [] });
    validate(strict);
  });

  test("formatReport names the if problem, the op and its if", async () => {
    await using fixture = await guards();

    const report = await checkPatches({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "hh", extraLayers: ["swi"] }, strictIf: true });

    expect(formatReport(report)).toContain('unallowed if never-runs: hh md/a.xml:4 (loose) op 1 <remove sel="/r/a" if="/r/never">');
  });

  /**
   * Peers hh and swi over vanilla's two `a`, in either order. swi adds two
   * `s`. hh's guarded add of /r/s leaves one when hh loads first, and is
   * skipped over swi's two when swi does; hh's remove guarded by /r/a matches
   * both `a`; hh's guarded add of /r/t has nowhere to go, so leaves none.
   */
  async function convergence() {
    return await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/a.xml": "<r><a/><a/></r>" }] }),
      extensions: {
        hh: layer({
          content: contentXml({ id: "hh" }),
          loose: {
            "md/a.xml": diff(
              { op: "add", sel: "/r", if: "not(/r/s)", content: "<s/>" },
              { op: "remove", sel: "/r/a[1]", if: "/r/a" },
              { op: "add", sel: "/r/nowhere", if: "not(/r/t)", content: "<t/>" },
            ),
          },
        }),
        swi: layer({ content: contentXml({ id: "swi" }), loose: { "md/a.xml": diff({ op: "add", sel: "/r", content: "<s/><s/>" }) } }),
      },
    });
  }

  test("an if matching several nodes is ambiguous, and a guarded add leaving zero or several is a guarded-add, in the runs where it happens", async () => {
    await using fixture = await convergence();

    const report = await checkPatches({
      cwd: fixture.path,
      env: { X4_PATH: fixture.path },
      stack: { top: "hh", extraLayers: ["swi"] },
      orders: "all",
      strictIf: true,
    });

    expect(report.runs.map((r) => [r.id, r.order.slice(1)])).toEqual([
      ["default", ["hh", "swi"]],
      ["order-2", ["swi", "hh"]],
    ]);
    expect(ifFindings(report).map((f) => [f.problem, f.opIndex, f.sel, f.if, f.verdict, f.runs])).toEqual([
      ["ambiguous-if", 0, "/r", "not(/r/s)", "unallowed", ["order-2"]],
      ["guarded-add", 0, "/r", "not(/r/s)", "unallowed", ["order-2"]],
      ["ambiguous-if", 1, "/r/a[1]", "/r/a", "unallowed", ["default", "order-2"]],
      ["guarded-add", 2, "/r/nowhere", "not(/r/t)", "unallowed", ["default", "order-2"]],
    ]);
    expect(formatReport(report)).toContain('unallowed if guarded-add: hh md/a.xml:3 (loose) op 0 <add sel="/r" if="not(/r/s)">');
    validate(report);
  });

  test("if entries with problem ambiguous-if and guarded-add allow those findings", async () => {
    await using fixture = await convergence();
    const entry = (sel: string, problem: string) => ({ if: { layer: "hh", file: "md/a.xml", sel, problem }, reason: "known" });
    const allowlist = { entries: [entry("/r", "ambiguous-if"), entry("/r", "guarded-add"), entry("/r/a[1]", "ambiguous-if"), entry("/r/nowhere", "guarded-add")] };

    const report = await checkPatches({
      cwd: fixture.path,
      env: { X4_PATH: fixture.path },
      stack: { top: "hh", extraLayers: ["swi"] },
      orders: "all",
      strictIf: true,
      allowlist,
    });

    expect(ifFindings(report).map((f) => [f.problem, f.opIndex, f.verdict])).toEqual([
      ["ambiguous-if", 0, "allowed"],
      ["guarded-add", 0, "allowed"],
      ["ambiguous-if", 1, "allowed"],
      ["guarded-add", 2, "allowed"],
    ]);
    expect(report.entries.stale).toEqual([]);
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

  test("a relative X4_MOD_PATH in x4.env is found from a cwd other than the process's working folder", async () => {
    await using fixture = await repoWith({ "patch/hh_swi_patch": MOD });
    await writeFile(join(fixture.repo, "x4.env"), "X4_MOD_PATH=patch/hh_swi_patch\n");
    await mkdir(join(fixture.repo, "other"));
    expect(process.cwd()).not.toBe(fixture.repo);

    const report = await checkPatches({ cwd: join(fixture.repo, "other"), env: { X4_PATH: fixture.install } });

    expect(report.status).toBe("fail");
    expect(report.stack?.order).toEqual(["vanilla", "hh"]);
    expect(missedSels(report)).toEqual([["hh", "/r/mod_miss", "unallowed"]]);
  });

  test("a relative top folder is found against cwd, and a relative extra layer too", async () => {
    await using fixture = await repoWith({ "patch/hh_swi_patch": MOD, "checks/hh_swi_checks": TESTS });
    expect(process.cwd()).not.toBe(fixture.repo);

    const report = await checkPatches({
      cwd: fixture.repo,
      env: { X4_PATH: fixture.install },
      stack: { top: "checks/hh_swi_checks", extraLayers: ["patch/hh_swi_patch"] },
    });

    expect(report.stack?.order).toEqual(["vanilla", "hh", "hh_checks"]);
    expect(missedSels(report)).toEqual([
      ["hh", "/r/mod_miss", "info"],
      ["hh_checks", "/r/tests_miss", "unallowed"],
    ]);
  });

  test("a relative top path with no layer under cwd is refused as that folder, never looked for in the process's working folder", async () => {
    await using fixture = await repoWith({ "patch/hh_swi_patch": MOD });

    const report = await checkPatches({ cwd: fixture.repo, env: { X4_PATH: fixture.install }, stack: { top: "patch/missing" } });

    expect(report.status).toBe("not-checked");
    expect(report.reason).toMatchObject({ code: "stack-missing-dependency", details: { dependency: join(fixture.repo, "patch", "missing") } });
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

    expect(props.check!["x-open-enum"]).toEqual(["patches", "log", "references", "game-tests", "layer-files"]);
    expect(props.status!.enum).toEqual(["pass", "fail", "not-checked"]);
    const text = JSON.stringify(CHECK_REPORT_SCHEMA);
    expect(text).toContain('"x-open-enum":["applied","if-false","no-match"');
    expect(text).toContain('"x-open-enum":["not-judged-layer","unowned","if-false","silent","identical","lint","run-info","test-info","no-schema"]');
    expect(text).toContain('"x-open-enum":["op","lint","log","reference","test","run","file","if"]');
    expect(text).toContain('"x-open-enum":["relative-if","xsd-unknown-element"');
  });
});
