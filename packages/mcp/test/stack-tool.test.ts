import { mkdtempDisposable } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { contentXml, fakeInstall, layer, writeInstall, writeLayer } from "x4-modkit/testing";
import { connect, farSide } from "./helpers.ts";

describe("stack tool", () => {
  test("is listed as read-only with an output schema", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const { tools } = await mcp.client.listTools();
    const stack = tools.find((t) => t.name === "stack");

    expect(stack?.annotations?.readOnlyHint).toBe(true);
    expect(stack?.outputSchema).toBeDefined();
  });

  test("returns vanilla as one layer with its sources, the order and the game version", async () => {
    await using install = await fakeInstall({
      version: "800",
      vanilla: layer({ loose: { "t/0001.xml": "<language/>" }, catalogs: [{ "a.xml": "<a/>" }, { "b.xml": "<b/>" }] }),
    });
    await using mcp = await connect({ cwd: install.path, env: { X4_PATH: install.path } });

    const result = await mcp.call("stack");

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      install: install.path,
      top: "vanilla",
      gameVersion: "800",
      order: ["vanilla"],
      orderVerified: true,
      preferLooseFiles: false,
      layers: [
        { id: "vanilla", version: "800", folder: install.path, dependencies: [], sources: ["loose", "01.cat", "02.cat"] },
      ],
    });
  });

  test("preferLooseFiles puts loose files on top", async () => {
    await using install = await fakeInstall({ vanilla: layer({ catalogs: [{ "a.xml": "<a/>" }] }) });
    await using mcp = await connect({ cwd: install.path, env: { X4_PATH: install.path } });

    const result = await mcp.call("stack", { stack: { preferLooseFiles: true } });

    expect(result.structuredContent).toMatchObject({
      preferLooseFiles: true,
      layers: [{ sources: ["01.cat", "loose"] }],
    });
  });

  test("without X4_PATH it is a config-missing-key tool error", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const result = await mcp.call("stack");

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: { code: "config-missing-key", details: { key: "X4_PATH" } },
    });
  });

  test("paths from the far side of WSL in X4_PATH and stack.top are made native", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    const side = farSide(tmp.path);
    const install = join(tmp.path, "e", "Games", "X4");
    await writeInstall(install, { vanilla: layer({ catalogs: [{ "a.xml": "<a/>" }] }) });
    await using mcp = await connect({ cwd: tmp.path, env: { X4_PATH: side.foreign(install) }, pathHost: side.pathHost });

    const result = await mcp.call("stack", { stack: { top: side.foreign(install) } });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ install, top: "vanilla", order: ["vanilla"] });
  });

  test("with the default automount root, a missing far-side install names its native path", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    const side = farSide();
    const install = join(side.drive("q"), "x4-modkit-no-such-install");
    await using mcp = await connect({ cwd: tmp.path, env: { X4_PATH: side.foreign(install) }, pathHost: side.pathHost });

    const result = await mcp.call("stack");

    expect(result.structuredContent).toMatchObject({
      error: { code: "install-missing-catalog", details: { path: join(install, "01.cat") } },
    });
  });

  test("top defaults to X4_MOD_PATH and the stack follows its content.xml dependencies", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "a.xml": "<a/>" }] }),
      extensions: { dlc: layer({ content: contentXml({ id: "dlc", version: "300" }), catalogs: [{ "b.xml": "<b/>" }] }) },
    });
    await using repo = await mkdtempDisposable(join(tmpdir(), "x4-mod-"));
    await writeLayer(repo.path, layer({ content: contentXml({ id: "mod", version: "120", dependencies: ["dlc"] }) }));
    await using mcp = await connect({ cwd: repo.path, env: { X4_PATH: install.path, X4_MOD_PATH: repo.path } });

    const result = await mcp.call("stack");

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      top: "mod",
      order: ["vanilla", "dlc", "mod"],
      orderVerified: true,
      layers: [
        { id: "vanilla" },
        { id: "dlc", version: "300", folder: install.extension("dlc"), sources: ["loose", "ext_01.cat"] },
        { id: "mod", version: "120", folder: repo.path, dependencies: [{ id: "dlc", optional: false }] },
      ],
    });
  });

  test("extraLayers, disabled and order shape the stack; a forced order is reported unverified", async () => {
    const content = (id: string, dependencies: string[] = []) => layer({ content: contentXml({ id, dependencies }) });
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "a.xml": "<a/>" }] }),
      extensions: { a: content("a"), b: content("b"), c: content("c"), top: content("top", ["a", "c"]) },
    });
    await using mcp = await connect({ cwd: install.path, env: { X4_PATH: install.path } });

    const result = await mcp.call("stack", {
      stack: { top: "top", extraLayers: ["b"], disabled: ["c"], order: ["b", "a", "top"] },
    });

    expect(result.structuredContent).toMatchObject({ order: ["vanilla", "b", "a", "top"], orderVerified: false });
    expect(result.content).toContainEqual({ type: "text", text: expect.stringContaining("unverified") });
  });

  test("paths from the far side of WSL in extraLayers are made native", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    const side = farSide(tmp.path);
    const install = join(tmp.path, "e", "X4");
    const peer = join(tmp.path, "d", "peer");
    await writeInstall(install, { vanilla: layer({ catalogs: [{ "a.xml": "<a/>" }] }) });
    await writeLayer(peer, layer({ content: contentXml({ id: "peer" }) }));
    await using mcp = await connect({ cwd: tmp.path, env: { X4_PATH: side.foreign(install) }, pathHost: side.pathHost });

    const result = await mcp.call("stack", { stack: { extraLayers: [side.foreign(peer)] } });

    expect(result.structuredContent).toMatchObject({ order: ["vanilla", "peer"] });
  });

  test("a missing dependency is a tool error with the stack code", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "a.xml": "<a/>" }] }),
      extensions: { mod: layer({ content: contentXml({ id: "mod", dependencies: ["gone"] }) }) },
    });
    await using mcp = await connect({ cwd: install.path, env: { X4_PATH: install.path } });

    const result = await mcp.call("stack", { stack: { top: "mod" } });

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: { code: "stack-missing-dependency", details: { dependency: "gone", requiredBy: "mod" } },
    });
  });

  test("a broken install is a tool error with the install code", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: { X4_PATH: tmp.path } });

    const result = await mcp.call("stack");

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toEqual({
      error: {
        code: "install-missing-catalog",
        message: expect.any(String),
        details: { path: join(tmp.path, "01.cat") },
      },
    });
  });
});
