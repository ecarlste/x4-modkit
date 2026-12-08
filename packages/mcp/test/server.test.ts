import { mkdtempDisposable } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { connect } from "./helpers.ts";

describe("server", () => {
  test("sends instructions on initialize: use the tools, in order config, stack, lookups, checks", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const instructions = mcp.client.getInstructions() ?? "";

    expect(instructions).toMatch(/instead of grepping game files or searching the web/i);
    const order = ["config", "stack", "get_merged_file", "find_id", "schema", "list_files", "check_patches", "check_references", "check_layer_files", "read_log"];
    const positions = order.map((name) => instructions.indexOf(`\`${name}\``));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  test("every listed tool is named in the instructions", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const { tools } = await mcp.client.listTools();
    const instructions = mcp.client.getInstructions() ?? "";

    expect(tools.map((t) => t.name).filter((name) => !instructions.includes(`\`${name}\``))).toEqual([]);
  });
});
