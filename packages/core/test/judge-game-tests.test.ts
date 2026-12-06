import { describe, expect, test } from "vitest";
import { CHECK_REPORT_SCHEMA, formatReport, inGameRunPassed, judgeGameTests, judgeLog, type LogLine } from "x4-modkit";
import { fromJSONSchema } from "zod";

const MARKER = "[X4MK-TEST]";

/** A debug log read line by line, numbered from 2 (the header is line 1). */
function log(...texts: string[]): LogLine[] {
  return texts.map((text, i) => ({
    line: i + 2,
    channel: "Scripts",
    rawChannel: "Scripts",
    level: "info",
    time: i,
    text,
  }));
}

/** A line the harness extension writes: `debug_text` output carrying the marker. */
const harness = (grammar: string) => `*** Context:md.X4Modkit_Harness.Run<inst-0x1a2b>: ${MARKER} ${grammar}`;

const validate = (report: unknown) => fromJSONSchema(CHECK_REPORT_SCHEMA as Parameters<typeof fromJSONSchema>[0]).parse(report);

describe("judgeGameTests", () => {
  test("FAIL is unallowed; PASS and SKIP are info", () => {
    const lines = log(
      harness("run start: 3 tests"),
      harness("test bounty-paid: start"),
      harness("test bounty-paid: PASS: paid 5000 Cr"),
      harness("test capture: start"),
      harness("test capture: FAIL: ship destroyed, not captured"),
      harness("test seta-only: start"),
      harness("test seta-only: SKIP: no limit for timing fast"),
      harness("run end: 1 passed, 1 failed, 1 skipped"),
    );

    const report = judgeGameTests(lines, { marker: MARKER });

    expect(report.check).toBe("game-tests");
    expect(report.status).toBe("fail");
    expect(report.findings).toEqual([
      {
        verdict: "info",
        subject: {
          kind: "test",
          id: "bounty-paid",
          result: "PASS",
          detail: "paid 5000 Cr",
          line: 4,
        },
        runs: ["default"],
      },
      {
        verdict: "unallowed",
        subject: {
          kind: "test",
          id: "capture",
          result: "FAIL",
          detail: "ship destroyed, not captured",
          line: 6,
        },
        runs: ["default"],
      },
      {
        verdict: "info",
        subject: {
          kind: "test",
          id: "seta-only",
          result: "SKIP",
          detail: "no limit for timing fast",
          line: 8,
        },
        runs: ["default"],
      },
    ]);
    expect(report.counts).toMatchObject({ unallowed: 1, allowed: 0, info: 2 });
    validate(report);
  });

  test("run info and test info lines are reported as info and never judged, a late report included", () => {
    const lines = log(
      harness("run info: tier fast, timing fast, selection all"),
      harness("run start: 1 tests"),
      harness("test capture: start"),
      harness("test capture: info: phase board, marine alive, hull 40%"),
      harness("test capture: PASS: captured"),
      harness("run info: late report from capture: FAIL: hull 0%"),
      harness("run end: 1 passed, 0 failed, 0 skipped"),
    );

    const report = judgeGameTests(lines, { marker: MARKER });

    expect(report.status).toBe("pass");
    expect(report.findings).toEqual([
      {
        verdict: "info",
        subject: {
          kind: "run",
          detail: "tier fast, timing fast, selection all",
          line: 2,
        },
        why: "run-info",
        runs: ["default"],
      },
      {
        verdict: "info",
        subject: {
          kind: "test",
          id: "capture",
          detail: "phase board, marine alive, hull 40%",
          line: 5,
        },
        why: "test-info",
        runs: ["default"],
      },
      {
        verdict: "info",
        subject: {
          kind: "test",
          id: "capture",
          result: "PASS",
          detail: "captured",
          line: 6,
        },
        runs: ["default"],
      },
      {
        verdict: "info",
        subject: {
          kind: "run",
          detail: "late report from capture: FAIL: hull 0%",
          line: 7,
        },
        why: "run-info",
        runs: ["default"],
      },
    ]);
    validate(report);
  });

  test("a test that started and never reported is unallowed, as are a missing run end and fewer results than announced", () => {
    const lines = log(
      harness("run start: 3 tests"),
      harness("test bounty-paid: start"),
      harness("test bounty-paid: PASS: paid"),
      harness("test capture: start"),
      "[=ERROR=] 1.00 the game crashed here",
    );

    const report = judgeGameTests(lines, { marker: MARKER });

    expect(report.status).toBe("fail");
    expect(report.findings.filter((f) => f.verdict === "unallowed")).toEqual([
      {
        verdict: "unallowed",
        subject: {
          kind: "test",
          id: "capture",
          detail: "started and never reported a test result",
          line: 5,
        },
        runs: ["default"],
      },
      {
        verdict: "unallowed",
        subject: {
          kind: "run",
          problem: "no-run-end",
          detail: "no run end line",
        },
        runs: ["default"],
      },
      {
        verdict: "unallowed",
        subject: {
          kind: "run",
          problem: "missing-results",
          detail: "1 of 3 announced test results",
          line: 2,
        },
        runs: ["default"],
      },
    ]);
    validate(report);
  });

  test("fewer results than run start announced is unallowed even with a run end", () => {
    const lines = log(
      harness("run start: 2 tests"),
      harness("test bounty-paid: start"),
      harness("test bounty-paid: PASS: paid"),
      harness("run end: 1 passed, 0 failed, 0 skipped"),
    );

    expect(judgeGameTests(lines, { marker: MARKER }).findings).toContainEqual({
      verdict: "unallowed",
      subject: {
        kind: "run",
        problem: "missing-results",
        detail: "1 of 2 announced test results",
        line: 2,
      },
      runs: ["default"],
    });
  });

  test("a log with no harness lines has no run start and no run end, and fails", () => {
    const lines = log("*** Context:md.Other.Cue: run start: 3 tests", "[=ERROR=] 0.00 the game never got going");

    const report = judgeGameTests(lines, { marker: MARKER });

    expect(report.status).toBe("fail");
    expect(report.findings.map((f) => f.subject)).toEqual([
      { kind: "run", problem: "no-run-start", detail: "no run start line" },
      { kind: "run", problem: "no-run-end", detail: "no run end line" },
    ]);
  });

  test("a partial run's SKIP: not selected results are judged like any SKIP", () => {
    const lines = log(
      harness("run info: tier fast, selection capture"),
      harness("run start: 3 tests"),
      harness("test bounty-paid: start"),
      harness("test bounty-paid: SKIP: not selected"),
      harness("test capture: start"),
      harness("test capture: PASS: captured"),
      harness("test seta-only: start"),
      harness("test seta-only: SKIP: not selected"),
      harness("run end: 1 passed, 0 failed, 2 skipped"),
    );

    const report = judgeGameTests(lines, { marker: MARKER });

    expect(report.status).toBe("pass");
    expect(report.findings.filter((f) => f.subject.kind === "test")).toEqual([
      { verdict: "info", subject: { kind: "test", id: "bounty-paid", result: "SKIP", detail: "not selected", line: 5 }, runs: ["default"] },
      { verdict: "info", subject: { kind: "test", id: "capture", result: "PASS", detail: "captured", line: 7 }, runs: ["default"] },
      { verdict: "info", subject: { kind: "test", id: "seta-only", result: "SKIP", detail: "not selected", line: 9 }, runs: ["default"] },
    ]);
  });

  test("an unknown result counts as FAIL: as the harness logs it, and in any other word the judge reads", () => {
    const lines = log(
      harness("run start: 2 tests"),
      harness("test capture: start"),
      harness("test capture: FAIL: unknown result 'MAYBE': hull 40%"),
      harness("test bounty-paid: start"),
      harness("test bounty-paid: pass: paid"),
      harness("run end: 0 passed, 2 failed, 0 skipped"),
    );

    const report = judgeGameTests(lines, { marker: MARKER });

    expect(report.findings).toEqual([
      {
        verdict: "unallowed",
        subject: { kind: "test", id: "capture", result: "FAIL", detail: "unknown result 'MAYBE': hull 40%", line: 4 },
        runs: ["default"],
      },
      { verdict: "unallowed", subject: { kind: "test", id: "bounty-paid", result: "pass", detail: "paid", line: 6 }, runs: ["default"] },
    ]);
    validate(report);
  });

  test("lines without the marker, and marked lines outside the grammar, are not read", () => {
    const lines = log(
      "*** Context:md.Other.Cue: test capture: FAIL: someone else's line",
      harness("run start: 1 tests"),
      harness("heartbeat 60s"),
      harness("test capture: start"),
      harness("test capture: PASS: captured"),
      harness("run end: 1 passed, 0 failed, 0 skipped"),
    );

    expect(judgeGameTests(lines, { marker: MARKER }).findings).toEqual([
      { verdict: "info", subject: { kind: "test", id: "capture", result: "PASS", detail: "captured", line: 6 }, runs: ["default"] },
    ]);
  });
});

