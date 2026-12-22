import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { parse as parseJUnit, type TestCase, type TestSuites } from "junit2json";
import { SaxesParser } from "saxes";
import { describe, expect, test } from "vitest";
import { contentXml } from "x4-modkit/testing";
import { runner } from "./helpers.ts";
import type { FakeGameStep } from "./fake-game/script.ts";
import { LAUNCH_FAILED_TIMEOUT, LOG_HEADER, parseSummary, readSummary, setup } from "./run-setup.ts";

const MARKER = "[mymod-test]";
const HARNESS_SOURCE = join(import.meta.dirname, "../harness/x4modkit_harness");

/** A harness line as X4 writes a `debug_text` from the harness's MD. */
const harness = (time: number, text: string) => `[Scripts] ${time.toFixed(2)} *** Context:md.X4Modkit_Harness.Next_Test<inst:1a>: ${MARKER} ${text}`;

const TESTS_XML = `<?xml version="1.0" encoding="utf-8"?>
<tests marker="${MARKER}">
  <ready limit="90s"/>
  <tier name="fast" gamestart="mymod_test_start"/>
  <tier name="full" gamestart="mymod_full_start" timing="real" hold="long"/>
  <test id="board filled" cue="md.MyMod_Tests.Board" tiers="fast full">
    <limit timing="default" value="1min"/>
    <param name="min" value="3"/>
    <param name="faction" value="faction.pirate"/>
  </test>
  <test id="capture" cue="md.MyMod_Tests.Capture" tiers="fast" speed="realtime">
    <limit timing="default" value="2min"/>
  </test>
  <test id="slow" cue="md.MyMod_Tests.Slow" tiers="full"/>
</tests>
`;

/** {@link setup} plus a test extension, `mymod_tests`, in the repo. */
async function runSetup() {
  const s = await setup();
  const tests = join(s.cwd.path, "mymod_tests");
  await mkdir(join(tests, "md"), { recursive: true });
  await writeFile(join(tests, "content.xml"), contentXml({ id: "mymod_tests", dependencies: ["x4modkit_harness", "mymod"] }));
  await writeFile(join(tests, "tests.xml"), TESTS_XML);
  await writeFile(join(tests, "md", "mymod_tests.xml"), '<mdscript name="MyMod_Tests"/>\n');
  const harnessFolder = join(s.install.path, "extensions", "x4modkit_harness");
  return Object.assign(s, { tests, harnessFolder });
}

/** The grammar lines of a whole `fast` tier run with these two results. */
const fastRun = (board: string, capture: string) => [
  harness(40, "run start: 2 tests"),
  harness(41, "test board filled: start"),
  harness(42, `test board filled: ${board}`),
  harness(45, "test capture: start"),
  harness(46, `test capture: ${capture}`),
  harness(49, `run end: ${[board, capture].filter((r) => r.startsWith("PASS")).length} passed`),
];

/** Every file under `folder` with its text, for comparing a tree before and after. */
function tree(folder: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) files[relative(folder, join(entry.parentPath, entry.name))] = readFileSync(join(entry.parentPath, entry.name), "utf8");
  }
  return files;
}

/** Throws unless `xml` is well-formed. */
function parseXml(xml: string): void {
  new SaxesParser().write(xml).close();
}

