import { mkdtempDisposable, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, test } from "vitest";
import { git } from "../contract/git.ts";
import { release, tagRelease, verify } from "../release.ts";
import { setVersions, versionMismatches } from "../versions.ts";

const repoRoot = join(import.meta.dirname, "../..");

/** The version-bearing files, copied from this repo and set to 1.0.0 whatever version the repo is at, in a fresh git repo on main. */
async function fakeRepo(dir: string, changelog: string) {
  const files = [
    "packages/core/package.json",
    "packages/mcp/package.json",
    "packages/runner/package.json",
    "package-lock.json",
    "plugin/.claude-plugin/plugin.json",
    "plugin/.mcp.json",
    "plugin/agents/game-test-runner.md",
    ".claude-plugin/marketplace.json",
  ];
  for (const file of files) {
    await mkdir(dirname(join(dir, file)), { recursive: true });
    await writeFile(join(dir, file), await readFile(join(repoRoot, file)));
  }
  setVersions(dir, "1.0.0");
  await writeFile(join(dir, "CHANGELOG.md"), changelog);
  git(dir, "init", "-q", "-b", "main");
  for (const [k, v] of [["user.name", "t"], ["user.email", "t@example.com"], ["commit.gpgsign", "false"], ["tag.gpgsign", "false"], ["core.autocrlf", "false"]]) {
    git(dir, "config", k!, v!);
  }
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "init");
}

/** Merges `branch` into main the way the PR would be merged, and deletes it. */
function merge(dir: string, branch: string, how: "merge" | "squash" | "rebase") {
  git(dir, "switch", "-q", "main");
  if (how === "merge") git(dir, "merge", "-q", "--no-ff", "-m", `Merge ${branch}`, branch);
  if (how === "rebase") git(dir, "merge", "-q", "--ff-only", branch);
  if (how === "squash") {
    git(dir, "merge", "-q", "--squash", branch);
    git(dir, "commit", "-q", "-m", `${branch} (#1)`);
  }
  git(dir, "branch", "-q", "-D", branch);
}

const json = async (dir: string, file: string) => JSON.parse(await readFile(join(dir, file), "utf8"));
const quiet = { log: () => {} };

