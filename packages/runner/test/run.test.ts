import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { contentXml } from "x4-modkit/testing";
import { runner } from "./helpers.ts";
import { LOG_HEADER, readSummary, setup } from "./run-setup.ts";

const MARKER = "[mymod-test]";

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
    expect(summary.checks.gameTests.counts).toMatchObject({ unallowed: 0 });
    expect(result.stdout).toContain(record);
    expect(existsSync(s.harnessFolder)).toBe(false);
    expect(existsSync(s.deployed)).toBe(false);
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
    expect(Date.parse(summary.ended) - Date.parse(summary.started)).toBeGreaterThanOrEqual(1500);
    expect(existsSync(s.harnessFolder)).toBe(false);
    expect(existsSync(join(s.install.path, "game.lock"))).toBe(false);
  });
});
