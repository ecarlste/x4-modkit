// Renderings of a run record's summary for CI and people: JUnit XML (`--junit`) and Markdown (`--markdown`).
// Both read only the summary, so they render any record the same way, and both carry the `log` and `game-tests`
// reports' findings: each game test, the run's problems, the end reason and the unallowed log lines.
import { inGameRunPassed, type CheckReport, type Finding, type LogCheckReport, type LogLine } from "x4-modkit";
import { formatDuration } from "./duration.ts";
import { EXIT } from "./exit-codes.ts";
import type { RunSummary } from "./run-record.ts";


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

// --- Markdown ---

/** Text for a Markdown table cell: pipes escaped, line breaks as `<br>`. */
const cell = (text: string) => text.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");

/** A fenced block longer than any backtick run in `text`. */
function fence(text: string): string[] {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const marks = "`".repeat(longest + 1);
  return [marks, text, marks];
}

/** What a run's exit code says, as the heading puts it. */
const EXIT_HEADING: Record<number, string> = { [EXIT.passed]: "passed", [EXIT.failed]: "FAILED", [EXIT.couldNotRun]: "couldn't run" };

/**
 * The summary as Markdown, for a PR comment or a CI job summary: whether
 * the run passed, failed or couldn't run (its exit code `code`), the record's facts and end reason, every game test's result,
 * then the failed tests with their details and info lines, the run's
 * problems, checks that couldn't run and the unallowed log lines.
 */
export function markdownReport(summary: RunSummary, code: number): string {
  const games = summary.checks.gameTests;
  const tests = gameTests(games);
  const selection = summary.tier?.selection;
  const what = summary.tier ? `${selection ? "partial run of " : ""}\`run --tier ${summary.tier.name}\`` : "manual run";
  // A partial run exits 1 at best: say its selected tests passed rather than that it failed.
  const selectionPassed =
    selection !== undefined && code === EXIT.failed && summary.endReason === "normal" && games !== undefined && inGameRunPassed({ log: summary.checks.log, gameTests: games, partial: false });
  const heading = selectionPassed ? "selected tests passed" : (EXIT_HEADING[code] ?? `exit code ${code}`);
  const tally = games && games.status !== "not-checked" ? `, ${tests.filter((t) => t.result === "PASS").length} of ${tests.length} tests passed` : "";
  const repo = summary.repo
    ? ` at \`${summary.repo.commit.slice(0, 7)}\` on \`${summary.repo.branch}\`${summary.repo.dirty ? " **plus uncommitted changes**" : ""}`
    : "";
  const lines: string[] = [
    `### Game tests: ${heading} (${what}${tally})`,
    "",
    `\`${summary.mod}\`${repo}, X4 ${summary.gameVersion}, run \`${summary.runId}\` started ${summary.started}, held the game lock ${formatDuration(summary.hold)}.`,
    ...(summary.tier ? [`Tier \`${summary.tier.name}\`: gamestart \`${summary.tier.gamestart}\`, timing \`${summary.tier.timing}\`.`] : []),
    ...(selection ? [`Partial run of ${selection.map((id) => `\`${id}\``).join(", ")}: it never passes as the tier's run.`] : []),
    "",
    `End reason: **${summary.endReason}**${summary.hint ? `. ${summary.hint}` : ""}`,
  ];
  if (summary.humanResult) {
    lines.push("", `Human verdict: **${summary.humanResult.result}**${summary.humanResult.note ? `: ${summary.humanResult.note}` : ""}`);
  }
  if (tests.length) {
    lines.push("", "| Test | Result | Detail |", "| --- | --- | --- |");
    for (const t of tests) {
      const result = t.result === undefined ? "**no result**" : failed(t) ? `**${cell(t.result)}**` : t.result;
      lines.push(`| \`${cell(t.id)}\` | ${result} | ${cell(t.detail)} |`);
    }
  }
  const failedTests = tests.filter(failed);
  if (failedTests.length) {
    lines.push("", "#### Failed tests", "");
    for (const t of failedTests) {
      lines.push(`- \`${t.id}\`: ${t.result === undefined ? "" : `${t.result}: `}${t.detail}`, ...t.info.map((i) => `  - info: ${i}`));
    }
  }
  const problems = runProblems(games);
  if (problems.length) lines.push("", "#### Run problems", "", ...problems.map((p) => `- ${p}`));
  const unchecked = [summary.checks.log, ...(games ? [games] : [])].filter((r) => r.status === "not-checked");
  if (unchecked.length) lines.push("", "#### Not checked", "", ...unchecked.map((r) => `- ${r.check} check: ${notChecked(r)}`));
  const logLines = unallowedLines(summary.checks.log);
  if (logLines.length) lines.push("", "#### Unallowed log lines", "", ...fence(logLines.map((l) => `line ${l.line}: ${l.text}`).join("\n")));
  const stale = staleEntries(summary.checks.log);
  if (stale.length) lines.push("", "#### Stale allowlist entries", "", ...stale.map((e) => `- ${e}`));
  return `${lines.join("\n")}\n`;
}
