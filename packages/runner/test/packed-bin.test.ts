import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { fakeInstall } from "x4-modkit/testing";
import { npm, packWorkspaces } from "../../../scripts/pack.ts";
import { addFakeGame, baseEnv, ownFakeGameOnly, tempDir } from "./helpers.ts";

const repoRoot = join(import.meta.dirname, "../../..");

// Smoke test of the published shape: pack core and the runner (which builds them), install the
// tarballs into a bare project, and run the bin the way `npx -y x4-mod-runner` would. Catches a
// broken `bin`, `files` or ESM output.
test("the packed tarball's bin runs preflight", { timeout: 180_000 }, async () => {
  await using install = await fakeInstall();
  await addFakeGame(install.path, "X4_nonsteam.exe");
  await using tmp = await tempDir();
  const packs = join(tmp.path, "packs");
  const consumer = join(tmp.path, "consumer");
  const profileRoot = join(tmp.path, "profiles");
  await mkdir(packs);
  await mkdir(profileRoot);
  await mkdir(join(consumer, ".git"), { recursive: true });

  const tarballs = await packWorkspaces(repoRoot, packs, ["x4-modkit", "x4-mod-runner"]);
  await writeFile(join(consumer, "package.json"), JSON.stringify({ private: true }));
  npm(consumer, ["install", "--no-audit", "--no-fund", "--prefer-offline", ...tarballs]);

  const result = spawnSync("npx", ["-y", "x4-mod-runner", "preflight"], {
    cwd: consumer,
    env: { ...baseEnv(tmp.path), npm_config_cache: process.env.npm_config_cache ?? join(tmp.path, ".npm"),
      // npm prints a notice on stderr when a newer npm is out, which says nothing about the runner.
      npm_config_update_notifier: "false",
      X4_PATH: install.path, X4_PROFILE_ROOT: profileRoot, ...ownFakeGameOnly({ X4_PATH: install.path }) },
    encoding: "utf8",
    shell: process.platform === "win32",
  });

  expect(result.stderr).toBe("");
  expect(result.status).toBe(0);
  expect(result.stdout).toContain("Game version:    8.00 (version.dat 800)");
  expect(result.stdout).toContain("Preflight passed");

  // The harness extension ships, deployed from the package by run --tier.
  expect(await readFile(join(consumer, "node_modules/x4-mod-runner/harness/x4modkit_harness/md/x4modkit_harness.xml"), "utf8")).toContain('name="X4Modkit_Harness"');

  // The tests.xml schema ships for mod repos to point at, and resolves by its package path.
  const resolved = spawnSync(process.execPath, ["-p", `require.resolve("x4-mod-runner/schemas/tests.xsd")`], { cwd: consumer, encoding: "utf8" });
  expect(resolved.stderr).toBe("");
  expect(await readFile(resolved.stdout.trim(), "utf8")).toBe(await readFile(join(repoRoot, "packages/runner/schemas/tests.xsd"), "utf8"));
});
