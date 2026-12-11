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

export type EvalRun = {
  score: number;
  passed: boolean;
  error: string | null;
  /** The session's trace, under the CLI's TMPDIR: gone once `npm run evals` removes that folder. */
  tracePath?: string;
  graders?: EvalGrader[];
  /**
   * Added by `npm run evals`, which reads the trace before removing it: the error that kept the run's environment
   * from starting, when there was one.
   */
  infrastructureError?: string;
};

export type EvalGrader = {
  name: string;
  passed: boolean;
  explanation: string;
  /** False for a with-only grader, which gates the with-plugin arm but adds nothing to its score. */
  scored?: boolean;
  /** What an `llm` grader's judge read: the final message, or the file it focused on. */
  evidence?: string;
};

/** A case's two sets of runs: with the plugin, and the baseline without it. */
export type Arm = "with" | "without";

const ARMS: readonly Arm[] = ["with", "without"];

/** Each run of the case, with its arm and its 1-based number within that arm. */
function runsOf(c: EvalCase): { arm: Arm; n: number; run: EvalRun }[] {
  return ARMS.flatMap((arm) => (c.arms[arm] ?? []).map((run, i) => ({ arm, n: i + 1, run })));
}

/** Runs of one case's arm that never got a working environment, so measured nothing: `runs` of its `total`. */
export type InfrastructureFailure = { case: string; arm: Arm; runs: number; total: number; error: string };

/** How one suite measures against the pass bar. */
export type SuiteBarResult = {
  /** The skill or agent: the case's parent folder under `evals/`. */
  suite: string;
  /** Mean with-plugin score over every case, without its infrastructure failures; null when no run is left. */
  withScore: number | null;
  /** Mean Δ over the cases that aren't regression guards; null when none is left. */
  delta: number | null;
  cases: number;
  /** Cases already scoring at the bar without the plugin: kept as regression guards, left out of Δ. */
  guards: string[];
  /** Cases scoring lower with the plugin than without. */
  flagged: string[];
  /** Why the suite misses the bar; empty when it passes, or when it has infrastructure failures. */
  problems: string[];
  /** Runs left out of the scores because their environment never started. Any one leaves the suite with no result on the bar. */
  infrastructureFailures: InfrastructureFailure[];
};

export const BAR = { withScore: 0.8, delta: 0.2, runs: 3 } as const;

/** The models a pasted summary is measured with. The judge is pinned so a model update can't move a score. */
export const PINNED = { model: "claude-opus-5-5", judgeModel: "claude-haiku-5-5" } as const;

/** Rounds away float noise, so a mean of exactly 0.8 meets a bar of 0.8. */
const round = (n: number) => Math.round(n * 1e9) / 1e9;
const mean = (xs: number[]) => round(xs.reduce((a, b) => a + b, 0) / xs.length);

/**
 * The sandbox's own words when it can't start: every Bash call is refused with them, so the session measures the
 * environment, not the skill (#216). The message runs to its first full stop, which in a JSON trace is followed by an
 * escape (`\"`, `\n`) rather than a space.
 */
