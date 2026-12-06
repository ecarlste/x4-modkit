// x4-mod-runner as a mod repo, CI or the game-test runner subagent calls it. Replayed against
// later releases; assert only contract: commands and flags, exit codes, published schemas.
import { mkdir, mkdtempDisposable, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { fakeInstall } from "x4-modkit/testing";
import { runnerCli } from "./helpers.ts";

const require = createRequire(import.meta.url);

async function repo() {
  const dir = await mkdtempDisposable(join(tmpdir(), "x4-contract-runner-"));
  await mkdir(join(dir.path, ".git"));
  return dir;
}

describe("contract: x4-mod-runner CLI", () => {
  test("--help names every 1.x command and flag, and exits 0", async () => {
    await using cwd = await repo();
    const result = runnerCli(["--help"], { cwd: cwd.path });

    expect(result.status).toBe(0);
    for (const word of ["preflight", "run", "manual", "attach", "clean", "lock"]) expect(result.stdout).toMatch(new RegExp(`^\\s+${word}\\b`, "m"));
    for (const flag of ["--tier", "--only", "--json", "--junit", "--markdown", "--result", "--note"]) expect(result.stdout).toContain(flag);
  });

  test("an unknown command or flag, or missing config, exits 2: couldn't run", async () => {
    await using cwd = await repo();
    expect(runnerCli(["no-such-command"], { cwd: cwd.path }).status).toBe(2);
    expect(runnerCli(["preflight", "--no-such-flag"], { cwd: cwd.path }).status).toBe(2);
    expect(runnerCli(["preflight"], { cwd: cwd.path }).status).toBe(2); // no X4_PATH
    expect(runnerCli(["run"], { cwd: cwd.path }).status).toBe(2); // no --tier
  });

  test("lock reads an install's game lock and exits 0", async () => {
    await using cwd = await repo();
    await using install = await fakeInstall();
    const result = runnerCli(["lock"], { cwd: cwd.path, env: { X4_PATH: install.path } });

    expect(result.status).toBe(0);
  });

  test("the run summary and tests.xml schemas are published by their package paths", async () => {
    const summary = JSON.parse(await readFile(require.resolve("x4-mod-runner/schemas/run-summary.schema.json"), "utf8"));
    expect(summary).toMatchObject({ type: "object", properties: { schemaVersion: {}, runId: {}, endReason: {}, checks: {} } });
    const xsd = await readFile(require.resolve("x4-mod-runner/schemas/tests.xsd"), "utf8");
    expect(xsd).toContain('<xs:element name="tests">');
  });
});
