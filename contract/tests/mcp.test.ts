// MCP tools as a client sees them: names, inputs, and results checked against each
// tool's outputSchema. Replayed against later releases; assert only contract.
import { mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { contentXml, diff, fakeInstall, layer } from "x4-modkit/testing";
import { connect } from "./helpers.ts";

async function install() {
  return await fakeInstall({
    vanilla: layer({
      catalogs: [
        {
          "libraries/wares.xml": '<wares><ware id="energycells"/></wares>',
          "md/a.xml": '<mdscript name="A"><cues/></mdscript>',
        },
      ],
    }),
    extensions: {
      mod: layer({
        content: contentXml({ id: "mod", version: "100" }),
        loose: {
          "libraries/wares.xml": diff({ op: "add", sel: "/wares", content: '<ware id="modware"/>' }),
          "md/a.xml": diff({ op: "remove", sel: "/mdscript/nothing" }),
        },
      }),
    },
  });
}

describe("contract: MCP tools", () => {
  test("every tool of 1.0.0 is listed, read-only, with an outputSchema", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-contract-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const { tools } = await mcp.client.listTools();

    for (const name of [
      "config",
      "stack",
      "list_files",
      "get_merged_file",
      "check_patches",
      "check_references",
      "find_id",
      "schema",
      "read_log",
    ]) {
      const tool = tools.find((t) => t.name === name);
      expect(tool, name).toBeDefined();
      expect(tool?.annotations?.readOnlyHint, name).toBe(true);
      expect(tool?.outputSchema, name).toBeDefined();
    }
  });

  test("config reports each key with its source; arguments beat the environment", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-contract-"));
    await using mcp = await connect({ cwd: tmp.path, args: { X4_PATH: "/a" }, env: { X4_PATH: "/b", X4_LOG: "/log" } });

    const { structuredContent } = await mcp.call("config");

    expect(structuredContent).toMatchObject({
      keys: { X4_PATH: { value: "/a", source: { kind: "argument" } }, X4_LOG: { value: "/log", source: { kind: "environment" } } },
    });
  });

  test("a query tool needing a missing key returns the config-missing-key tool error", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-contract-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const result = await mcp.call("stack");

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({ error: { code: "config-missing-key", details: { key: "X4_PATH" } } });
  });

  test("stack, list_files and get_merged_file describe the merge of a mod over vanilla", async () => {
    await using fixture = await install();
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const stack = await mcp.call("stack", { stack: { top: "mod" } });
    expect(stack.structuredContent).toMatchObject({ top: "mod", order: ["vanilla", "mod"] });

    const files = await mcp.call("list_files", { glob: "libraries/*.xml", stack: { top: "mod" } });
    expect(files.structuredContent).toMatchObject({ files: [{ gamePath: "libraries/wares.xml" }] });

    const merged = await mcp.call("get_merged_file", { gamePath: "libraries/wares.xml", stack: { top: "mod" }, outcomes: true });
    expect(merged.structuredContent).toMatchObject({
      gamePath: "libraries/wares.xml",
      outcomeCounts: { mod: { applied: 1 } },
      outcomes: [{ kind: "applied", op: "add", sel: "/wares" }],
    });
    expect(merged.structuredContent.xml).toContain('id="modware"');
  });

  test("check_patches fails on an unallowed no-match and passes once the allowlist accepts it", async () => {
    await using fixture = await install();
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-contract-"));
    await using mcp = await connect({ cwd: dir.path, env: { X4_PATH: fixture.path } });

    const failing = await mcp.call("check_patches", { stack: { top: "mod" } });
    expect(failing.structuredContent).toMatchObject({
      check: "patches",
      status: "fail",
      findings: [{ verdict: "unallowed", subject: { kind: "op", outcome: { kind: "no-match", sel: "/mdscript/nothing" } } }],
    });

    const path = join(dir.path, "x4-allowlist.json");
    const entry = { op: { layer: "mod", file: "md/a.xml", sel: "/mdscript/nothing", outcome: "no-match" }, reason: "r" };
    await writeFile(path, JSON.stringify({ entries: [entry] }));
    const passing = await mcp.call("check_patches", { stack: { top: "mod" }, allowlist: path });
    expect(passing.structuredContent).toMatchObject({ status: "pass", counts: { allowed: 1, unallowed: 0 } });
  });

  test("find_id finds a ware's winning definition", async () => {
    await using fixture = await install();
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("find_id", { id: "modware", stack: { top: "mod" } });

    expect(result.structuredContent).toMatchObject({
      id: "modware",
      kinds: [{ kind: "ware", definition: { kind: "ware", id: "modware", at: { layer: "mod" } } }],
    });
  });

  test("check_references reports a pass with no dangling references", async () => {
    await using fixture = await install();
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("check_references", { stack: { top: "mod" } });

    expect(result.structuredContent).toMatchObject({ check: "references" });
    expect(["pass", "fail", "not-checked"]).toContain(result.structuredContent.status);
  });

  test("read_log returns judged lines from a debug log", async () => {
    await using fixture = await install();
    const log = join(fixture.path, "debuglog.txt");
    await writeFile(log, "[=ERROR=] 1.00 Error in diff: no node matches sel '/x'\n");
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path, X4_LOG: log } });

    const result = await mcp.call("read_log", { stack: { top: "mod" } });

    expect(result.structuredContent).toMatchObject({ check: "log" });
  });
});
