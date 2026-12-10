// Applies the eval pass bar (spec "Evals") to a `claude plugin eval` report, `aggregate-result.json`.
// Usage: npm run evals:bar -- <aggregate-result.json>
//
// The CLI's Δ never changes its exit code, so this script is what fails a run that misses the bar.

import { readFileSync } from "node:fs";

/** The fields of `aggregate-result.json` (schemaVersion 1) the bar reads. The report is additive; the rest is ignored. */
export type EvalReport = {
  schemaVersion: number;
  /** The CLI's version, e.g. `2.1.322`. */
  claudeVersion?: string;
  startedAt?: string;
  partial: boolean;
  partialReason?: string;
  suite?: { ablation?: string; modelOverride?: string; judgeModel?: string };
  cases: EvalCase[];
  /** Added by `npm run evals`: per case whose without-plugin runs came from an earlier report, when they ran. */
  reusedBaselines?: Record<string, string>;
};

export type EvalCase = {
  name: string;
  /** `evals/<suite>/<case>`, relative to the suite root. */
  dir: string;
  arms: { with: EvalRun[]; without?: EvalRun[] };
  /** Means over the case's runs: `score` with the plugin, `scoreWithout` and `delta` only when both arms ran. */
  aggregates: { score: number; passRate?: number; scoreWithout?: number; passRateWithout?: number; delta?: number };
};

export type EvalRun = { score: number; passed: boolean; error: string | null };

/** How one suite measures against the pass bar. */
export type SuiteBarResult = {
  /** The skill or agent: the case's parent folder under `evals/`. */
  suite: string;
  /** Mean with-plugin score over every case. */
  withScore: number;
  /** Mean Δ over the cases that aren't regression guards; null when none is left. */
  delta: number | null;
  cases: number;
  /** Cases already scoring at the bar without the plugin: kept as regression guards, left out of Δ. */
  guards: string[];
  /** Cases scoring lower with the plugin than without. */
  flagged: string[];
  /** Why the suite misses the bar; empty when it passes. */
  problems: string[];
};

export const BAR = { withScore: 0.8, delta: 0.2, runs: 3 } as const;

/** The models a pasted summary is measured with. The judge is pinned so a model update can't move a score. */
export const PINNED = { model: "claude-opus-5-5", judgeModel: "claude-haiku-5-5" } as const;

/** Rounds away float noise, so a mean of exactly 0.8 meets a bar of 0.8. */
const round = (n: number) => Math.round(n * 1e9) / 1e9;
const mean = (xs: number[]) => round(xs.reduce((a, b) => a + b, 0) / xs.length);

export function applyPassBar(report: EvalReport): SuiteBarResult[] {
  const suites = Map.groupBy(report.cases, (c) => suiteOf(c.dir));
  return [...suites].map(([suite, cases]) => {
    const unpaired = cases.filter((c) => c.aggregates.scoreWithout === undefined);
    const guards = cases.filter((c) => (c.aggregates.scoreWithout ?? 0) >= BAR.withScore);
    const measured = cases.filter((c) => !guards.includes(c));
    const result: SuiteBarResult = {
      suite,
      withScore: mean(cases.map((c) => c.aggregates.score)),
      delta: measured.length && !unpaired.length ? mean(measured.map((c) => c.aggregates.delta ?? 0)) : null,
      cases: cases.length,
      guards: guards.map((c) => c.name),
      flagged: cases.filter((c) => round(c.aggregates.delta ?? 0) < 0).map((c) => c.name),
      problems: [],
    };
    const { problems } = result;
    if (report.partial) problems.push(`the report is partial (${report.partialReason ?? "no reason given"})`);
    for (const c of unpaired) problems.push(`${c.name}: no without-plugin arm; run with the default --ablation with-without`);
    if (problems.length) return result;
    if (result.withScore < BAR.withScore) {
      problems.push(`mean with-plugin score ${result.withScore.toFixed(2)} is below ${BAR.withScore}`);
    }
    if (result.delta === null) {
      problems.push(`every case scores ${BAR.withScore} or more without the plugin: no Δ to measure`);
    } else if (result.delta < BAR.delta) {
      problems.push(`mean Δ ${signed(result.delta)} is below +${BAR.delta}`);
    }
    return result;
  });
}