const SANDBOX_FAILED = /Sandbox is required but failed to initialize(?::[^\n`"\\]*?\.(?=\s|[`"\\]|$))?/;

/** The error that kept a run's environment from starting, read from the text a report keeps of it; else undefined. */
export function infrastructureError(text: string): string | undefined {
  return SANDBOX_FAILED.exec(text)?.[0];
}

/** The error that kept the run's environment from starting, from its mark or the text its report keeps; else undefined. */
export function runInfrastructureError(run: EvalRun): string | undefined {
  if (run.infrastructureError) return run.infrastructureError;
  const texts = [run.error ?? "", ...(run.graders ?? []).flatMap((g) => [g.explanation, g.evidence ?? ""])];
  return texts.map(infrastructureError).find(Boolean);
}

/**
 * Marks each run whose trace shows its environment never started, from the trace while it still exists. `readTrace`
 * returns undefined for a trace that is gone. Returns the report with those runs carrying `infrastructureError`.
 */
export function markInfrastructureFailures(report: EvalReport, readTrace: (path: string) => string | undefined): EvalReport {
  const mark = (run: EvalRun): EvalRun => {
    const error = run.tracePath === undefined ? undefined : infrastructureError(readTrace(run.tracePath) ?? "");
    return error ? { ...run, infrastructureError: error } : run;
  };
  return {
    ...report,
    cases: report.cases.map((c) => ({
      ...c,
      arms: { with: c.arms.with.map(mark), ...(c.arms.without && { without: c.arms.without.map(mark) }) },
    })),
  };
}

/** The case's failed runs, per arm and error, and the case scored without them (undefined for an arm with none left). */
function scoreWithoutInfrastructureFailures(c: EvalCase): { failures: InfrastructureFailure[]; score?: number; scoreWithout?: number } {
  const failures: InfrastructureFailure[] = [];
  const scoreArm = (arm: Arm, runs: EvalRun[], given: number | undefined) => {
    const errors = runs.map(runInfrastructureError);
    for (const [error, failed] of Map.groupBy(errors.filter((e) => e !== undefined), (e) => e)) {
      failures.push({ case: c.name, arm, runs: failed.length, total: runs.length, error });
    }
    if (!errors.some(Boolean)) return given;
    const left = runs.filter((_, i) => !errors[i]);
    return left.length ? mean(left.map((r) => r.score)) : undefined;
  };
  const score = scoreArm("with", c.arms.with, c.aggregates.score);
  const scoreWithout = c.arms.without && scoreArm("without", c.arms.without, c.aggregates.scoreWithout);
  return { failures, ...(score !== undefined && { score }), ...(scoreWithout !== undefined && { scoreWithout }) };
}

export function applyPassBar(report: EvalReport): SuiteBarResult[] {
  const suites = Map.groupBy(report.cases, (c) => suiteOf(c.dir));
  return [...suites].map(([suite, cases]) => {
    const scored = cases.map(scoreWithoutInfrastructureFailures);
    const infrastructureFailures = scored.flatMap((s) => s.failures);
    if (infrastructureFailures.length) {
      const withScores = scored.flatMap((s) => (s.score === undefined ? [] : [s.score]));
      const paired = scored.flatMap((s) => (s.score === undefined || s.scoreWithout === undefined ? [] : [s.score - s.scoreWithout]));
      return {
        suite,
        withScore: withScores.length ? mean(withScores) : null,
        delta: paired.length ? mean(paired) : null,
        cases: cases.length,
        guards: [],
        flagged: [],
        problems: [],
        infrastructureFailures,
      };
    }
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
      infrastructureFailures: [],
    };
    const { problems } = result;
    if (report.partial) problems.push(`the report is partial (${report.partialReason ?? "no reason given"})`);
    for (const c of unpaired) problems.push(`${c.name}: no without-plugin arm; run with the default --ablation with-without`);
    if (problems.length) return result;
    if (result.withScore !== null && result.withScore < BAR.withScore) {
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

/** How many of a judge's evidence lines the summary quotes, and how long each may be. */
const EVIDENCE = { lines: 3, chars: 200 } as const;

const armLabel = (arm: Arm) => `${arm} the plugin`;

/** Each failed grader of every run, with its explanation and its judge's first lines of evidence. */
function failedGraders(report: EvalReport): string[] {
  return report.cases.flatMap((c) =>
    runsOf(c).flatMap(({ arm, n, run }) =>
      (run.graders ?? [])
        .filter((g) => !g.passed)
        .flatMap((g) => {
          const lines = (g.evidence ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
          const quoted = lines.slice(0, EVIDENCE.lines).map((l) => `  > ${l.length > EVIDENCE.chars ? `${l.slice(0, EVIDENCE.chars)}…` : l}`);
          return [
            `- ${suiteOf(c.dir)}/${c.name}, ${armLabel(arm)}, run ${n}: ${g.name}${g.scored === false ? " (unscored)" : ""}: ${g.explanation}`,
            ...quoted,
            ...(lines.length > EVIDENCE.lines ? ["  > …"] : []),
          ];
        }),
    ),
  );
}

/**
 * The suites' bar results as Markdown, to paste into a PR or an issue: the runs whose environment never started,
 * a heading when it isn't pasteable, a table, the bar, which cases reused an earlier baseline, every problem and
 * flagged case, then every failed grader with why it failed.
 */
export function summary(results: SuiteBarResult[], report: EvalReport): string {
  const caveats = notPasteable(report);
  const reused = Object.values(report.reusedBaselines ?? {});
  const oldest = reused.toSorted()[0]?.slice(0, 10);
  const failures = results.flatMap((v) =>
    v.infrastructureFailures.map((f) => `- ${v.suite}/${f.case}, ${armLabel(f.arm)}: ${f.runs} of ${f.total} run${plural(f.total)}. ${f.error}`),
  );
  const barResult = (v: SuiteBarResult) => (v.infrastructureFailures.length ? "infrastructure failure" : v.problems.length ? "misses the bar" : "passes");
  const score = (n: number | null, show: (n: number) => string) => (n === null ? "n/a" : show(n));
  const rows = results.map((v) => [
    v.suite,
    score(v.withScore, (n) => n.toFixed(2)),
    score(v.delta, signed),
    v.cases,
    v.guards.length,
    barResult(v),
  ]);
  const notes = results.flatMap((v) => [
    ...v.problems.map((p) => `- ${v.suite}: ${p}`),
    ...v.flagged.map((name) => `- ${v.suite}: ${name} scores lower with the plugin than without (flagged)`),
  ]);
  const graders = failedGraders(report);
  return [
    ...(failures.length
      ? [
          "**Infrastructure failure:** these runs' environment never started, so they measured nothing. They are left out of the scores, and their suites get no result on the bar.",
          "",
          ...failures,
          "",
        ]
      : []),
    ...(caveats.length ? [`**Indicative, not pasteable:** ${caveats.join("; ")}.`, ""] : []),
    "| Suite | With plugin | Δ | Cases | Guards | Bar |",
    "| --- | --- | --- | --- | --- | --- |",
    ...rows.map((r) => `| ${r.join(" | ")} |`),
    "",
    `Pass bar: mean with-plugin ≥ ${BAR.withScore} and mean Δ ≥ +${BAR.delta} at ${BAR.runs} runs; guards (≥ ${BAR.withScore} without the plugin) are left out of Δ.`,
    "",
    ...(reused.length ? [`Without-plugin baseline reused for ${reused.length} of ${report.cases.length} cases, from runs as old as ${oldest}.`, ""] : []),
    ...(notes.length ? [...notes, ""] : []),
    ...(graders.length ? ["Failed graders:", "", ...graders, ""] : []),
  ].join("\n");
}

export const plural = (n: number) => (n === 1 ? "" : "s");

/** True when a suite has no pass on the bar: it misses it, or an infrastructure failure left it with no result. */
export const failsBar = (results: SuiteBarResult[]) => results.some((v) => v.problems.length || v.infrastructureFailures.length);

if (import.meta.main) {
  const path = process.argv[2];
  if (!path) throw new Error("usage: node scripts/evals/pass-bar.ts <aggregate-result.json>");
  const report = JSON.parse(readFileSync(path, "utf8")) as EvalReport;
  const results = applyPassBar(report);
  process.stdout.write(summary(results, report));
  process.exitCode = failsBar(results) ? 1 : 0;
}
