import { mkdir, mkdtempDisposable, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { connect } from "./helpers.ts";

const { version } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

describe("config tool", () => {
  test("is listed as read-only with an output schema", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const { tools } = await mcp.client.listTools();
    const config = tools.find((t) => t.name === "config");

    expect(config?.annotations?.readOnlyHint).toBe(true);
    expect(config?.outputSchema).toBeDefined();
  });

  test("works with every key missing, naming them and the files searched", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await mkdir(join(tmp.path, ".git"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const result = await mcp.call("config");

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      server: { name: "x4-mod-mcp", version },
      keys: {},
      missing: ["X4_PATH", "X4_MOD_PATH", "X4_LOG"],
      searched: [join(tmp.path, "x4.env")],
    });
  });

  test("shows each resolved key and where it came from", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await mkdir(join(tmp.path, ".git"));
    const envFile = join(tmp.path, "x4.env");
    await writeFile(envFile, "X4_PATH=/file/x4\nX4_LOG=/file/debug.log\n");
    await using mcp = await connect({ cwd: tmp.path, env: { X4_LOG: "/env/debug.log" } });

    const result = await mcp.call("config");

    expect(result.structuredContent).toMatchObject({
      keys: {
        X4_PATH: { value: "/file/x4", source: { kind: "repo-file", path: envFile } },
        X4_LOG: { value: "/env/debug.log", source: { kind: "environment" } },
      },
      missing: ["X4_MOD_PATH"],
    });
  });
});