describe("run --tier", () => {
  test("a passing grammar log ends normal and exits 0, judged by both the log and game-tests checks", async () => {
    await using s = await runSetup();
    const game = await s.script({}, fastRun("PASS: 3 bounties", "PASS: captured"));

    const result = await runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.stderr).not.toContain("x4-mod-runner:");
    expect(result.code).toBe(0);
    const record = join(s.archive, "mymod", "20261205-140322");
    const summary = readSummary(record);
    expect(summary).toMatchObject({
      kind: "run",
      endReason: "normal",
      tier: { name: "fast", gamestart: "mymod_test_start", timing: "default" },
      checks: { log: { check: "log", status: "pass" }, gameTests: { check: "game-tests", status: "pass" } },
    });
    expect(summary.hint).toBeUndefined();
    expect(summary.checks.gameTests.counts).toMatchObject({ unallowed: 0 });
    expect(summary.tier).not.toHaveProperty("selection");
    expect(result.stdout).toContain(record);
    expect(result.stdout).toContain("Tier: fast (gamestart mymod_test_start, timing default)");
    expect(result.stderr).toContain("  test capture: PASS: captured");
    expect(existsSync(s.harnessFolder)).toBe(false);
    expect(existsSync(s.deployed)).toBe(false);
  });

  test.each([
    [[], "run needs a tier"],
    [["--tier", "nightly"], 'No tier "nightly"'],
    [["--only", "capture"], "--only needs --tier"],
    [["--tier", "fast", "--only", "capture,nope"], 'No test "nope" in tier fast'],
    [["--tier", "fast", "--only", "slow"], 'No test "slow" in tier fast'],
  ])("refuses run %j with exit 2", async (args, message) => {
    await using s = await runSetup();
    const game = await s.script({}, fastRun("PASS: ok", "PASS: ok"));

    const result = await runner(["run", ...args], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(message);
    expect(existsSync(s.deployed)).toBe(false);
    expect(existsSync(join(s.install.path, "game.lock"))).toBe(false);
  });

  test("a partial run hands the harness its selection, covers only the selected tests and never passes as the tier's run", async () => {
    await using s = await runSetup();
    const md = join(s.harnessFolder, "md", "x4modkit_harness.xml");
    const game = await s.script({ snapshot: { md } }, [
      harness(40, "run start: 2 tests"),
      harness(41, "test board filled: start"),
      harness(42, "test board filled: PASS: 3 bounties"),
      harness(45, "test capture: SKIP: not selected"),
      harness(49, "run end: 1 passed, 0 failed, 1 skipped"),
    ]);

    const result = await runner(["run", "--tier", "fast", "--only", "board filled"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.stderr).not.toContain("x4-mod-runner:");
    expect(game.started().snapshot.md).toContain(`<set_value name="$selection" exact="['board filled']"/>`);
    expect(result.stderr).toContain("Kill limit 4min 38s, hold estimate 4min 18s of the 5min budget (1 of tier fast's 2 tests)");
    expect(result.stderr).not.toContain("Warning");
    const summary = readSummary(join(s.archive, "mymod", "20261205-140322"));
    expect(summary).toMatchObject({
      endReason: "normal",
      tier: { name: "fast", selection: ["board filled"] },
      checks: { log: { status: "pass" }, gameTests: { status: "pass" } },
    });
    expect(result.stdout).toContain("Partial run: 1 of tier fast's 2 tests (board filled). It never passes as the tier's run.");
    expect(result.code).toBe(1);
  });

  test("--only takes comma-separated ids in the tier's order, and naming every test is still a partial run", async () => {
    await using s = await runSetup();
    const game = await s.script({}, fastRun("PASS: ok", "PASS: ok"));

    const result = await runner(["run", "--tier", "fast", "--only", "capture,board filled"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(1);
    expect(readSummary(join(s.archive, "mymod", "20261205-140322")).tier.selection).toEqual(["board filled", "capture"]);
  });

  test("a hold estimate over the budget warns before launch, says the fix is the mod's, and leaves the exit code alone", async () => {
    await using s = await runSetup();
    const game = await s.script({}, fastRun("PASS: ok", "PASS: ok"));

    const result = await runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(0);
    expect(result.stderr).toContain("Kill limit 6min 41s, hold estimate 6min 21s of the 5min budget");
    expect(result.stderr).toContain(
      "Warning: the hold estimate, 6min 21s, is over the 5min budget (X4_GAME_LOCK_BUDGET). A tier is one launch and one hold: move slow tests out of it.",
    );
    expect(result.stderr).not.toContain("Warning: this run held the game lock");
  });

  test("a measured hold over the budget warns after the run and leaves the exit code alone", async () => {
    await using s = await runSetup();
    const game = await s.script({}, fastRun("PASS: ok", "FAIL: got away"));

    const result = await runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path, X4_GAME_LOCK_BUDGET: "0s" } });

    expect(result.code).toBe(1);
    expect(readSummary(join(s.archive, "mymod", "20261205-140322")).hold).toBeGreaterThan(0);
    expect(result.stderr).toMatch(
      /Warning: this run held the game lock \d+s, over the 0s budget \(X4_GAME_LOCK_BUDGET\)\. A tier is one launch and one hold: move slow tests out of it\./,
    );
  });

  test('a hold="long" tier reports both numbers and skips both warnings', async () => {
    await using s = await runSetup();
    const game = await s.script({}, [harness(40, "run start: 2 tests"), harness(41, "test board filled: SKIP: no limit for timing real"), harness(42, "test slow: SKIP: no limit for timing real"), harness(43, "run end: 0 passed")]);

    const result = await runner(["run", "--tier", "full"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path, X4_GAME_LOCK_BUDGET: "0s" } });

    expect(result.code).toBe(0);
    expect(result.stderr).toContain('Kill limit 3min 41s, hold estimate 4min 11s (hold="long": no budget)');
    expect(result.stdout).toMatch(/Held the game lock: \d+s/);
    expect(result.stderr).not.toContain("Warning");
  });

  test("a FAIL exits 1, with both reports in the record", async () => {
    await using s = await runSetup();
    const game = await s.script({}, fastRun("PASS: 3 bounties", "FAIL: the ship got away"));

    const result = await runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(1);
    const summary = readSummary(join(s.archive, "mymod", "20261205-140322"));
    expect(summary).toMatchObject({
      endReason: "normal",
      checks: { log: { status: "pass" }, gameTests: { status: "fail", counts: { unallowed: 1 } } },
    });
    expect(result.stdout).toContain("the ship got away");
  });

  test("finds a nested mod and its nested test extension with core's search, with no X4_MOD_PATH", async () => {
    await using s = await runSetup();
    const mod = join(s.cwd.path, "patch", "mymod");
    const tests = join(s.cwd.path, "checks", "mymod_tests");
    await mkdir(join(s.cwd.path, "patch"));
    await mkdir(join(s.cwd.path, "checks"));
    await rename(s.mod, mod);
    await rename(s.tests, tests);
    const { X4_MOD_PATH: _, ...env } = s.env;
    const game = await s.script({}, fastRun("PASS: ok", "PASS: ok"));

    const result = await runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.stderr).not.toContain("x4-mod-runner:");
    expect(result.code).toBe(0);
    expect(result.stderr).toContain(`${mod} to ${s.deployed}`);
    expect(result.stderr).toContain(`${tests} to ${join(s.install.path, "extensions", "mymod_tests")}`);
  });

  test("a log failure fails a run whose tests passed", async () => {
    await using s = await runSetup();
    const game = await s.script({}, [...fastRun("PASS: ok", "PASS: ok"), "[=ERROR=] 50.00 Error in MD cue md.MyMod.Setup: something"]);

    const result = await runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(1);
    expect(readSummary(join(s.archive, "mymod", "20261205-140322")).checks).toMatchObject({ log: { status: "fail" }, gameTests: { status: "pass" } });
  });

  test("the log check judges only the mod and its test extension: another layer's error is info and passes", async () => {
    await using s = await runSetup();
    const dlcError = "[=ERROR=] 50.00 No matching node for path '/a' in patch file 'extensions\\ego_dlc_split\\md\\x.xml'. Skipping node.";
    const game = await s.script({}, [...fastRun("PASS: ok", "PASS: ok"), dlcError]);

    const result = await runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(0);
    expect(readSummary(join(s.archive, "mymod", "20261205-140322")).checks.log).toMatchObject({
      status: "pass",
      findings: [{ verdict: "info", why: "not-judged-layer", subject: { kind: "log", line: { layer: "ego_dlc_split" } } }],
    });
  });

  test("--judge adds a layer of the mod's stack to the judged layers: its error is owned, judged and fails the run", async () => {
    await using s = await runSetup();
    const dlcError = "[=ERROR=] 50.00 No matching node for path '/a' in patch file 'extensions\\ego_dlc_split\\md\\x.xml'. Skipping node.";
    const game = await s.script({}, [...fastRun("PASS: ok", "PASS: ok"), dlcError]);

    const result = await runner(["run", "--tier", "fast", "--judge", "ego_dlc_split"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(1);
    expect(readSummary(join(s.archive, "mymod", "20261205-140322")).checks.log).toMatchObject({
      status: "fail",
      findings: [{ verdict: "unallowed", subject: { kind: "log", line: { layer: "ego_dlc_split" } } }],
    });
  });

  test("--judge refuses a content id outside the mod's stack before launching, so its lines would never be owned", async () => {
    await using s = await runSetup();
    const game = await s.script({}, fastRun("PASS: ok", "PASS: ok"));

    const result = await runner(["run", "--tier", "fast", "--judge", "ego_dlc_split,playthrough_mod"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain("--judge playthrough_mod: not a layer of the mod's stack");
    expect(existsSync(s.archive)).toBe(false);
  });

  test("the test extension's error line is still judged, and a line no layer owns is info unowned", async () => {
    await using s = await runSetup();
    const game = await s.script({}, [
      ...fastRun("PASS: ok", "PASS: ok"),
      "[=ERROR=] 50.00 Error in MD cue md.MyMod_Tests.Board: boom",
      "[=ERROR=] 50.00 CheckGzipHeader() failed",
    ]);

    const result = await runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(1);
    const log = readSummary(join(s.archive, "mymod", "20261205-140322")).checks.log;
    expect(log).toMatchObject({ status: "fail", counts: { unallowed: 1 } });
    expect(log.findings.map((f: any) => [f.verdict, f.why, f.subject.line.layer])).toEqual([
      ["unallowed", undefined, "mymod_tests"],
      ["info", "unowned", undefined],
    ]);
  });

  test("engine noise no layer owns leaves a passing run passing, and an allowlist entry that only matches it is unused", async () => {
    await using s = await runSetup();
    await writeFile(join(s.cwd.path, "x4-allowlist.json"), JSON.stringify({ entries: [{ log: { match: "CheckGzipHeader", example: "CheckGzipHeader() not a gzip source buffer" }, reason: "engine noise" }] }));
    const game = await s.script({}, [
      ...fastRun("PASS: ok", "PASS: ok"),
      "[=ERROR=] 50.00 CheckGzipHeader() not a gzip source buffer",
      "[=ERROR=] 50.00 Ware Ice in sector Cluster_01_Sector001_macro will cause integer overflows",
    ]);

    const result = await runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(0);
    const log = readSummary(join(s.archive, "mymod", "20261205-140322")).checks.log;
    expect(log).toMatchObject({ status: "pass", counts: { unallowed: 0, allowed: 0, unused: 1 } });
    expect(log.findings.map((f: any) => [f.verdict, f.why, f.subject.line.layer])).toEqual([
      ["info", "unowned", undefined],
      ["info", "unowned", undefined],
    ]);
  });

  test("a game that hangs past the kill limit is killed, ends timeout and exits 1", async () => {
    await using s = await runSetup();
    const game = await s.script({ steps: [{ log: LOG_HEADER }, { log: harness(40, "run start: 2 tests") }, { log: harness(41, "test board filled: start") }, { hang: true }] });
    const env = { ...s.env, X4_FAKE_GAME_SCRIPT: game.path, X4_MOD_RUNNER_TIMINGS: JSON.stringify({ poll: 50, killLimit: 1500 }) };

    const result = await runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env });

    expect(result.code).toBe(1);
    expect(() => process.kill(game.started().pid, 0)).toThrow();
    const summary = readSummary(join(s.archive, "mymod", "20261205-140322"));
    expect(summary).toMatchObject({ endReason: "timeout", checks: { gameTests: { status: "fail" } } });
    expect(summary.hint).toBeUndefined();
    expect(Date.parse(summary.ended) - Date.parse(summary.started)).toBeGreaterThanOrEqual(1500);
    expect(existsSync(s.harnessFolder)).toBe(false);
    expect(existsSync(join(s.install.path, "game.lock"))).toBe(false);
  });

  /** Runs `fast` with these steps after the log's header and fast timings; returns the result and the record's summary. */
  async function endedRun(s: Awaited<ReturnType<typeof runSetup>>, steps: FakeGameStep[], timings: object = {}, args: string[] = []) {
    const game = await s.script({ steps: [{ log: LOG_HEADER }, ...steps] });
    const env = { ...s.env, X4_FAKE_GAME_SCRIPT: game.path, X4_MOD_RUNNER_TIMINGS: JSON.stringify({ poll: 50, killLimit: 8000, ...timings }) };
    const result = await runner(["run", "--tier", "fast", ...args], { cwd: s.cwd.path, env });
    const [runId] = readdirSync(join(s.archive, "mymod"));
    return { game, result, summary: readSummary(join(s.archive, "mymod", runId!)) };
  }

  /** Asserts the run's deploy is gone and its lock let go, and the game is no longer running. */
  function expectCleanedUp(s: Awaited<ReturnType<typeof runSetup>>, pid?: number) {
    if (pid !== undefined) expect(() => process.kill(pid, 0)).toThrow();
    expect(existsSync(s.deployed)).toBe(false);
    expect(existsSync(s.harnessFolder)).toBe(false);
    expect(existsSync(join(s.install.path, "game.lock"))).toBe(false);
  }

  test.each([
    ["player-died", "[General] 50.00 Game Over - Player has died"],
    ["restarted", "[Init   ] 50.00 Starting new game using gamestart 'mymod_test_start' in 8.00 (590967)"],
  ])("ends %s and kills the game, exit 1, with no hint", async (endReason, line) => {
    await using s = await runSetup();
    const steps = [
      { log: "[Init   ] 0.00 Starting new game using gamestart 'mymod_test_start' in 8.00 (590967)" },
      { log: harness(40, "run start: 2 tests") },
      { log: harness(41, "test board filled: start") },
      { log: line },
      { hang: true as const },
    ];

    const { game, result, summary } = await endedRun(s, steps);

    expect(result.code).toBe(1);
    expect(summary.endReason).toBe(endReason);
    expect(summary.hint).toBeUndefined();
    expect(result.stdout).toContain(`End reason: ${endReason}\n`);
    expectCleanedUp(s, game.started().pid);
  });

  test.each([
    ["player-died", "[General] 50.00 Game Over - Player has died"],
    ["restarted", "[Init   ] 50.00 Starting new game using gamestart 'mymod_test_start' in 8.00 (590967)"],
  ])("--junit and --markdown fail the end reason %s, with no hint", async (endReason, line) => {
    await using s = await runSetup();
    const steps = [
      { log: "[Init   ] 0.00 Starting new game using gamestart 'mymod_test_start' in 8.00 (590967)" },
      { log: harness(40, "run start: 2 tests") },
      { log: line },
      { hang: true as const },
    ];

    const { result } = await endedRun(s, steps, {}, ["--junit", "junit.xml", "--markdown", "game.md"]);

    expect(result.code).toBe(1);
    const parsed = (await parseJUnit(readFileSync(join(s.cwd.path, "junit.xml"), "utf8"))) as TestSuites;
    const run = parsed.testsuite!.find((suite) => suite.name === "run")!;
    const failure = run.testcase!.find((c: TestCase) => c.name === "end reason")!.failure![0]!;
    expect(failure.message).toBe(endReason);
    expect(failure.inner).toBe(endReason);
    const text = readFileSync(join(s.cwd.path, "game.md"), "utf8");
    expect(text).toMatch(/^### .*FAILED/);
    expect(text).toContain(`End reason: **${endReason}**\n`);
  });

  test("a game that quits before the run's end ends exited-early with the Steam hint, exit 1", async () => {
    await using s = await runSetup();

    const { result, summary } = await endedRun(s, [{ log: harness(40, "run start: 2 tests") }, { log: harness(41, "test board filled: start") }, { exit: 0 }]);

    expect(result.code).toBe(1);
    expect(summary).toMatchObject({ endReason: "exited-early", hint: expect.stringContaining("hands the launch to Steam"), checks: { log: { status: "pass" } } });
    expect(result.stdout).toContain("End reason: exited-early. ");
    expect(result.stdout).toContain("X4_PROFILE_ROOT is wrong");
    expectCleanedUp(s);
  });

  test("a game that quits without writing a log ends exited-early with the Steam hint, exit 2", async () => {
    await using s = await runSetup();
    const game = await s.script({ steps: [{ exit: 0 }] });

    const result = await runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(2);
    const [runId] = readdirSync(join(s.archive, "mymod"));
    const summary = readSummary(join(s.archive, "mymod", runId!));
    expect(summary).toMatchObject({ endReason: "exited-early", hint: expect.stringContaining("hands the launch to Steam"), checks: { log: { status: "not-checked" } } });
    expect(result.stdout).toContain("hands the launch to Steam");
    expectCleanedUp(s);
  });

  test("a game that writes no log in time is killed and ends launch-failed with the Steam hint, exit 2", { timeout: LAUNCH_FAILED_TIMEOUT }, async () => {
    await using s = await runSetup();

    const { result, start, limit } = await s.launchFailedRun(["run", "--tier", "fast"]);

    expect(result.code).toBe(2);
    const [runId] = readdirSync(join(s.archive, "mymod"));
    const summary = readSummary(join(s.archive, "mymod", runId!));
    expect(summary).toMatchObject({ endReason: "launch-failed", hint: expect.stringContaining("hands the launch to Steam") });
    expect(Date.parse(summary.ended) - Date.parse(summary.started)).toBeGreaterThanOrEqual(limit);
    expect(result.stdout).toContain("X4_PROFILE_ROOT is wrong");
    expectCleanedUp(s, start.pid);
  });

  test("a game that doesn't quit after the run's end is killed after the grace, and the run still ends normal", async () => {
    await using s = await runSetup();

    const { game, result, summary } = await endedRun(s, [...fastRun("PASS: ok", "PASS: ok").map((log) => ({ log })), { hang: true }], { quitGrace: 500 });

    expect(result.code).toBe(0);
    expect(summary.endReason).toBe("normal");
    expect(summary.hint).toBeUndefined();
    expect(Date.parse(summary.ended) - Date.parse(summary.started)).toBeGreaterThanOrEqual(500);
    expect(result.stderr).toContain("didn't quit within 0.5 s of the run's end");
    expectCleanedUp(s, game.started().pid);
  });

  test("generates the run parameters and the gamestart line into the deployed harness only: well-formed, with no comments", async () => {
    await using s = await runSetup();
    const md = join(s.harnessFolder, "md", "x4modkit_harness.xml");
    const lua = join(s.harnessFolder, "ui", "x4modkit_harness.lua");
    const game = await s.script(
      { snapshot: { md, lua, content: join(s.harnessFolder, "content.xml"), harness: s.harnessFolder } },
      fastRun("PASS: ok", "PASS: ok"),
    );
    const modBefore = tree(s.mod);
    const testsBefore = tree(s.tests);
    const sourceBefore = tree(HARNESS_SOURCE);

    const result = await runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(0);
    const { snapshot } = game.started();
    expect(snapshot.harness).toEqual([".x4modkit-deploy", "content.xml", "md", "ui", "ui.xml"]);
    expect(snapshot.content).toContain('enabled="0"');
    const deployedMd = snapshot.md as string;
    expect(() => parseXml(deployedMd)).not.toThrow();
    expect(deployedMd).not.toContain("<!--");
    expect(deployedMd).toContain('<mdscript name="X4Modkit_Harness"');
    const run = /<cue name="Run"[^>]*>[\s\S]*?<\/cue>/.exec(deployedMd)![0];
    expect(run.split("\n").map((l) => l.trim())).toEqual([
      '<cue name="Run" namespace="this">',
      "<actions>",
      `<set_value name="$tier" exact="'fast'"/>`,
      `<set_value name="$gamestart" exact="'mymod_test_start'"/>`,
      `<set_value name="$timing" exact="'default'"/>`,
      `<set_value name="$marker" exact="'[mymod-test]'"/>`,
      `<set_value name="$readylimit" exact="90s"/>`,
      `<set_value name="$readylimittext" exact="'1min 30s'"/>`,
      `<set_value name="$selection" exact="['board filled', 'capture']"/>`,
      `<set_value name="$tests" exact="[` +
        `table[$id = 'board filled', $cuename = 'md.MyMod_Tests.Board', $cue = md.MyMod_Tests.Board, $speed = 'seta', $limit = 60s, $limittext = '1min', ` +
        `$param = table[$id = 'board filled', $min = 3, $faction = faction.pirate]], ` +
        `table[$id = 'capture', $cuename = 'md.MyMod_Tests.Capture', $cue = md.MyMod_Tests.Capture, $speed = 'realtime', $limit = 120s, $limittext = '2min', ` +
        `$param = table[$id = 'capture']]` +
        `]"/>`,
      "</actions>",
      "</cue>",
    ]);
    const deployedLua = snapshot.lua as string;
    expect(deployedLua).toMatch(/^local gamestart = "mymod_test_start"$/m);
    expect(deployedLua).not.toContain("--");
    expect(tree(s.mod)).toEqual(modBefore);
    expect(tree(s.tests)).toEqual(testsBefore);
    expect(tree(HARNESS_SOURCE)).toEqual(sourceBefore);
  });

  test("a tier's test with no limit for its timing goes to the harness with a null limit", async () => {
    await using s = await runSetup();
    const md = join(s.harnessFolder, "md", "x4modkit_harness.xml");
    const game = await s.script({ snapshot: { md } }, [harness(40, "run start: 2 tests"), harness(41, "test board filled: SKIP: no limit for timing real"), harness(42, "test slow: SKIP: no limit for timing real"), harness(43, "run end: 0 passed")]);

    const result = await runner(["run", "--tier", "full"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(0);
    const deployedMd = game.started().snapshot.md as string;
    expect(deployedMd).toContain(`<set_value name="$timing" exact="'real'"/>`);
    expect(deployedMd).toContain(`$cue = md.MyMod_Tests.Slow, $speed = 'seta', $limit = null, $limittext = null,`);
    expect(readSummary(join(s.archive, "mymod", "20261205-140322")).tier).toEqual({ name: "full", gamestart: "mymod_full_start", timing: "real" });
  });
});

describe("run --json", () => {
  test.each([
    ["passing", fastRun("PASS: ok", "PASS: ok"), 0, { endReason: "normal", checks: { gameTests: { status: "pass" } } }],
    ["failing", fastRun("PASS: ok", "FAIL: the ship got away"), 1, { endReason: "normal", checks: { gameTests: { status: "fail" } } }],
    ["couldn't run (no log)", undefined, 2, { endReason: "exited-early", hint: expect.stringContaining("hands the launch to Steam"), checks: { log: { status: "not-checked" }, gameTests: { status: "not-checked" } } }],
  ])("prints the record's summary, valid against its schema, and the record's folder on stderr, for a %s run", async (_, lines, code, expected) => {
    await using s = await runSetup();
    const game = lines ? await s.script({}, lines) : await s.script({ steps: [] });

    const result = await runner(["run", "--tier", "fast", "--json"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(code);
    const summary = parseSummary(result.stdout);
    expect(summary).toMatchObject({ kind: "run", ...expected });
    const [runId] = readdirSync(join(s.archive, "mymod"));
    expect(summary).toEqual(readSummary(join(s.archive, "mymod", runId!)));
    expect(result.stderr).toContain(`Run record: ${join(s.archive, "mymod", runId!)}\n`);
  });

  test("prints nothing on stdout when the run can't start, saying why on stderr", async () => {
    await using s = await runSetup();
    const game = await s.script({}, fastRun("PASS: ok", "PASS: ok"));

    const result = await runner(["run", "--tier", "nightly", "--json"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain('No tier "nightly"');
  });
});

describe("run --junit", () => {
  test("writes one test case per game test, FAIL as a failure and SKIP as skipped, plus the unallowed log lines", async () => {
    await using s = await runSetup();
    const game = await s.script({}, [
      harness(40, "run start: 2 tests"),
      harness(41, "test board filled: start"),
      harness(41.5, "test board filled: info: 2 pirates spawned"),
      harness(42, "test board filled: SKIP: no bounty board <here> & now"),
      harness(45, "test capture: start"),
      harness(46, "test capture: FAIL: the ship got away"),
      harness(49, "run end: 0 passed, 1 failed, 1 skipped"),
      "[=ERROR=] 50.00 Error in MD cue md.MyMod.Setup: something",
    ]);
    const junit = join(s.cwd.path, "reports", "game", "junit.xml");

    const result = await runner(["run", "--tier", "fast", "--junit", junit], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(1);
    const parsed = (await parseJUnit(readFileSync(junit, "utf8"))) as TestSuites;
    const [games, run] = parsed.testsuite!;
    expect(games).toMatchObject({ name: "game-tests", tests: 2, failures: 1, skipped: 1, errors: 0 });
    expect(games!.testcase).toEqual([
      expect.objectContaining({ name: "board filled", skipped: [{ message: "no bounty board <here> & now" }], "system-out": [expect.stringContaining("2 pirates spawned")] }),
      expect.objectContaining({ name: "capture", failure: [expect.objectContaining({ message: "the ship got away" })] }),
    ]);
    expect(run).toMatchObject({ name: "run", failures: 1 });
    const log = run!.testcase!.find((c: TestCase) => c.name === "log")!;
    expect(log.failure![0]!.inner).toContain("Error in MD cue md.MyMod.Setup: something");
    expect(run!.testcase!.find((c: TestCase) => c.name === "end reason")).not.toHaveProperty("failure");
  });

  test("fails a test that never reported, the end reason and the harness's missing run end on a run killed past its kill limit", async () => {
    await using s = await runSetup();
    const game = await s.script({ steps: [{ log: LOG_HEADER }, { log: harness(40, "run start: 2 tests") }, { log: harness(41, "test board filled: start") }, { hang: true }] });
    const env = { ...s.env, X4_FAKE_GAME_SCRIPT: game.path, X4_MOD_RUNNER_TIMINGS: JSON.stringify({ poll: 50, killLimit: 1000 }) };

    const result = await runner(["run", "--tier", "fast", "--junit", "junit.xml"], { cwd: s.cwd.path, env });

    expect(result.code).toBe(1);
    const parsed = (await parseJUnit(readFileSync(join(s.cwd.path, "junit.xml"), "utf8"))) as TestSuites;
    const [games, run] = parsed.testsuite!;
    expect(games!.testcase).toEqual([expect.objectContaining({ name: "board filled", failure: [expect.objectContaining({ message: "started and never reported a test result" })] })]);
    const byName = Object.fromEntries(run!.testcase!.map((c: TestCase) => [c.name, c]));
    expect(byName["end reason"]!.failure![0]!.message).toBe("timeout");
    expect(byName.harness!.failure![0]!.message).toContain("no run end line");
    expect(byName.harness!.failure![0]!.message).toContain("0 of 2 announced test results");
  });

  test("makes a check that couldn't run an error", async () => {
    await using s = await runSetup();
    const game = await s.script({ steps: [] });

    const result = await runner(["run", "--tier", "fast", "--junit", "junit.xml"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(2);
    const parsed = (await parseJUnit(readFileSync(join(s.cwd.path, "junit.xml"), "utf8"))) as TestSuites;
    expect(parsed).toMatchObject({ errors: 2 });
    const run = parsed.testsuite!.find((suite) => suite.name === "run")!;
    expect(run.testcase!.find((c: TestCase) => c.name === "log")!.error![0]!.message).toBe("log check not checked");
    const endReason = run.testcase!.find((c: TestCase) => c.name === "end reason")!.failure![0]!;
    expect(endReason.message).toBe("exited-early");
    expect(endReason.inner).toContain("hands the launch to Steam");
  });
});

describe("run --markdown", () => {
  test("shows the result, the end reason, the failed tests with their details and the unallowed log lines", async () => {
    await using s = await runSetup();
    const game = await s.script({}, [
      harness(40, "run start: 2 tests"),
      harness(41, "test board filled: start"),
      harness(42, "test board filled: PASS: 3 bounties"),
      harness(45, "test capture: start"),
      harness(45.5, "test capture: info: victim hull 12% | owner none"),
      harness(46, "test capture: FAIL: limit 2min passed"),
      harness(49, "run end: 1 passed, 1 failed, 0 skipped"),
      "[=ERROR=] 50.00 Error in MD cue md.MyMod.Setup: something",
    ]);
    const markdown = join(s.cwd.path, "reports", "game.md");

    const result = await runner(["run", "--tier", "fast", "--markdown", "reports/game.md"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(1);
    const text = readFileSync(markdown, "utf8");
    expect(text).toMatch(/^### .*FAILED/);
    expect(text).toContain("End reason: **normal**");
    const failed = text.slice(text.indexOf("Failed tests"));
    expect(failed).toContain("`capture`");
    expect(failed).toContain("limit 2min passed");
    expect(failed).toContain("victim hull 12% | owner none");
    expect(failed).not.toContain("`board filled`");
    expect(text.slice(text.indexOf("Unallowed log lines"))).toContain("[=ERROR=] 50.00 Error in MD cue md.MyMod.Setup: something");
  });

  test("a passing run says it passed, with no failed tests or log lines", async () => {
    await using s = await runSetup();
    const game = await s.script({}, fastRun("PASS: 3 bounties", "PASS: captured"));

    const result = await runner(["run", "--tier", "fast", "--markdown", "game.md"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(0);
    const text = readFileSync(join(s.cwd.path, "game.md"), "utf8");
    expect(text).toMatch(/^### .*passed/);
    expect(text).toContain("| `capture` | PASS | captured |");
    expect(text).not.toContain("Failed tests");
    expect(text).not.toContain("Unallowed log lines");
  });

  test("a partial run whose tests passed says so, never that the tier passed", async () => {
    await using s = await runSetup();
    const game = await s.script({}, [
      harness(40, "run start: 2 tests"),
      harness(41, "test board filled: start"),
      harness(42, "test board filled: PASS: 3 bounties"),
      harness(45, "test capture: SKIP: not selected"),
      harness(49, "run end: 1 passed, 0 failed, 1 skipped"),
    ]);

    const result = await runner(["run", "--tier", "fast", "--only", "board filled", "--markdown", "game.md"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(1);
    const text = readFileSync(join(s.cwd.path, "game.md"), "utf8");
    expect(text).toMatch(/^### Game tests: selected tests passed \(partial run/);
    expect(text).toContain("Partial run of `board filled`: it never passes as the tier's run.");
    expect(text).not.toContain("FAILED");
  });

  test("a run that couldn't launch says so, with the end reason's hint", async () => {
    await using s = await runSetup();
    const game = await s.script({ steps: [{ hang: true }] });
    const env = { ...s.env, X4_FAKE_GAME_SCRIPT: game.path, X4_MOD_RUNNER_TIMINGS: JSON.stringify({ poll: 50, launchLog: 500 }) };

    const result = await runner(["run", "--tier", "fast", "--markdown", "game.md"], { cwd: s.cwd.path, env });

    expect(result.code).toBe(2);
    const text = readFileSync(join(s.cwd.path, "game.md"), "utf8");
    expect(text).toMatch(/^### .*couldn't run/);
    expect(text).toContain("End reason: **launch-failed**");
    expect(text).toContain("hands the launch to Steam");
  });
});