const signed = (n: number) => `${n < 0 ? "" : "+"}${n.toFixed(2)}`;

function suiteOf(dir: string): string {
  const parts = dir.split(/[\\/]/).filter(Boolean);
  return parts.at(-2) ?? parts[0] ?? dir;
}

/**
 * Why a report's summary isn't one to paste into a PR: fewer or more runs than the bar is defined at, or a model
 * other than the pinned ones. Empty when it is. Its bar results still count, as an indication.
 */
export function notPasteable(report: EvalReport): string[] {
  const reasons: string[] = [];
  const runs = [...new Set(report.cases.map((c) => c.arms.with.length))].sort((a, b) => a - b);
  if (runs.some((n) => n !== BAR.runs)) {
    reasons.push(`${runs.join(" or ")} run${runs.length === 1 && runs[0] === 1 ? "" : "s"} per case (the bar is defined at ${BAR.runs} runs)`);
  }
  const model = report.suite?.modelOverride;
  if (model !== PINNED.model) reasons.push(`agent model ${model ?? "the CLI's default"}, not the pinned ${PINNED.model}`);
  const judge = report.suite?.judgeModel;
  if (judge !== PINNED.judgeModel) reasons.push(`judge model ${judge ?? "the CLI's default"}, not the pinned ${PINNED.judgeModel}`);
  return reasons;
}

/**
 * The suites' bar results as Markdown, to paste into a PR or an issue: a heading when it isn't pasteable, a table,
 * the bar, which cases reused an earlier baseline, then every problem and flagged case.
 */
export function summary(results: SuiteBarResult[], report: EvalReport): string {
  const caveats = notPasteable(report);
  const reused = Object.values(report.reusedBaselines ?? {});
  const oldest = reused.toSorted()[0]?.slice(0, 10);
  const rows = results.map((v) =>
    [v.suite, v.withScore.toFixed(2), v.delta === null ? "n/a" : signed(v.delta), v.cases, v.guards.length, v.problems.length ? "misses the bar" : "passes"],
  );
  const notes = results.flatMap((v) => [
    ...v.problems.map((p) => `- ${v.suite}: ${p}`),
    ...v.flagged.map((name) => `- ${v.suite}: ${name} scores lower with the plugin than without (flagged)`),
  ]);
  return [
    ...(caveats.length ? [`**Indicative, not pasteable:** ${caveats.join("; ")}.`, ""] : []),
    "| Suite | With plugin | Δ | Cases | Guards | Bar |",
    "| --- | --- | --- | --- | --- | --- |",
    ...rows.map((r) => `| ${r.join(" | ")} |`),
    "",
    `Pass bar: mean with-plugin ≥ ${BAR.withScore} and mean Δ ≥ +${BAR.delta} at ${BAR.runs} runs; guards (≥ ${BAR.withScore} without the plugin) are left out of Δ.`,
    "",
    ...(reused.length ? [`Without-plugin baseline reused for ${reused.length} of ${report.cases.length} cases, from runs as old as ${oldest}.`, ""] : []),
    ...(notes.length ? [...notes, ""] : []),
  ].join("\n");
}

if (import.meta.main) {
  const path = process.argv[2];
  if (!path) throw new Error("usage: node scripts/evals/pass-bar.ts <aggregate-result.json>");
  const report = JSON.parse(readFileSync(path, "utf8")) as EvalReport;
  const results = applyPassBar(report);
  process.stdout.write(summary(results, report));
  process.exitCode = results.some((v) => v.problems.length) ? 1 : 0;
}
