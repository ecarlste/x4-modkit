import { mkdir, mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "vitest";
import { pluginSnapshot } from "../plugin/read.ts";

test("contract/plugin.json's snapshot holds the plugin and server names, skills with who can invoke them, and agents", async () => {
  await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-plugin-snapshot-"));
  const files: Record<string, string> = {
    ".claude-plugin/plugin.json": JSON.stringify({ name: "x4-modkit", version: "1.0.0", description: "not contract" }),
    ".mcp.json": JSON.stringify({ mcpServers: { "x4-modkit": { command: "npx" } } }),
    "skills/x4-md-cues/SKILL.md": "---\ndescription: d\n---\n\nBody.\n",
    "skills/x4-aiscripts/SKILL.md": "---\nname: x4-aiscripts\ndescription: d\nuser-invocable: false\n---\n",
    "skills/x4-internal/SKILL.md": "---\nname: x4-internal\ndescription: d\ndisable-model-invocation: true\n---\n",
    "agents/patch-reviewer.md": "---\nname: patch-reviewer\ndescription: d\ntools: Read\n---\n",
    "agents/game/runner.md": "---\nname: game-test-runner\ndescription: d\ntools: Read\n---\n",
  };
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir.path, path)), { recursive: true });
    await writeFile(join(dir.path, path), text);
  }
  expect(pluginSnapshot(dir.path)).toEqual({
    name: "x4-modkit",
    mcpServers: ["x4-modkit"],
    skills: [
      { name: "x4-aiscripts", user: false, model: true },
      { name: "x4-internal", user: true, model: false },
      { name: "x4-md-cues", user: true, model: true },
    ],
    agents: ["game:game-test-runner", "patch-reviewer"],
  });
});
