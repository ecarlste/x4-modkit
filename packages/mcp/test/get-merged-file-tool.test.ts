import { mkdtempDisposable } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { contentXml, diff, fakeInstall, layer, writeInstall } from "x4-modkit/testing";
import { connect } from "./helpers.ts";

const PATH = "md/a.xml";

async function install() {
  return fakeInstall({
    vanilla: layer({ catalogs: [{ [PATH]: "<r><a/><a/></r>" }] }),
    extensions: {
      dlc: layer({
        content: contentXml({ id: "dlc" }),
        loose: { [PATH]: diff({ op: "add", sel: "/r", content: "<b/>" }, { op: "remove", sel: "//a" }) },
      }),
      mod: layer({
        content: contentXml({ id: "mod", dependencies: ["dlc"] }),
        loose: { [PATH]: diff({ op: "add", sel: "/r/b", type: "@x", content: "1" }) },
      }),
    },
  });
}

describe("get_merged_file tool", () => {
  test("is listed as read-only with an output schema", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const { tools } = await mcp.client.listTools();
    const tool = tools.find((t) => t.name === "get_merged_file");

    expect(tool?.annotations?.readOnlyHint).toBe(true);
    expect(tool?.outputSchema).toBeDefined();
  });

  test("returns the merged XML, outcome counts by layer and the stack it used", async () => {
    await using fixture = await install();
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("get_merged_file", { gamePath: PATH, stack: { top: "mod" } });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      stack: expect.objectContaining({ order: ["vanilla", "dlc", "mod"] }),
      gamePath: PATH,
      xml: '<r><a/><a/><b x="1"/></r>',
      outcomeCounts: { dlc: { applied: 1, "multi-match": 1 }, mod: { applied: 1 } },
      rules: [],
    });
    expect(result.content).toContainEqual({ type: "text", text: expect.stringContaining("multi-match") });
  });

  test("lists the non-verified rules the merge relied on", async () => {
    await using fixture = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: "<r/>" }] }),
      extensions: {
        mod: layer({ content: contentXml({ id: "mod" }), loose: { [PATH]: diff({ op: "remove", sel: "count(/r)" }) } }),
      },
    });
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("get_merged_file", { gamePath: PATH, stack: { top: "mod" } });

    expect(result.structuredContent).toMatchObject({
      outcomeCounts: { mod: { "bad-sel": 1 } },
      rules: [{ id: "bad-sel", status: "inferred", evidence: expect.any(String), summary: expect.any(String) }],
    });
  });

  test("a file that isn't well-formed is an install-xml-parse tool error", async () => {
    await using fixture = await fakeInstall({ vanilla: layer({ catalogs: [{ [PATH]: "<r>" }] }) });
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("get_merged_file", { gamePath: PATH });

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: { code: "install-xml-parse", details: { gamePath: PATH, source: "01.cat" } },
    });
  });

  test("on WSL, a Windows stack.top path is made native", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    const root = join(tmp.path, "e", "X4");
    await writeInstall(root, {
      vanilla: layer({ catalogs: [{ [PATH]: "<r/>" }] }),
      extensions: {
        mod: layer({ content: contentXml({ id: "mod" }), loose: { [PATH]: diff({ op: "add", sel: "/r", content: "<m/>" }) } }),
      },
    });
    await using mcp = await connect({
      cwd: tmp.path,
      env: { X4_PATH: "E:\\X4" },
      pathHost: { kind: "wsl", automountRoot: `${tmp.path}/` },
    });

    const result = await mcp.call("get_merged_file", { gamePath: PATH, stack: { top: "E:\\X4\\extensions\\mod" } });

    expect(result.structuredContent).toMatchObject({ xml: "<r><m/></r>", stack: { top: "mod" } });
  });
});
