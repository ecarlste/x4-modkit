import { mkdtempDisposable } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { fakeInstall, layer, writeInstall } from "x4-modkit/testing";
import { connect } from "./helpers.ts";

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

  test("on WSL, Windows paths in X4_PATH and stack.top are made native", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    const install = join(tmp.path, "e", "Games", "X4");
    await writeInstall(install, { vanilla: layer({ catalogs: [{ "a.xml": "<a/>" }] }) });
    await using mcp = await connect({
      cwd: tmp.path,
      env: { X4_PATH: "E:\\Games\\X4" },
      pathHost: { kind: "wsl", automountRoot: `${tmp.path}/` },
    });

    const result = await mcp.call("stack", { stack: { top: "E:\\Games\\X4" } });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ install, top: "vanilla", order: ["vanilla"] });
  });

  test("on WSL with the default automount root, a missing Windows install names its /mnt path", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({
      cwd: tmp.path,
      env: { X4_PATH: "Q:\\x4-modkit-no-such-install" },
      pathHost: { kind: "wsl", automountRoot: "/mnt/" },
    });

    const result = await mcp.call("stack");

    expect(result.structuredContent).toMatchObject({
      error: { code: "install-missing-catalog", details: { path: "/mnt/q/x4-modkit-no-such-install/01.cat" } },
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
