import { mkdtempDisposable } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { contentXml, diff, fakeInstall, layer, writeInstall } from "x4-modkit/testing";
import { connect } from "./helpers.ts";

const PATH = "md/a.xml";

async function install() {
  return await fakeInstall({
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
      offset: 0,
      totalLength: 25,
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

  test("sel returns only the matching subtrees", async () => {
    await using fixture = await install();
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("get_merged_file", { gamePath: PATH, sel: "//a | //b", stack: { top: "mod" } });

    expect(result.structuredContent).toMatchObject({ xml: '<a/><a/><b x="1"/>', matched: 3, totalLength: 18 });
  });

  test("a sel that isn't a node-set is a merge-bad-sel tool error", async () => {
    await using fixture = await install();
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("get_merged_file", { gamePath: PATH, sel: "count(//a)", stack: { top: "mod" } });

    expect(result.structuredContent).toMatchObject({ error: { code: "merge-bad-sel", details: { sel: "count(//a)" } } });
  });

  test("a large file comes in pieces of about 40k characters, cut after a tag, with a cursor", async () => {
    const big = `<r>${Array.from({ length: 6000 }, (_, i) => `<item id="item_${i}" v="x"/>`).join("")}</r>`;
    await using fixture = await fakeInstall({ vanilla: layer({ catalogs: [{ [PATH]: big }] }) });
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const pieces: string[] = [];
    let cursor: string | undefined;
    do {
      const result = await mcp.call("get_merged_file", { gamePath: PATH, ...(cursor ? { cursor } : {}) });
      const page = result.structuredContent as { xml: string; offset: number; totalLength: number; nextCursor?: string };
      expect(page.totalLength).toBe(big.length);
      expect(page.offset).toBe(pieces.join("").length);
      if (page.nextCursor) {
        expect(page.xml.length).toBeGreaterThan(39_000);
        expect(page.xml.length).toBeLessThanOrEqual(40_000);
        expect(page.xml.endsWith(">")).toBe(true);
      }
      pieces.push(page.xml);
      cursor = page.nextCursor;
    } while (cursor);

    expect(pieces.length).toBe(Math.ceil(big.length / 40_000));
    expect(pieces.join("")).toBe(big);
  });

  test("a cursor that isn't one is an invalid-cursor tool error", async () => {
    await using fixture = await install();
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("get_merged_file", { gamePath: PATH, cursor: "nope", stack: { top: "mod" } });

    expect(result.structuredContent).toMatchObject({ error: { code: "invalid-cursor", details: { cursor: "nope" } } });
  });

  test("provenance: true annotates the root and where the layer changes", async () => {
    await using fixture = await install();
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("get_merged_file", { gamePath: PATH, provenance: true, stack: { top: "mod" } });

    expect(result.structuredContent).toMatchObject({
      xml:
        '<r xmlns:mk="urn:x4-modkit:provenance" mk:layer="vanilla" mk:src="01.cat/md/a.xml:1"><a/><a/>' +
        '<b mk:layer="mod" mk:src="loose/md/a.xml:3" x="1"/></r>',
    });
  });

  test("outcomes: true adds the op-outcome list, paged with limit and cursor", async () => {
    await using fixture = await install();
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const first = await mcp.call("get_merged_file", { gamePath: PATH, outcomes: true, limit: 2, stack: { top: "mod" } });
    const { nextCursor, ...page1 } = first.structuredContent as Record<string, unknown>;
    const second = await mcp.call("get_merged_file", {
      gamePath: PATH,
      outcomes: true,
      limit: 2,
      cursor: nextCursor,
      stack: { top: "mod" },
    });

    expect(page1).toMatchObject({
      xml: '<r><a/><a/><b x="1"/></r>',
      outcomes: [
        { kind: "applied", op: "add", sel: "/r", at: { layer: "dlc", source: "loose", gamePath: PATH, line: 3 } },
        { kind: "multi-match", op: "remove", sel: "//a", matched: 2 },
      ],
    });
    expect(nextCursor).toEqual(expect.any(String));
    expect(second.structuredContent).toMatchObject({
      xml: "",
      stack: { top: "mod" },
      outcomeCounts: { dlc: { applied: 1, "multi-match": 1 }, mod: { applied: 1 } },
      outcomes: [{ kind: "applied", op: "add", sel: "/r/b", at: { layer: "mod" } }],
    });
    expect(second.structuredContent).not.toHaveProperty("nextCursor");
  });

  test("outcomes show an op's if, how many nodes it matched and how many a guarded add left", async () => {
    await using fixture = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: "<r><a/><a/></r>" }] }),
      extensions: {
        mod: layer({
          content: contentXml({ id: "mod" }),
          loose: { [PATH]: diff({ op: "add", sel: "/r", if: "not(/r/s)", content: "<s/>" }, { op: "remove", sel: "/r/a[1]", if: "/r/a" }) },
        }),
      },
    });
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("get_merged_file", { gamePath: PATH, outcomes: true, stack: { top: "mod" } });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      outcomes: [
        { kind: "applied", op: "add", if: "not(/r/s)", ifMatched: 0, guardAfter: 1 },
        { kind: "applied", op: "remove", if: "/r/a", ifMatched: 2 },
      ],
    });
    expect((result.structuredContent as { outcomes: object[] }).outcomes[1]).not.toHaveProperty("guardAfter");
  });

  test("without outcomes: true there is no outcome list", async () => {
    await using fixture = await install();
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("get_merged_file", { gamePath: PATH, stack: { top: "mod" } });

    expect(result.structuredContent).not.toHaveProperty("outcomes");
    expect(result.structuredContent).not.toHaveProperty("nextCursor");
  });
});
