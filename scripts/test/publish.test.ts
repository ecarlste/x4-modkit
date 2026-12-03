import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

const repoRoot = join(import.meta.dirname, "../..");
const read = (file: string) => readFile(join(repoRoot, file), "utf8");

/** The files `npm publish` would put in a workspace's tarball. Skips prepack, so dist isn't built. */
function packedFiles(workspace: string): string[] {
  const out = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts", "--workspace", workspace], {
    cwd: repoRoot,
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  const [pack] = JSON.parse(out) as { files: { path: string }[] }[];
  return pack!.files.map((f) => f.path);
}

describe("what each package publishes", () => {
  test.each(["packages/core", "packages/mcp"])("%s ships its README and the repo's MIT LICENSE", async (workspace) => {
    const files = packedFiles(workspace);
    expect(files).toContain("README.md");
    expect(files).toContain("LICENSE");
    expect(await read(`${workspace}/LICENSE`)).toBe(await read("LICENSE"));
  });

  test("the root LICENSE is MIT", async () => {
    expect(await read("LICENSE")).toMatch(/^MIT License\r?\n/); // CRLF on a Windows checkout
  });

  test.each(["packages/core/package.json", "packages/mcp/package.json", "plugin/.claude-plugin/plugin.json"])(
    "%s declares the MIT license",
    async (file) => {
      expect(JSON.parse(await read(file)).license).toBe("MIT");
    },
  );
});
