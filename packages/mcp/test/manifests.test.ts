import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";

const readJson = async (path: string) =>
  JSON.parse(await readFile(new URL(`../../../${path}`, import.meta.url), "utf8"));

const core = await readJson("packages/core/package.json");
const mcp = await readJson("packages/mcp/package.json");

test("both packages share one version, and mcp depends on core at exactly that version", () => {
  expect(mcp.version).toBe(core.version);
  expect(mcp.dependencies["x4-modkit"]).toBe(core.version);
});

test("the plugin runs npx -y x4-mod-mcp at the exact version, with no user paths", async () => {
  const mcpJson = await readJson("plugin/.mcp.json");

  expect(mcpJson).toEqual({
    mcpServers: { "x4-modkit": { command: "npx", args: ["-y", `x4-mod-mcp@${mcp.version}`] } },
  });
});

test("the plugin manifest and the root marketplace carry the same version; the marketplace pins the release tag", async () => {
  const plugin = await readJson("plugin/.claude-plugin/plugin.json");
  const marketplace = await readJson(".claude-plugin/marketplace.json");

  expect(plugin).toMatchObject({ name: "x4-modkit", version: mcp.version });
  // The plugin folder at the release tag, not main's (which may hold unreleased plugin changes).
  expect(marketplace.plugins).toEqual([
    expect.objectContaining({
      name: "x4-modkit",
      source: { source: "git-subdir", url: "ecarlste/x4-modkit", path: "plugin", ref: `v${mcp.version}` },
      version: mcp.version,
    }),
  ]);
});
