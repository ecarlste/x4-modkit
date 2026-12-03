import { describe, expect, test } from "vitest";
import { contentXml, diff, fakeInstall, layer } from "x4-modkit/testing";
import { connect } from "./helpers.ts";

async function install(count: number) {
  const vanilla: Record<string, string> = {};
  for (let i = 0; i < count; i++) vanilla[`md/f${String(i).padStart(3, "0")}.xml`] = "<mdscript/>";
  return await fakeInstall({
    vanilla: layer({ catalogs: [vanilla] }),
    extensions: {
      mod: layer({
        content: contentXml({ id: "mod" }),
        loose: { "md/f000.xml": diff({ op: "remove", sel: "/mdscript" }), "md/sub/x.xml": "<mdscript/>" },
      }),
    },
  });
}

describe("list_files tool", () => {
  test("is read-only and lists matching paths with their contributions and the stack it used", async () => {
    await using fixture = await install(1);
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const { tools } = await mcp.client.listTools();
    expect(tools.find((t) => t.name === "list_files")?.annotations?.readOnlyHint).toBe(true);

    const result = await mcp.call("list_files", { glob: "md/**", stack: { top: "mod" } });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      stack: expect.objectContaining({ order: ["vanilla", "mod"] }),
      files: [
        {
          gamePath: "md/f000.xml",
          contributions: [
            { at: { layer: "vanilla", source: "01.cat", gamePath: "md/f000.xml" }, rule: "2" },
            { at: { layer: "mod", source: "loose", gamePath: "md/f000.xml" }, rule: "1" },
          ],
        },
        { gamePath: "md/sub/x.xml", contributions: [{ at: { layer: "mod", source: "loose", gamePath: "md/sub/x.xml" }, rule: "6" }] },
      ],
    });
  });

  test("pages 50 by default, with cursor and nextCursor", async () => {
    await using fixture = await install(60);
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const first = await mcp.call("list_files", { glob: "md/*.xml" });
    const firstPage = first.structuredContent as { files: unknown[]; nextCursor?: string };
    const second = await mcp.call("list_files", { glob: "md/*.xml", cursor: firstPage.nextCursor, limit: 5 });
    const secondPage = second.structuredContent as { files: { gamePath: string }[]; nextCursor?: string };
    const third = await mcp.call("list_files", { glob: "md/*.xml", cursor: secondPage.nextCursor });

    expect(firstPage.files).toHaveLength(50);
    expect(secondPage.files.map((f) => f.gamePath)).toEqual([
      "md/f050.xml",
      "md/f051.xml",
      "md/f052.xml",
      "md/f053.xml",
      "md/f054.xml",
    ]);
    expect((third.structuredContent as { files: unknown[] }).files).toHaveLength(5);
    expect(third.structuredContent).not.toHaveProperty("nextCursor");
  });
});
