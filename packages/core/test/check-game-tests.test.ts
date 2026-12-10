import { mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { checkGameTests, LOG_CHECK_REPORT_SCHEMA } from "x4-modkit";
import { fromJSONSchema } from "zod";

const MARKER = "[X4MK-TEST]";
const HEADER = "Logfile started, time Wed Dec 02 22:18:32 2026";
const harness = (time: number, grammar: string) =>
  `[Scripts] ${time}.00 *** Context:md.X4Modkit_Harness.Run<inst-0x1>: ${MARKER} ${grammar}`;

const validate = (report: unknown) => fromJSONSchema(LOG_CHECK_REPORT_SCHEMA as Parameters<typeof fromJSONSchema>[0]).parse(report);

async function repo(lines: string[]) {
  const dir = await mkdtempDisposable(join(tmpdir(), "x4-game-tests-"));
  const log = join(dir.path, "debuglog.txt");
  await writeFile(
    log,
    [HEADER, "[Init   ] 0.00 Starting new game using gamestart 'x4mk_test' in 8.00 (590967)", ...lines].map((l) => `${l}\r\n`).join(""),
  );
  return Object.assign(dir, { log });
}

describe("checkGameTests", () => {
  test("reads X4_LOG and judges its harness lines, reporting the log it read", async () => {
    await using dir = await repo([
      harness(1, "run start: 2 tests"),
      harness(2, "test capture: start"),
      harness(3, "test capture: PASS: captured"),
      harness(4, "test bounty-paid: start"),
      harness(5, "test bounty-paid: FAIL: no bounty paid"),
      harness(6, "run end: 1 passed, 1 failed, 0 skipped"),
    ]);

    const report = await checkGameTests({ cwd: dir.path, env: { X4_LOG: dir.log }, marker: MARKER });

    expect(report.check).toBe("game-tests");
    expect(report.status).toBe("fail");
    expect(report.log).toEqual({ path: dir.log, header: { started: "2026-12-02T22:18:32", gameVersion: "8.00", build: "590967" } });
    expect(report.findings.map((f) => [f.verdict, f.subject])).toEqual([
      ["info", { kind: "test", id: "capture", result: "PASS", detail: "captured", line: 5 }],
      ["unallowed", { kind: "test", id: "bounty-paid", result: "FAIL", detail: "no bounty paid", line: 7 }],
    ]);
    validate(report);
  });

  test("a relative path is read against cwd, never the process's working folder", async () => {
    await using dir = await repo([harness(1, "run start: 0 tests"), harness(2, "run end: 0 passed, 0 failed, 0 skipped")]);
    expect(process.cwd()).not.toBe(dir.path);

    const report = await checkGameTests({ cwd: dir.path, path: "debuglog.txt", env: {}, marker: MARKER });

    expect(report.status).toBe("pass");
    expect(report.log?.path).toBe(dir.log);
  });

  test("test results are not allowlistable: an allowlist entry matching a FAIL line allows nothing", async () => {
    await using dir = await repo([
      harness(1, "run start: 1 tests"),
      harness(2, "test capture: start"),
      harness(3, "test capture: FAIL: ship destroyed"),
      harness(4, "run end: 0 passed, 1 failed, 0 skipped"),
    ]);
    await writeFile(
      join(dir.path, "x4-allowlist.json"),
      JSON.stringify({ entries: [{ log: { match: "capture: FAIL", example: "test capture: FAIL: ship destroyed" }, reason: "flaky" }] }),
    );

    const report = await checkGameTests({ cwd: dir.path, path: dir.log, env: {}, marker: MARKER });

    expect(report.status).toBe("fail");
    expect(report.findings).toMatchObject([{ verdict: "unallowed", subject: { kind: "test", id: "capture", result: "FAIL" } }]);
    expect(report.counts).toMatchObject({ allowed: 0, unused: 0, stale: 0 });
  });

  test("an unreadable log or a missing X4_LOG is not-checked, never thrown", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-game-tests-"));

    const missingKey = await checkGameTests({ cwd: dir.path, env: {}, marker: MARKER });
    const unreadable = await checkGameTests({ cwd: dir.path, path: join(dir.path, "nope.txt"), env: {}, marker: MARKER });

    expect(missingKey).toMatchObject({ check: "game-tests", status: "not-checked", reason: { code: "config-missing-key" } });
    expect(unreadable).toMatchObject({ check: "game-tests", status: "not-checked", reason: { code: "log-unreadable" } });
    validate(unreadable);
  });
});
