import { mkdir, mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { contentXml, diff, fakeInstall, layer, writeLayer } from "x4-modkit/testing";
import { connect, farSide } from "./helpers.ts";

async function install(ops = 1) {
  return await fakeInstall({
    vanilla: layer({ catalogs: [{ "md/a.xml": "<r/>" }] }),
    extensions: {
      mod: layer({
        content: contentXml({ id: "mod" }),
        loose: { "md/a.xml": diff(...Array.from({ length: ops }, (_, i) => ({ op: "remove" as const, sel: `/r/x${i}` }))) },
      }),
    },
  });
}

describe("check_patches tool", () => {
  test("is listed as read-only with the check report as output schema", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const { tools } = await mcp.client.listTools();
    const tool = tools.find((t) => t.name === "check_patches");

    expect(tool?.annotations?.readOnlyHint).toBe(true);
    expect(JSON.stringify(tool?.outputSchema)).toContain('"x-open-enum"');
  });

  test("structuredContent is the report and the text is formatReport", async () => {
    await using fixture = await install();
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("check_patches", { stack: { top: "mod" } });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      check: "patches",
      status: "fail",
      stack: { top: "mod" },
      findings: [{ verdict: "unallowed", subject: { kind: "op", outcome: { kind: "no-match", sel: "/r/x0" } } }],
      counts: { unallowed: 1 },
    });
    expect(result.content).toContainEqual({ type: "text", text: expect.stringMatching(/^patches check: FAIL/) });
  });

  test("a judged file that isn't well-formed is a file finding, and the rest is judged", async () => {
    await using fixture = await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/a.xml": "<r/>", "md/b.xml": "<r/>" }] }),
      extensions: {
        mod: layer({
          content: contentXml({ id: "mod" }),
          loose: { "md/a.xml": "<diff><remove sel='/r/x'></diff>", "md/b.xml": diff({ op: "remove", sel: "/r/x0" }) },
        }),
      },
    });
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("check_patches", { stack: { top: "mod" } });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      status: "fail",
      findings: [
        { verdict: "unallowed", subject: { kind: "file", problem: "not-well-formed", at: { layer: "mod", gamePath: "md/a.xml" } } },
        { verdict: "unallowed", subject: { kind: "op", outcome: { sel: "/r/x0" } } },
      ],
    });
    expect(result.content).toContainEqual({ type: "text", text: expect.stringContaining("not-well-formed: mod md/a.xml:1 (loose)") });
  });

  test("a missing config key is not-checked, not a tool error", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const result = await mcp.call("check_patches", {});

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ status: "not-checked", reason: { code: "config-missing-key" } });
  });

  test("judge and an allowlist path (made native) are passed through", async () => {
    await using fixture = await install();
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    const path = join(dir.path, "al.json");
    await writeFile(path, JSON.stringify({ entries: [{ op: { layer: "mod", file: "md/a.xml", sel: "/r/x0", outcome: "no-match" }, reason: "r" }] }));
    await using mcp = await connect({ cwd: dir.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("check_patches", { stack: { top: "mod" }, judge: ["mod"], allowlist: path });

    expect(result.structuredContent).toMatchObject({ status: "pass", counts: { allowed: 1 } });
  });

  test("orders all judges every allowed order; labels activate scoped entries", async () => {
    await using fixture = await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/a.xml": "<r/>" }] }),
      extensions: {
        mod: layer({ content: contentXml({ id: "mod" }), loose: { "md/a.xml": diff({ op: "remove", sel: "/r/x" }) } }),
        peer: layer({ content: contentXml({ id: "peer" }) }),
      },
    });
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    const path = join(dir.path, "al.json");
    const entry = { op: { layer: "mod", file: "md/a.xml", sel: "/r/x", outcome: "no-match" }, reason: "r", when: { labels: ["ci"] } };
    await writeFile(path, JSON.stringify({ entries: [entry] }));
    await using mcp = await connect({ cwd: dir.path, env: { X4_PATH: fixture.path } });
    const args = { stack: { top: "mod", extraLayers: ["peer"] }, allowlist: path, orders: "all" };

    const unlabelled = await mcp.call("check_patches", args);
    const labelled = await mcp.call("check_patches", { ...args, labels: ["ci"] });

    expect(unlabelled.structuredContent).toMatchObject({
      status: "fail",
      runs: [{ id: "default" }, { id: "order-2" }],
      findings: [{ verdict: "unallowed", runs: ["default", "order-2"] }],
      entries: { inactive: [{ index: 0 }] },
    });
    expect(labelled.structuredContent).toMatchObject({ status: "pass", counts: { allowed: 1, inactive: 0 } });
  });

  test("strictIf judges each op's if across runs; strictIf false overrides the allowlist's", async () => {
    await using fixture = await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/a.xml": "<r/>" }] }),
      extensions: {
        mod: layer({ content: contentXml({ id: "mod" }), loose: { "md/a.xml": diff({ op: "remove", sel: "/r/x", if: "/r/never" }) } }),
      },
    });
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    const path = join(dir.path, "al.json");
    await writeFile(path, JSON.stringify({ strictIf: true, entries: [] }));
    await using mcp = await connect({ cwd: dir.path, env: { X4_PATH: fixture.path } });

    const strict = await mcp.call("check_patches", { stack: { top: "mod" }, strictIf: true });
    const fromFile = await mcp.call("check_patches", { stack: { top: "mod" }, allowlist: path });
    const overridden = await mcp.call("check_patches", { stack: { top: "mod" }, allowlist: path, strictIf: false });

    const report = strict.structuredContent as { status: string; findings: { subject: { kind: string } }[] };
    expect(strict.isError).toBeFalsy();
    expect(report.status).toBe("fail");
    expect(report.findings.filter((f) => f.subject.kind === "if")).toMatchObject([
      {
        verdict: "unallowed",
        subject: { kind: "if", problem: "never-runs", op: "remove", sel: "/r/x", if: "/r/never", at: { layer: "mod", gamePath: "md/a.xml" }, opIndex: 0 },
        runs: ["default"],
      },
    ]);
    expect(fromFile.structuredContent).toMatchObject({ status: "fail", counts: { unallowed: 1 } });
    expect(overridden.structuredContent).toMatchObject({ status: "pass", counts: { unallowed: 0 } });
  });

  test("strictIf reports an ambiguous if and a guarded add that doesn't leave one node; op entries allow them", async () => {
    await using fixture = await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/a.xml": "<r><s/><s/></r>" }] }),
      extensions: {
        mod: layer({
          content: contentXml({ id: "mod" }),
          loose: { "md/a.xml": diff({ op: "add", sel: "/r", if: "not(/r/s)", content: "<s/>" }) },
        }),
      },
    });
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    const path = join(dir.path, "al.json");
    const entry = (outcome: string) => ({ op: { layer: "mod", file: "md/a.xml", sel: "/r", outcome }, reason: "two by design" });
    await writeFile(path, JSON.stringify({ entries: [entry("ambiguous-if"), entry("guarded-add")] }));
    await using mcp = await connect({ cwd: dir.path, env: { X4_PATH: fixture.path } });

    const strict = await mcp.call("check_patches", { stack: { top: "mod" }, strictIf: true });
    const allowed = await mcp.call("check_patches", { stack: { top: "mod" }, strictIf: true, allowlist: path });

    const report = strict.structuredContent as { status: string; findings: { subject: { kind: string } }[] };
    expect(strict.isError).toBeFalsy();
    expect(report.status).toBe("fail");
    expect(report.findings.filter((f) => f.subject.kind === "if")).toMatchObject([
      { verdict: "unallowed", subject: { problem: "never-runs" } },
      { verdict: "unallowed", subject: { problem: "ambiguous-if", op: "add", sel: "/r", if: "not(/r/s)" }, runs: ["default"] },
      { verdict: "unallowed", subject: { problem: "guarded-add", op: "add", sel: "/r", if: "not(/r/s)" }, runs: ["default"] },
    ]);
    expect(allowed.structuredContent).toMatchObject({ status: "fail", counts: { allowed: 2, unallowed: 1 } });
  });

  describe("several stacks judged together", () => {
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
    const entry = { op: { layer: "mod", file: "md/a.xml", sel: "/r/s", outcome: "no-match" }, reason: "s comes from swi" };

    test("an entry is stale only if it matched nothing in any of the stacks", async () => {
      await using fixture = await optionalSwi();
      await using dir = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
      const path = join(dir.path, "al.json");
      await writeFile(path, JSON.stringify({ entries: [entry] }));
      await using mcp = await connect({ cwd: dir.path, env: { X4_PATH: fixture.path } });

      const full = await mcp.call("check_patches", { stack: { top: "mod" }, allowlist: path });
      const both = await mcp.call("check_patches", {
        stack: [{ top: "mod" }, { top: "mod", disabled: ["swi"] }],
        allowlist: path,
      });

      expect(full.structuredContent).toMatchObject({ status: "fail", entries: { stale: [{ index: 0 }] } });
      expect(both.isError).toBeFalsy();
      expect(both.structuredContent).toMatchObject({
        status: "pass",
        stack: { order: ["vanilla", "swi", "mod"] },
        runs: [
          { id: "stack-1", order: ["vanilla", "swi", "mod"] },
          { id: "stack-2", order: ["vanilla", "mod"] },
        ],
        findings: [{ verdict: "allowed", runs: ["stack-2"] }],
        entries: { stale: [] },
      });
    });

    test("every stack's paths go through toNativePath", async () => {
      await using fixture = await optionalSwi();
      await using dir = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
      const side = farSide(dir.path);
      const mod2 = join(dir.path, "e", "mod2");
      await writeLayer(mod2, layer({ content: contentXml({ id: "mod2", dependencies: ["mod"] }) }));
      await using mcp = await connect({ cwd: dir.path, env: { X4_PATH: fixture.path }, pathHost: side.pathHost });

      const result = await mcp.call("check_patches", { stack: [{ top: "mod" }, { top: side.foreign(mod2) }] });

      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({
        runs: [
          { id: "stack-1", order: ["vanilla", "swi", "mod"] },
          { id: "stack-2", order: ["vanilla", "swi", "mod", "mod2"] },
        ],
      });
    });
  });

  test("the allowlist path goes through toNativePath", async () => {
    await using fixture = await install();
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    const side = farSide(dir.path);
    const path = join(dir.path, "c", "al.json");
    await mkdir(join(dir.path, "c"));
    await writeFile(path, JSON.stringify({ entries: [{ op: { layer: "mod", file: "md/a.xml", sel: "/r/x0", outcome: "no-match" }, reason: "r" }] }));
    await using mcp = await connect({ cwd: dir.path, env: { X4_PATH: fixture.path }, pathHost: side.pathHost });

    const result = await mcp.call("check_patches", { stack: { top: "mod" }, allowlist: side.foreign(path) });

    expect(result.structuredContent).toMatchObject({ status: "pass", counts: { allowed: 1 } });
  });

  test("findings page with limit, cursor and nextCursor; counts cover every finding", async () => {
    await using fixture = await install(3);
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const first = await mcp.call("check_patches", { stack: { top: "mod" }, limit: 2 });
    const page1 = first.structuredContent as { findings: { subject: { outcome: { sel: string } } }[]; counts: { unallowed: number }; nextCursor?: string };
    const second = await mcp.call("check_patches", { stack: { top: "mod" }, limit: 2, cursor: page1.nextCursor });
    const page2 = second.structuredContent as typeof page1;

    expect(page1.findings.map((f) => f.subject.outcome.sel)).toEqual(["/r/x0", "/r/x1"]);
    expect(page1.counts.unallowed).toBe(3);
    expect(page2.findings.map((f) => f.subject.outcome.sel)).toEqual(["/r/x2"]);
    expect(page2.nextCursor).toBeUndefined();
  });

  test("a bad cursor is an invalid-cursor tool error", async () => {
    await using fixture = await install();
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("check_patches", { stack: { top: "mod" }, cursor: "nope" });

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({ error: { code: "invalid-cursor", details: { cursor: "nope" } } });
  });
});

