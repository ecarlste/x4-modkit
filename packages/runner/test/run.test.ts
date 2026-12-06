import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { SaxesParser } from "saxes";
import { describe, expect, test } from "vitest";
import { contentXml } from "x4-modkit/testing";
import { runner } from "./helpers.ts";
import type { FakeGameStep } from "./fake-game/script.ts";
import { LOG_HEADER, readSummary, setup } from "./run-setup.ts";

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

    const result = runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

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

    const result = runner(["run", ...args], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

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

    const result = runner(["run", "--tier", "fast", "--only", "board filled"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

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

    const result = runner(["run", "--tier", "fast", "--only", "capture,board filled"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(1);
    expect(readSummary(join(s.archive, "mymod", "20261205-140322")).tier.selection).toEqual(["board filled", "capture"]);
  });

  test("a hold estimate over the budget warns before launch, says the fix is the mod's, and leaves the exit code alone", async () => {
    await using s = await runSetup();
    const game = await s.script({}, fastRun("PASS: ok", "PASS: ok"));

    const result = runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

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

    const result = runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path, X4_GAME_LOCK_BUDGET: "0s" } });

    expect(result.code).toBe(1);
    expect(readSummary(join(s.archive, "mymod", "20261205-140322")).hold).toBeGreaterThan(0);
    expect(result.stderr).toMatch(
      /Warning: this run held the game lock \d+s, over the 0s budget \(X4_GAME_LOCK_BUDGET\)\. A tier is one launch and one hold: move slow tests out of it\./,
    );
  });

  test('a hold="long" tier reports both numbers and skips both warnings', async () => {
    await using s = await runSetup();
    const game = await s.script({}, [harness(40, "run start: 2 tests"), harness(41, "test board filled: SKIP: no limit for timing real"), harness(42, "test slow: SKIP: no limit for timing real"), harness(43, "run end: 0 passed")]);

    const result = runner(["run", "--tier", "full"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path, X4_GAME_LOCK_BUDGET: "0s" } });

    expect(result.code).toBe(0);
    expect(result.stderr).toContain('Kill limit 3min 41s, hold estimate 4min 11s (hold="long": no budget)');
    expect(result.stdout).toMatch(/Held the game lock: \d+s/);
    expect(result.stderr).not.toContain("Warning");
  });

  test("a FAIL exits 1, with both reports in the record", async () => {
    await using s = await runSetup();
    const game = await s.script({}, fastRun("PASS: 3 bounties", "FAIL: the ship got away"));

    const result = runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(1);
    const summary = readSummary(join(s.archive, "mymod", "20261205-140322"));
    expect(summary).toMatchObject({
      endReason: "normal",
      checks: { log: { status: "pass" }, gameTests: { status: "fail", counts: { unallowed: 1 } } },
    });
    expect(result.stdout).toContain("the ship got away");
  });

  test("a log failure fails a run whose tests passed", async () => {
    await using s = await runSetup();
    const game = await s.script({}, [...fastRun("PASS: ok", "PASS: ok"), "[=ERROR=] 50.00 Error in MD cue md.MyMod.Setup: something"]);

    const result = runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(1);
    expect(readSummary(join(s.archive, "mymod", "20261205-140322")).checks).toMatchObject({ log: { status: "fail" }, gameTests: { status: "pass" } });
  });

  test("a game that hangs past the kill limit is killed, ends timeout and exits 1", async () => {
    await using s = await runSetup();
    const game = await s.script({ steps: [{ log: LOG_HEADER }, { log: harness(40, "run start: 2 tests") }, { log: harness(41, "test board filled: start") }, { hang: true }] });
    const env = { ...s.env, X4_FAKE_GAME_SCRIPT: game.path, X4_MOD_RUNNER_TIMINGS: JSON.stringify({ poll: 50, killLimit: 1500 }) };

    const result = runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env });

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
  async function endedRun(s: Awaited<ReturnType<typeof runSetup>>, steps: FakeGameStep[], timings: object = {}) {
    const game = await s.script({ steps: [{ log: LOG_HEADER }, ...steps] });
    const env = { ...s.env, X4_FAKE_GAME_SCRIPT: game.path, X4_MOD_RUNNER_TIMINGS: JSON.stringify({ poll: 50, killLimit: 8000, ...timings }) };
    const result = runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env });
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

    const result = runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(2);
    const [runId] = readdirSync(join(s.archive, "mymod"));
    const summary = readSummary(join(s.archive, "mymod", runId!));
    expect(summary).toMatchObject({ endReason: "exited-early", hint: expect.stringContaining("hands the launch to Steam"), checks: { log: { status: "not-checked" } } });
    expect(result.stdout).toContain("hands the launch to Steam");
    expectCleanedUp(s);
  });

  test("a game that writes no log in time is killed and ends launch-failed with the Steam hint, exit 2", async () => {
    await using s = await runSetup();
    const game = await s.script({ steps: [{ hang: true }] });
    const env = { ...s.env, X4_FAKE_GAME_SCRIPT: game.path, X4_MOD_RUNNER_TIMINGS: JSON.stringify({ poll: 50, launchLog: 500 }) };

    const result = runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env });

    expect(result.code).toBe(2);
    const [runId] = readdirSync(join(s.archive, "mymod"));
    const summary = readSummary(join(s.archive, "mymod", runId!));
    expect(summary).toMatchObject({ endReason: "launch-failed", hint: expect.stringContaining("hands the launch to Steam") });
    expect(Date.parse(summary.ended) - Date.parse(summary.started)).toBeGreaterThanOrEqual(500);
    expect(result.stdout).toContain("X4_PROFILE_ROOT is wrong");
    expectCleanedUp(s, game.started().pid);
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

    const result = runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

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

    const result = runner(["run", "--tier", "full"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(0);
    const deployedMd = game.started().snapshot.md as string;
    expect(deployedMd).toContain(`<set_value name="$timing" exact="'real'"/>`);
    expect(deployedMd).toContain(`$cue = md.MyMod_Tests.Slow, $speed = 'seta', $limit = null, $limittext = null,`);
    expect(readSummary(join(s.archive, "mymod", "20261205-140322")).tier).toEqual({ name: "full", gamestart: "mymod_full_start", timing: "real" });
  });
});
