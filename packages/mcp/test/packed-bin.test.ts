import { spawnSync } from "node:child_process";
import { mkdir, mkdtempDisposable, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { expect, test } from "vitest";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

function npm(cwd: string, args: string[]): string {
  const result = spawnSync("npm", args, { cwd, encoding: "utf8", shell: process.platform === "win32" });
  if (result.status !== 0) throw new Error(`npm ${args.join(" ")} failed:\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
}

// Smoke test of the published shape: pack both packages (which builds them),
// install the tarballs into a bare project, and start the bin over stdio the
// way `npx -y x4-mod-mcp` would. Catches a broken `bin`, `files` or ESM output.
test("the packed tarball's bin serves the config tool over stdio", { timeout: 180_000 }, async () => {
  await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-pack-"));
  const packs = join(tmp.path, "packs");
  const consumer = join(tmp.path, "consumer");
  await mkdir(packs);
  await mkdir(consumer);
  await mkdir(join(consumer, ".git"));

  npm(repoRoot, ["pack", "--silent", "--pack-destination", packs, "-w", "x4-modkit", "-w", "x4-mod-mcp"]);
  const tarballs = (await readdir(packs)).map((name) => join(packs, name));
  await writeFile(join(consumer, "package.json"), JSON.stringify({ private: true }));
  npm(consumer, ["install", "--no-audit", "--no-fund", "--prefer-offline", ...tarballs]);

  const transport = new StdioClientTransport({
    command: "npx",
    args: ["-y", "x4-mod-mcp"],
    cwd: consumer,
    env: { ...getDefaultEnvironment(), X4_PATH: "/smoke/x4" },
  });
  const client = new Client({ name: "x4-mod-mcp-smoke", version: "0.0.0" });
  await client.connect(transport);
  try {
    const result = await client.callTool({ name: "config", arguments: {} });
    expect(result.structuredContent).toMatchObject({
      server: { name: "x4-mod-mcp" },
      keys: { X4_PATH: { value: "/smoke/x4", source: { kind: "environment" } } },
      missing: ["X4_MOD_PATH", "X4_LOG"],
    });
  } finally {
    await client.close();
  }
});