describe("formatReport on a game-tests report", () => {
  test("shows each test result, info line and run problem with its log line", () => {
    const lines = log(
      harness("run info: tier fast"),
      harness("run start: 3 tests"),
      harness("test capture: start"),
      harness("test capture: info: phase board"),
      harness("test capture: FAIL: ship destroyed"),
      harness("test bounty-paid: start"),
    );

    const text = formatReport(judgeGameTests(lines, { marker: MARKER }));

    expect(text.split("\n")).toEqual([
      "game-tests check: FAIL (4 unallowed, 0 allowed, 2 info)",
      "unallowed test capture: FAIL: ship destroyed (line 6)",
      "unallowed test bounty-paid: started and never reported a test result (line 7)",
      "unallowed run: no-run-end: no run end line",
      "unallowed run: missing-results: 1 of 3 announced test results (line 3)",
      "info      run: tier fast (line 2) (run-info)",
      "info      test capture: phase board (line 5) (test-info)",
    ]);
  });
});

describe("inGameRunPassed", () => {
  const passing = log(
    harness("run start: 1 tests"),
    harness("test capture: start"),
    harness("test capture: PASS: captured"),
    harness("run end: 1 passed, 0 failed, 0 skipped"),
  );
  const scriptError: LogLine = {
    line: 99,
    channel: "=ERROR=",
    rawChannel: "=ERROR=",
    level: "error",
    time: 5,
    text: "Error in MD cue md.X4MK.Run: boom",
  };

  test("passes only when the log and game-tests checks both pass and the run is not partial", () => {
    const gameTests = judgeGameTests(passing, { marker: MARKER });
    const failedTests = judgeGameTests(passing.slice(0, 3), { marker: MARKER });
    const log = judgeLog(passing, { entries: [] });
    const failedLog = judgeLog([...passing, scriptError], { entries: [] });

    expect(inGameRunPassed({ log, gameTests, partial: false })).toBe(true);
    expect(inGameRunPassed({ log: failedLog, gameTests, partial: false }), "a script error fails a run whose tests passed").toBe(false);
    expect(inGameRunPassed({ log, gameTests: failedTests, partial: false })).toBe(false);
    expect(inGameRunPassed({ log, gameTests, partial: true }), "a partial run never gives the tier's verdict").toBe(false);
  });

  test("a not-checked report never passes", () => {
    const gameTests = judgeGameTests(passing, { marker: MARKER });
    const log = { ...judgeLog(passing, { entries: [] }), status: "not-checked" as const };

    expect(inGameRunPassed({ log, gameTests, partial: false })).toBe(false);
  });
});
