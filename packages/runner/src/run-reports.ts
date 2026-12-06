// Renderings of a run record's summary for CI and people: JUnit XML (`--junit`) and Markdown (`--markdown`).
// Both read only the summary, so they render any record the same way, and both carry the `log` and `game-tests`
// reports' findings: each game test, the run's problems, the end reason and the unallowed log lines.
import type { CheckReport, Finding, LogCheckReport, LogLine } from "x4-modkit";
import { formatDuration } from "./duration.ts";
import type { RunSummary } from "./run-record.ts";

/** A run's verdict, as its exit code says it: 0 `passed`, 1 `failed`, 2 `couldn't run`. */
export type RunVerdict = "passed" | "failed" | "couldn't run";

/** A game test as the `game-tests` report found it, in log order. */
type GameTest = {
  id: string;
  /** `PASS`, `FAIL`, `SKIP`, another word (a failure), or none: it started and never reported. */
  result?: string;
  detail: string;
  /** Its `test <id>: info` texts. */
  info: string[];
  reported: boolean;
};

/** The report's game tests: one per test with a result or that never reported, with its info lines. */
function gameTests(report: CheckReport | undefined): GameTest[] {
  const tests = new Map<string, GameTest>();
  for (const f of report?.findings ?? []) {
    if (f.subject.kind !== "test") continue;
    const { id, result, detail } = f.subject;
    const test = tests.get(id) ?? { id, detail: "", info: [], reported: false };
    tests.set(id, test);
    if (f.why === "test-info") {
      test.info.push(detail);
    } else {
      test.reported = true;
      test.detail = detail;
      if (result !== undefined) test.result = result;
    }
  }
  return [...tests.values()].filter((t) => t.reported);
}

const failed = (t: GameTest) => t.result !== "PASS" && t.result !== "SKIP";

/** The run's own problems in the `game-tests` report: no `run start` or `run end`, missing results. */
function runProblems(report: CheckReport | undefined): string[] {
  return (report?.findings ?? []).flatMap((f) => (f.subject.kind === "run" && f.verdict === "unallowed" ? [f.subject.detail] : []));
}

/** A log line as the debug log holds it, with its continuation lines. */
function logLineText(l: LogLine): string {
  return [`[${l.channel}] ${l.time.toFixed(2)} ${l.text}`, ...(l.continuation ?? [])].join("\n");
}

/** The `log` report's unallowed lines, by line number. */
function unallowedLines(report: LogCheckReport): { line: number; text: string }[] {
  return report.findings
    .filter((f): f is Finding & { subject: { kind: "log"; line: LogLine } } => f.verdict === "unallowed" && f.subject.kind === "log")
    .map((f) => ({ line: f.subject.line.line, text: logLineText(f.subject.line) }));
}

/** The `log` report's stale allowlist entries: they fail it too. */
function staleEntries(report: LogCheckReport): string[] {
  return report.entries.stale.map((e) => `stale allowlist entry ${e.index}: ${e.reason}${e.issue ? ` (${e.issue})` : ""}`);
}

const notChecked = (report: CheckReport) => `not checked: ${report.reason?.code ?? "unknown"} ${JSON.stringify(report.reason?.details ?? {})}`;

// --- JUnit ---

