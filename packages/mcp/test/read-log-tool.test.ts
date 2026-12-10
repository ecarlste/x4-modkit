import { mkdir, mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { contentXml, fakeInstall, layer } from "x4-modkit/testing";
import { connect, farSide } from "./helpers.ts";

async function install() {
  return await fakeInstall({
    vanilla: layer({ catalogs: [{ "md/a.xml": "<r/>" }] }),
    extensions: { x4mk_mod: layer({ content: contentXml({ id: "x4mk" }), loose: { "md/mod.xml": '<mdscript name="X4MK_L"/>' } }) },
  });
}

async function log(dir: string, lines: string[]) {
  const path = join(dir, "debuglog.txt");
  await writeFile(path, ["Logfile started, time Wed Dec 02 22:18:32 2026", ...lines].map((l) => `${l}\n`).join(""));
  return path;
}

describe("read_log tool", () => {
  test("is listed as read-only with the log check report as output schema", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const { tools } = await mcp.client.listTools();
    const tool = tools.find((t) => t.name === "read_log");

    expect(tool?.annotations?.readOnlyHint).toBe(true);
    expect(JSON.stringify(tool?.outputSchema)).toContain('"header"');
  });

  test("reads X4_LOG and returns the header and judged lines tagged with their layer", async () => {
    await using fixture = await install();
    const path = await log(fixture.path, [
      "[Init   ] 0.00 Starting new game using gamestart 'x' in 8.00 (590967)",
      "[=ERROR=] 0.00 Error in MD cue md.X4MK_L.Start[0x1]: boom",
    ]);
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path, X4_LOG: path } });

    const result = await mcp.call("read_log", { stack: { top: "x4mk" } });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      check: "log",
      status: "fail",
      log: { path, header: { started: "2026-12-02T22:18:32", gameVersion: "8.00" } },
      findings: [{ verdict: "unallowed", subject: { kind: "log", line: { layer: "x4mk", level: "error" } } }],
    });
    expect(result.structuredContent).not.toHaveProperty("log.trace");
    expect(result.content).toContainEqual({ type: "text", text: expect.stringMatching(/^log check: FAIL[\s\S]*started 2026-12-02T22:18:32/) });
  });

  test("without path or X4_LOG it is not-checked with config-missing-key", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const result = await mcp.call("read_log", {});

    expect(result.structuredContent).toMatchObject({ status: "not-checked", reason: { code: "config-missing-key", details: { key: "X4_LOG" } } });
  });

  test("the path goes through toNativePath", async () => {
    await using fixture = await install();
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    const side = farSide(dir.path);
    await mkdir(join(dir.path, "c"));
    const path = await log(join(dir.path, "c"), []);
    await using mcp = await connect({ cwd: dir.path, env: { X4_PATH: fixture.path }, pathHost: side.pathHost });

    const result = await mcp.call("read_log", { path: side.foreign(path), stack: { top: "vanilla" } });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ log: { path } });
  });

  test("judge keeps lines of layers outside it as info and still judges unowned lines", async () => {
    await using fixture = await install();
    const path = await log(fixture.path, ["[=ERROR=] 0.00 Error in MD cue md.X4MK_L.Start[0x1]: boom", "[=ERROR=] 0.00 nobody's"]);
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("read_log", { path, stack: { top: "x4mk" }, judge: ["vanilla"] });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      status: "fail",
      findings: [
        { verdict: "info", why: "not-judged-layer", subject: { line: { layer: "x4mk" } } },
        { verdict: "unallowed", subject: { line: { text: "nobody's" } } },
      ],
    });
  });

  test("unowned info keeps unowned lines as info", async () => {
    await using fixture = await install();
    const path = await log(fixture.path, ["[=ERROR=] 0.00 Error in MD cue md.X4MK_L.Start[0x1]: boom", "[=ERROR=] 0.00 nobody's"]);
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("read_log", { path, stack: { top: "x4mk" }, judge: ["x4mk"], unowned: "info" });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      status: "fail",
      findings: [
        { verdict: "unallowed", subject: { line: { layer: "x4mk" } } },
        { verdict: "info", why: "unowned", subject: { line: { text: "nobody's" } } },
      ],
    });
  });

  test("scope, levels and trace", async () => {
    await using fixture = await install();
    const path = await log(fixture.path, [
      "[=ERROR=] 1.00 early",
      "[FileIO ] 5.00 File I/O: Failed to verify the file signature for file '.\\extensions\\x4mk_mod\\md\\mod.xml' (error: 14)",
      "[=ERROR=] 5.00 a.xml(1): Warning while parsing expression: x",
    ]);
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("read_log", {
      path,
      stack: { top: "x4mk" },
      scope: { from: 2 },
      levels: ["warning"],
      trace: true,
    });

    expect(result.structuredContent).toMatchObject({
      findings: [{ subject: { line: { text: "a.xml(1): Warning while parsing expression: x" } } }],
      log: { trace: [{ path: "extensions/x4mk_mod/md/mod.xml", error: 14, layer: "x4mk" }] },
    });
  });

  test("findings page with limit and cursor", async () => {
    await using fixture = await install();
    const path = await log(fixture.path, ["[=ERROR=] 0.00 a", "[=ERROR=] 0.00 b", "[=ERROR=] 0.00 c"]);
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path, X4_LOG: path } });

    const first = (await mcp.call("read_log", { limit: 2, stack: { top: "vanilla" } })).structuredContent as { findings: unknown[]; nextCursor?: string };
    const second = (await mcp.call("read_log", { limit: 2, cursor: first.nextCursor, stack: { top: "vanilla" } })).structuredContent as typeof first;
    const bad = await mcp.call("read_log", { cursor: "nope", stack: { top: "vanilla" } });

    expect(first.findings).toHaveLength(2);
    expect(second.findings).toHaveLength(1);
    expect(second.nextCursor).toBeUndefined();
    expect(bad.isError).toBe(true);
    expect(bad.structuredContent).toMatchObject({ error: { code: "invalid-cursor" } });
  });

  test("the file-read trace pages with findings: limit entries of each per page", async () => {
    await using fixture = await install();
    const read = (file: string) =>
      `[FileIO ] 0.00 File I/O: Failed to verify the file signature for file '.\\extensions\\x4mk_mod\\md\\${file}' (error: 14)`;
    const path = await log(fixture.path, ["[=ERROR=] 0.00 a", read("one.xml"), read("two.xml"), read("three.xml")]);
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path, X4_LOG: path } });
    type Page = { findings: unknown[]; log: { trace: { path: string }[] }; nextCursor?: string };

    const first = (await mcp.call("read_log", { trace: true, limit: 2, stack: { top: "vanilla" } })).structuredContent as Page;
    const second = (await mcp.call("read_log", { trace: true, limit: 2, cursor: first.nextCursor, stack: { top: "vanilla" } })).structuredContent as Page;

    expect(first.findings).toHaveLength(1);
    expect(first.log.trace.map((t) => t.path)).toEqual(["extensions/x4mk_mod/md/one.xml", "extensions/x4mk_mod/md/two.xml"]);
    expect(second.findings).toHaveLength(0);
    expect(second.log.trace.map((t) => t.path)).toEqual(["extensions/x4mk_mod/md/three.xml"]);
    expect(second.nextCursor).toBeUndefined();
  });
});
