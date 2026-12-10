import { resolve } from "node:path";
import type { LogCheckReport } from "./check-log.ts";
import { requireConfigKey, resolveConfig, type ResolveConfigOptions } from "./config.ts";
import { isModkitError } from "./errors.ts";
import { readLog, type LogLine } from "./log.ts";
import {
  buildReport,
  notCheckedReport,
  FindingSet,
  type CheckReport,
  type FindingSubject,
  type FindingWhy,
  type RunProblem,
  type Verdict,
} from "./report.ts";

export type JudgeGameTestsOptions = {
  /** The mod's marker (`<tests marker>` in its `tests.xml`). Only lines carrying it are read. */
  marker: string;
};

/** One line of the harness log grammar. */
type HarnessLine =
  | { kind: "run-start"; tests: number }
  | { kind: "run-info"; text: string }
  | { kind: "run-end" }
  | { kind: "test-start"; id: string }
  | { kind: "test-info"; id: string; text: string }
  | { kind: "test-result"; id: string; result: string; detail: string };

const RUN_START = /^run start: (\d+) tests?$/;
const RUN_INFO = /^run info: (.*)$/;
const RUN_END = /^run end\b/;
const TEST = /^test ([^:\r\n]+): (start|info: (.*)|([^:]+?)(?:: (.*))?)$/;

/**
 * A line in the harness log grammar: its text after the marker (and any
 * separating spaces or colon), or undefined when it carries no marker or
 * isn't in the grammar.
 */
function parseHarnessLine(logText: string, marker: string): HarnessLine | undefined {
  const at = logText.indexOf(marker);
  if (at < 0) return undefined;
  const text = logText
    .slice(at + marker.length)
    .replace(/^[\s:]+/, "")
    .trimEnd();
  const start = RUN_START.exec(text);
  if (start) return { kind: "run-start", tests: Number(start[1]) };
  const info = RUN_INFO.exec(text);
  if (info) return { kind: "run-info", text: info[1]! };
  if (RUN_END.test(text)) return { kind: "run-end" };
  const test = TEST.exec(text);
  if (!test) return undefined;
  const id = test[1]!;
  if (test[2] === "start") return { kind: "test-start", id };
  if (test[3] !== undefined) return { kind: "test-info", id, text: test[3] };
  return { kind: "test-result", id, result: test[4]!, detail: test[5] ?? "" };
}

/**
 * Judges a game-test run purely, from debug-log lines in the harness log
 * grammar. Only lines carrying `marker` are read.
 * - Each test result is a finding: `FAIL` (or a result in any other word) is
 *   `unallowed`, `PASS` and `SKIP` are `info`.
 * - `run info` and `test <id>: info` lines are `info`, never judged.
 * - A test that started and never reported, a missing `run start` or
 *   `run end`, and fewer test results than `run start` announced are
 *   `unallowed`.
 *
 * Test results are not allowlistable.
 */
export function judgeGameTests(lines: LogLine[], options: JudgeGameTestsOptions): CheckReport {
  const findings = new FindingSet();
  const add = (identity: string | number, verdict: Verdict, subject: FindingSubject, why?: FindingWhy) =>
    findings.add(`${subject.kind}\u0000${identity}`, "default", why === undefined ? { verdict, subject } : { verdict, subject, why });
  const runProblem = (problem: RunProblem, detail: string, line?: number) =>
    add(problem, "unallowed", line === undefined ? { kind: "run", problem, detail } : { kind: "run", problem, detail, line });
  let runStart: { tests: number; line: number } | undefined;
  let runEnd = false;
  let running: { id: string; line: number } | undefined;
  const reported = new Set<string>();
  const neverReported = () => {
    if (running)
      add(running.line, "unallowed", {
        kind: "test",
        id: running.id,
        detail: "started and never reported a test result",
        line: running.line,
      });
    running = undefined;
  };
  for (const { line, text } of lines) {
    const parsed = parseHarnessLine(text, options.marker);
    if (parsed?.kind === "run-start") runStart ??= { tests: parsed.tests, line };
    else if (parsed?.kind === "run-info") add(line, "info", { kind: "run", detail: parsed.text, line }, "run-info");
    else if (parsed?.kind === "test-info") add(line, "info", { kind: "test", id: parsed.id, detail: parsed.text, line }, "test-info");
    else if (parsed?.kind === "run-end" || parsed?.kind === "test-start") {
      neverReported();
      if (parsed.kind === "run-end") runEnd = true;
      else running = { id: parsed.id, line };
    } else if (parsed?.kind === "test-result") {
      const { id, result, detail } = parsed;
      if (running?.id === id) running = undefined;
      reported.add(id);
      add(line, result === "PASS" || result === "SKIP" ? "info" : "unallowed", { kind: "test", id, result, detail, line });
    }
  }
  neverReported();
  if (!runStart) runProblem("no-run-start", "no run start line");
  if (!runEnd) runProblem("no-run-end", "no run end line");
  if (runStart && reported.size < runStart.tests) {
    runProblem("missing-results", `${reported.size} of ${runStart.tests} announced test results`, runStart.line);
  }
  return buildReport({ check: "game-tests", runs: [{ id: "default", order: [] }], findings: findings.list() });
}

export type CheckGameTestsOptions = ResolveConfigOptions &
  JudgeGameTestsOptions & {
    /** The folder config is resolved from. */
    cwd: string;
    /** The debug log of one in-game run, relative to `cwd`. Default `X4_LOG`; never guessed. */
    path?: string;
  };

/**
 * The game-tests check: reads the debug log (`path`, else `X4_LOG`) and
 * judges its harness lines ({@link judgeGameTests}). It reads no allowlist:
 * test results are not allowlistable. Never throws an expected failure: a
 * `ModkitError` (missing config, unreadable log) becomes `not-checked`.
 */
export async function checkGameTests(options: CheckGameTestsOptions): Promise<LogCheckReport> {
  try {
    const path = options.path === undefined ? requireConfigKey(resolveConfig(options.cwd, options), "X4_LOG") : resolve(options.cwd, options.path);
    const read = await readLog(path);
    return { ...judgeGameTests(read.lines, options), log: { path, header: read.header } };
  } catch (error) {
    if (isModkitError(error)) return notCheckedReport("game-tests", error);
    throw error;
  }
}

/** An in-game run's two check reports, and whether it ran a hand-picked selection of a test tier's game tests. */
export type InGameRunReports = {
  /** The `log` check of the run's debug log. */
  log: CheckReport;
  /** The `game-tests` check of the same log. */
  gameTests: CheckReport;
  /** A partial run: a selection of a tier's game tests rather than the whole tier. */
  partial: boolean;
};

/**
 * Whether an in-game run passes: its `log` and `game-tests` checks both
 * pass, and it is not a partial run. A partial run never gives a test
 * tier's verdict, and a script error fails a run whose tests passed.
 */
export function inGameRunPassed(run: InGameRunReports): boolean {
  return run.log.status === "pass" && run.gameTests.status === "pass" && !run.partial;
}
