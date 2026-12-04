import { spawnSync } from "node:child_process";
import { mkdir, mkdtempDisposable, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { expect, test } from "vitest";
import { contentXml, diff, fakeInstall, layer } from "x4-modkit/testing";

const PATH = "md/a.xml";
const repoRoot = join(import.meta.dirname, "../../..");

function npm(cwd: string, args: string[]): string {
  const result = spawnSync("npm", args, { cwd, encoding: "utf8", shell: process.platform === "win32" });
  if (result.status !== 0) throw new Error(`npm ${args.join(" ")} failed:\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
}

// Smoke test of the published shape: pack both packages (which builds them),
// install the tarballs into a bare project, and start the bin over stdio the
// way `npx -y x4-mod-mcp` would. Catches a broken `bin`, `files` or ESM output,
// and CommonJS interop that only plain Node gets wrong: a merge whose `if`
// evaluates to a boolean, string or number goes through npm `xpath`'s result
// classes, which a namespace import of `xpath` leaves undefined.
test("the packed tarball's bin serves config and runs a merge over stdio", { timeout: 180_000 }, async () => {
  await using fixture = await fakeInstall({
    vanilla: layer({ catalogs: [{ [PATH]: '<r><a id="x"/></r>' }] }),
    extensions: {
      mod: layer({
        content: contentXml({ id: "mod" }),
        loose: {
          [PATH]: diff(
            { op: "add", sel: "/r", if: "count(/r/a) > 0", content: "<boolean/>" },
            { op: "add", sel: "/r", if: "string(/r/a/@id)", content: "<string/>" },
            { op: "add", sel: "/r", if: "count(/r/a)", content: "<number/>" },
          ),
        },
      }),
    },
  });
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
    env: { ...getDefaultEnvironment(), X4_PATH: fixture.path },
  });
  const client = new Client({ name: "x4-mod-mcp-smoke", version: "0.0.0" });
  await client.connect(transport);
  try {
    const result = await client.callTool({ name: "config", arguments: {} });
    expect(result.structuredContent).toMatchObject({
      server: { name: "x4-mod-mcp" },
      keys: { X4_PATH: { value: fixture.path, source: { kind: "environment" } } },
      missing: ["X4_MOD_PATH", "X4_LOG"],
    });

    const merged = await client.callTool({ name: "get_merged_file", arguments: { gamePath: PATH, stack: { top: "mod" } } });
    expect(merged.isError).toBeFalsy();
    expect(merged.structuredContent).toMatchObject({
      xml: '<r><a id="x"/><boolean/><string/><number/></r>',
      outcomeCounts: { mod: { applied: 3 } },
    });
  } finally {
    await client.close();
  }
});