/** Escapes text for XML 1.0, dropping the control characters it can't hold. */
function xml(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** As {@link xml}, for an attribute: line breaks kept as character references. */
const attr = (text: string) => xml(text).replace(/\r/g, "&#13;").replace(/\n/g, "&#10;").replace(/\t/g, "&#9;");

type JUnitCase = { name: string; classname: string; failure?: { message: string; body: string }; error?: { message: string; body: string }; skipped?: string; out?: string };

function junitCase(c: JUnitCase): string {
  const inner = [
    c.failure && `      <failure message="${attr(c.failure.message)}">${xml(c.failure.body)}</failure>`,
    c.error && `      <error message="${attr(c.error.message)}">${xml(c.error.body)}</error>`,
    c.skipped !== undefined && `      <skipped message="${attr(c.skipped)}"/>`,
    c.out && `      <system-out>${xml(c.out)}</system-out>`,
  ].filter(Boolean);
  const open = `    <testcase name="${attr(c.name)}" classname="${attr(c.classname)}"`;
  return inner.length ? [`${open}>`, ...inner, "    </testcase>"].join("\n") : `${open}/>`;
}

function junitSuite(name: string, cases: JUnitCase[], summary: RunSummary): { xml: string; counts: Counts } {
  const counts: Counts = {
    tests: cases.length,
    failures: cases.filter((c) => c.failure).length,
    errors: cases.filter((c) => c.error).length,
    skipped: cases.filter((c) => c.skipped !== undefined).length,
  };
  const time = (Date.parse(summary.ended) - Date.parse(summary.started)) / 1000;
  const head =
    `  <testsuite name="${attr(name)}" tests="${counts.tests}" failures="${counts.failures}" errors="${counts.errors}" ` +
    `skipped="${counts.skipped}" timestamp="${attr(summary.started)}" time="${time}">`;
  return { xml: [head, ...cases.map(junitCase), "  </testsuite>"].join("\n"), counts };
}

type Counts = { tests: number; failures: number; errors: number; skipped: number };

/**
 * The summary as JUnit XML: a `game-tests` suite with one test case per game
 * test (`FAIL` or any other word, or no result, a failure; `SKIP` skipped;
 * its info lines as `system-out`), and a `run` suite with the end reason, the
 * harness's run lines (a `run` only) and the `log` check, failing with every
 * unallowed log line. A check that couldn't run is an error.
 */
export function junitReport(summary: RunSummary): string {
  const classname = summary.tier ? `${summary.mod}.${summary.tier.name}` : summary.mod;
  const suites: { xml: string; counts: Counts }[] = [];
  const games = summary.checks.gameTests;
  if (games) {
    suites.push(
      junitSuite(
        "game-tests",
        gameTests(games).map((t) => ({
          name: t.id,
          classname,
          ...(t.result === "SKIP" && { skipped: t.detail }),
          ...(failed(t) && {
            failure: { message: t.detail, body: t.result === undefined ? t.detail : `${t.result}: ${t.detail}` },
          }),
          ...(t.info.length && { out: t.info.join("\n") }),
        })),
        summary,
      ),
    );
  }
  const run: JUnitCase[] = [
    {
      name: "end reason",
      classname: summary.mod,
      ...(summary.endReason !== "normal" && { failure: { message: summary.endReason, body: summary.hint ?? summary.endReason } }),
    },
  ];
  if (games) {
    const problems = runProblems(games);
    run.push({
      name: "harness",
      classname: summary.mod,
      ...(games.status === "not-checked"
        ? { error: { message: "game-tests check not checked", body: notChecked(games) } }
        : problems.length && { failure: { message: problems.join("; "), body: problems.join("\n") } }),
    });
  }
  const log = summary.checks.log;
  const lines = unallowedLines(log);
  const stale = staleEntries(log);
  run.push({
    name: "log",
    classname: summary.mod,
    ...(log.status === "not-checked"
      ? { error: { message: "log check not checked", body: notChecked(log) } }
      : log.status === "fail" && {
          failure: {
            message: [lines.length && `${lines.length} unallowed log line${lines.length === 1 ? "" : "s"}`, stale.length && `${stale.length} stale allowlist entries`]
              .filter(Boolean)
              .join(", "),
            body: [...lines.map((l) => `line ${l.line}: ${l.text}`), ...stale].join("\n"),
          },
        }),
  });
  suites.push(junitSuite("run", run, summary));
  const total = (key: keyof Counts) => suites.reduce((n, s) => n + s.counts[key], 0);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuites name="${attr(`x4-mod-runner ${summary.mod} ${summary.runId}`)}" tests="${total("tests")}" failures="${total("failures")}" errors="${total("errors")}" skipped="${total("skipped")}">`,
    ...suites.map((s) => s.xml),
    "</testsuites>",
    "",
  ].join("\n");
}
