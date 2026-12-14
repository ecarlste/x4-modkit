// The real-game project's fixture and what a run of it must show, shared by run.real-game.test.ts (on a real launchable
// install) and fixture.test.ts (on the fake game, in `npm test`).
import { cpSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "vitest";
import type { CliResult } from "../helpers.ts";
import { repo } from "../helpers.ts";
import { readSummary } from "../run-setup.ts";

/** The fixture repo: a tiny mod in `mod/` and its tiny test extension. */
const FIXTURE = join(import.meta.dirname, "fixture");

/** The fixture's tier: every test of the test extension. */
export const TIER = "smoke";

/** The fixture's `tests.xml` marker. */
export const MARKER = "[x4modkit-realgame]";

/** The game lock's own entries in the install. */
const LOCK_ENTRIES = new Set(["game.lock", "game.queue"]);

/** Each fixture test's result, by id. */
const EXPECTED_RESULTS = { passes: "PASS", "no-limit": "SKIP", fails: "FAIL", skips: "SKIP" };

/** The fixture copied into a temp folder holding `.git`, so the runner finds its test extension and nothing else. */
export async function fixtureRepo() {
  const dir = await repo();
  cpSync(FIXTURE, dir.path, { recursive: true });
  return Object.assign(dir, { mod: join(dir.path, "mod") });
}

/**
 * What a run may not change in an install: its top-level entries, the folders
 * in `extensions/` and each one's `content.xml`. A leftover deploy, manifest,
 * stash or a stashed folder not put back shows up here. The game lock's
 * `game.lock` and `game.queue/` are left out: the lock protocol keeps its
 * queue folder, and other repos sharing the install take the lock any time.
 */
export function installSnapshot(install: string): Record<string, string> {
  const snapshot: Record<string, string> = {};
  for (const entry of readdirSync(install, { withFileTypes: true })) {
    if (!LOCK_ENTRIES.has(entry.name)) snapshot[entry.name] = entry.isDirectory() ? "folder" : "file";
  }
  const extensions = join(install, "extensions");
  if (existsSync(extensions)) {
    for (const entry of readdirSync(extensions, { withFileTypes: true })) {
      const content = join(extensions, entry.name, "content.xml");
      snapshot[`extensions/${entry.name}`] = entry.isDirectory() && existsSync(content) ? readFileSync(content, "utf8") : "no content.xml";
    }
  }
  return snapshot;
}

/**
 * Asserts a run of the fixture's tier: a normal end, exit 1 for its one FAIL,
 * each test's expected result with nothing else unallowed, the `Info` line,
 * and the install left exactly as `before`.
 */
export function expectRealGameRun(result: CliResult, install: string, before: Record<string, string>): void {
  expect(result.stderr).not.toContain("x4-mod-runner:");
  const record = /^Run record: (.+)$/m.exec(result.stdout)?.[1];
  expect(record, `no run record in the output:\n${result.stdout}\n${result.stderr}`).toBeDefined();
  const summary = readSummary(record!.trim());
  expect(summary).toMatchObject({ kind: "run", endReason: "normal", tier: { name: TIER } });

  const gameTests = summary.checks.gameTests;
  const results = Object.fromEntries(
    gameTests.findings
      .filter((f: any) => f.subject.kind === "test" && f.subject.result !== undefined)
      .map((f: any) => [f.subject.id, f.subject.result]),
  );
  expect(results).toEqual(EXPECTED_RESULTS);
  expect(gameTests.counts.unallowed).toBe(1);
  expect(gameTests.findings).toContainEqual(
    expect.objectContaining({ why: "test-info", subject: expect.objectContaining({ id: "fails", detail: "failing on purpose" }) }),
  );
  expect(result.code).toBe(1);

  expect(installSnapshot(install)).toEqual(before);
}