describe("check_patches tool default stack", () => {
  test("stacks the repo's test extension on its nested mod and judges both", async () => {
    await using fixture = await fakeInstall({ vanilla: layer({ catalogs: [{ "md/a.xml": "<r/>" }] }) });
    await using repo = await mkdtempDisposable(join(tmpdir(), "x4-repo-"));
    await mkdir(join(repo.path, ".git"));
    await writeLayer(join(repo.path, "patch", "hh_swi_patch"), layer({ content: contentXml({ id: "hh" }), loose: { "md/a.xml": diff({ op: "remove", sel: "/r/mod" }) } }));
    await writeLayer(
      join(repo.path, "checks", "hh_swi_checks"),
      layer({ content: contentXml({ id: "hh_checks", dependencies: ["hh"] }), loose: { "tests.xml": "<tests/>", "md/a.xml": diff({ op: "remove", sel: "/r/tests" }) } }),
    );
    await using mcp = await connect({ cwd: repo.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("check_patches", {});

    expect(result.structuredContent).toMatchObject({
      status: "fail",
      stack: { top: "hh_checks", order: ["vanilla", "hh", "hh_checks"] },
      findings: [
        { verdict: "unallowed", subject: { outcome: { sel: "/r/mod", at: { layer: "hh" } } } },
        { verdict: "unallowed", subject: { outcome: { sel: "/r/tests", at: { layer: "hh_checks" } } } },
      ],
    });
  });

  test("with no mod in the repo it is not-checked with mod-not-found", async () => {
    await using fixture = await fakeInstall({ vanilla: layer({ catalogs: [{ "md/a.xml": "<r/>" }] }) });
    await using repo = await mkdtempDisposable(join(tmpdir(), "x4-repo-"));
    await mkdir(join(repo.path, ".git"));
    await using mcp = await connect({ cwd: repo.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("check_patches", {});

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ status: "not-checked", reason: { code: "mod-not-found", details: { folders: [repo.path] } } });
  });
});