describe("npm run release", () => {
  test("this repo's versions, pins and marketplace ref agree", async () => {
    const { version } = await json(repoRoot, "packages/core/package.json");
    expect(versionMismatches(repoRoot, version)).toEqual([]);
  });

  test("the first release ships the current version (1.0.0) without a bump, then later ones bump", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-release-"));
    await fakeRepo(dir.path, "# Changelog\n\n## Unreleased\n\n### Breaking\n\n- Everything is new.\n");

    git(dir.path, "switch", "-q", "-c", "release/v1.0.0");
    expect(release(dir.path, { date: "2026-12-03", ...quiet })).toBe("1.0.0");
    expect(git(dir.path, "tag", "--list")).toBe("");
    expect(verify(dir.path, "v1.0.0")).toEqual([]);
    expect(await readFile(join(dir.path, "CHANGELOG.md"), "utf8")).toBe(
      "# Changelog\n\n## Unreleased\n\n## [1.0.0] - 2026-12-03\n\n### Breaking\n\n- Everything is new.\n",
    );
    merge(dir.path, "release/v1.0.0", "merge");
    expect(tagRelease(dir.path, quiet)).toBe("v1.0.0");

    git(dir.path, "switch", "-q", "-c", "feature");
    const text = await readFile(join(dir.path, "CHANGELOG.md"), "utf8");
    await writeFile(join(dir.path, "CHANGELOG.md"), text.replace("## Unreleased\n", "## Unreleased\n\n### Added\n\n- A tool.\n"));
    git(dir.path, "commit", "-q", "-am", "feature");
    merge(dir.path, "feature", "merge");

    git(dir.path, "switch", "-q", "-c", "release/v1.1.0");
    expect(release(dir.path, { date: "2026-12-04", ...quiet })).toBe("1.1.0");
    expect(verify(dir.path, "v1.1.0")).toEqual([]);
    expect(await json(dir.path, "packages/mcp/package.json")).toMatchObject({ version: "1.1.0", dependencies: { "x4-modkit": "1.1.0" } });
    expect(await json(dir.path, "packages/runner/package.json")).toMatchObject({ version: "1.1.0", dependencies: { "x4-modkit": "1.1.0" } });
    expect((await json(dir.path, "package-lock.json")).packages["packages/runner"]).toMatchObject({ version: "1.1.0", dependencies: { "x4-modkit": "1.1.0" } });
    expect(await json(dir.path, "plugin/.mcp.json")).toMatchObject({ mcpServers: { "x4-modkit": { args: ["-y", "x4-mod-mcp@1.1.0"] } } });
    const prompt = await readFile(join(dir.path, "plugin/agents/game-test-runner.md"), "utf8");
    expect(prompt.match(/x4-mod-runner@\S+/g)).toEqual(expect.arrayContaining(["x4-mod-runner@1.1.0"]));
    expect(prompt).not.toMatch(/x4-mod-runner@(?!1\.1\.0\b)/);
    expect((await json(dir.path, ".claude-plugin/marketplace.json")).plugins[0]).toMatchObject({
      version: "1.1.0",
      source: { ref: "v1.1.0" },
    });
    expect((await json(dir.path, "package-lock.json")).packages["packages/core"].version).toBe("1.1.0");
    expect(git(dir.path, "log", "-1", "--format=%s")).toBe("Release v1.1.0");
    expect(git(dir.path, "tag", "--list")).toBe("v1.0.0");
  });

  test.each(["merge", "squash", "rebase"] as const)("after a %s, tag puts the tag on the commit that brought the release onto main", async (how) => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-release-"));
    await fakeRepo(dir.path, "# Changelog\n\n## Unreleased\n\n### Fixed\n\n- x\n");
    git(dir.path, "tag", "-a", "v1.0.0", "-m", "v1.0.0");

    git(dir.path, "switch", "-q", "-c", "release/v1.0.1");
    release(dir.path, { date: "2026-12-04", ...quiet });
    merge(dir.path, "release/v1.0.1", how);
    const released = git(dir.path, "rev-parse", "HEAD");
    await writeFile(join(dir.path, "later"), "");
    git(dir.path, "add", "later");
    git(dir.path, "commit", "-q", "-m", "a later PR, merged before the tag");

    expect(tagRelease(dir.path, quiet)).toBe("v1.0.1");
    expect(git(dir.path, "rev-parse", "v1.0.1^{commit}")).toBe(released);
    expect(() => tagRelease(dir.path, quiet)).toThrow(/already exists/);
  });

  test.each([
    ["### Breaking\n\n- x\n", "2.0.0"],
    ["### Fixed\n\n- x\n", "1.0.1"],
    ["### Changed\n\n- Description wording.\n", "1.0.1"],
  ])("after a tag, %j bumps to %s", async (entry, expected) => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-release-"));
    await fakeRepo(dir.path, `# Changelog\n\n## Unreleased\n\n${entry}`);
    git(dir.path, "tag", "-a", "v1.0.0", "-m", "v1.0.0");
    git(dir.path, "switch", "-q", "-c", "release");

    expect(release(dir.path, { dryRun: true, ...quiet })).toBe(expected);
    expect(git(dir.path, "status", "--porcelain")).toBe("");
  });

  test("release refuses main, a dirty tree, or nothing to release; tag refuses another branch or an unreleased version", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-release-"));
    await fakeRepo(dir.path, "# Changelog\n\n## Unreleased\n\n");

    expect(() => release(dir.path, quiet)).toThrow(/through a PR/);
    expect(() => tagRelease(dir.path, quiet)).toThrow(/no ## \[1\.0\.0\] section/);
    git(dir.path, "switch", "-q", "-c", "topic");
    expect(() => release(dir.path, quiet)).toThrow(/nothing to release/);
    expect(() => tagRelease(dir.path, quiet)).toThrow(/tagged on main/);
    await writeFile(join(dir.path, "x"), "");
    expect(() => release(dir.path, quiet)).toThrow(/uncommitted/);
  });

  test("verify names every place that disagrees with the tag", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-release-"));
    await fakeRepo(dir.path, "# Changelog\n\n## Unreleased\n\n## [1.0.0] - 2026-12-03\n");
    const plugin = await json(dir.path, "plugin/.claude-plugin/plugin.json");
    await writeFile(join(dir.path, "plugin/.claude-plugin/plugin.json"), JSON.stringify({ ...plugin, version: "1.0.1" }));

    expect(verify(dir.path, "v1.0.0")).toEqual(["plugin/.claude-plugin/plugin.json version: 1.0.1 (expected 1.0.0)"]);
    expect(verify(dir.path, "v1.0.1")).toHaveLength(15);
  });

  test("verify names a runner pin in the game-test runner's prompt that disagrees with the tag", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-release-"));
    await fakeRepo(dir.path, "# Changelog\n\n## Unreleased\n\n## [1.0.0] - 2026-12-03\n");
    const path = join(dir.path, "plugin/agents/game-test-runner.md");
    const prompt = await readFile(path, "utf8");
    await writeFile(path, prompt.replace("x4-mod-runner@1.0.0 preflight", "x4-mod-runner@0.9.0 preflight"));

    expect(verify(dir.path, "v1.0.0")).toEqual([
      "plugin/agents/game-test-runner.md runner pin: x4-mod-runner@1.0.0, x4-mod-runner@0.9.0 (expected x4-mod-runner@1.0.0)",
    ]);
    await writeFile(path, prompt.replaceAll(/x4-mod-runner@\S+/g, "x4-mod-runner"));
    expect(verify(dir.path, "v1.0.0")).toEqual(["plugin/agents/game-test-runner.md runner pin: none (expected x4-mod-runner@1.0.0)"]);
  });
});
