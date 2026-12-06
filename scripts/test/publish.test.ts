import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";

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
  test.each(["packages/core", "packages/mcp", "packages/runner"])("%s ships its README and the repo's MIT LICENSE", async (workspace) => {
    const files = packedFiles(workspace);
    expect(files).toContain("README.md");
    expect(files).toContain("LICENSE");
    expect(await read(`${workspace}/LICENSE`)).toBe(await read("LICENSE"));
  });

  test("the root LICENSE is MIT", async () => {
    expect(await read("LICENSE")).toMatch(/^MIT License\r?\n/); // CRLF on a Windows checkout
  });

  test.each(["packages/core/package.json", "packages/mcp/package.json", "packages/runner/package.json", "plugin/.claude-plugin/plugin.json"])(
    "%s declares the MIT license",
    async (file) => {
      expect(JSON.parse(await read(file)).license).toBe("MIT");
    },
  );
});

describe("release.yml", () => {
  type Step = { name?: string; run?: string };
  type Workflow = { jobs: Record<string, { needs?: string[]; steps: Step[] }> };

  test("publishes core first, then mcp and the runner, each skipped when npm already has the version", async () => {
    const { jobs } = parse(await read(".github/workflows/release.yml")) as Workflow;
    const publishes = jobs.publish!.steps.flatMap((s) => {
      const workspace = /npm publish --workspace (\S+)/.exec(s.run ?? "")?.[1];
      return workspace ? [{ workspace, run: s.run! }] : [];
    });

    expect(publishes.map((p) => p.workspace)).toEqual(["packages/core", "packages/mcp", "packages/runner"]);
    for (const { workspace, run } of publishes) {
      const { name } = JSON.parse(await read(`${workspace}/package.json`)) as { name: string };
      expect(run).toContain(`npm view "${name}@$version" version`);
    }
    expect(jobs.publish!.needs).toEqual(["verify", "test"]);
  });
});
