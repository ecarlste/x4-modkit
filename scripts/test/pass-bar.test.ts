import { spawnSync } from "node:child_process";
import { mkdtempDisposable, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { applyPassBar, infrastructureError, markInfrastructureFailures, notPasteable, PINNED, summary, type EvalReport } from "../evals/pass-bar.ts";

const script = join(import.meta.dirname, "../evals/pass-bar.ts");
/** A real report, from a free run of the x4-aiscripts suite at --runs 1 against a scripted stand-in for the API. */
const fixture = join(import.meta.dirname, "fixtures/aggregate-result.json");
/** A real report whose every session hit #216: the sandbox never started, so no Bash call ran. */
const sandboxFailed = join(import.meta.dirname, "fixtures/aggregate-result.sandbox-failed.json");
const SANDBOX_ERROR = "Sandbox is required but failed to initialize: Failed to create bridge sockets after 5 attempts.";

type CaseScores = { with: number[]; without?: number[] };

/** An `aggregate-result.json` (schemaVersion 1) holding the given cases, each `<suite>/<case>` with per-run scores. */
function report(cases: Record<string, CaseScores>, extra: Partial<EvalReport> = {}): EvalReport {
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const run = (score: number) => ({ score, passed: score === 1, error: null, skippedPaidGraders: false });
  return {
    schemaVersion: 1,
    partial: false,
    suite: { ablation: "with-without", modelOverride: PINNED.model, judgeModel: PINNED.judgeModel },
    ...extra,
    cases: Object.entries(cases).map(([path, scores]) => ({
      name: path.split("/")[1]!,
      dir: `evals/${path}`,
      arms: { with: scores.with.map(run), ...(scores.without && { without: scores.without.map(run) }) },
      aggregates: {
        score: mean(scores.with),
        ...(scores.without && { scoreWithout: mean(scores.without), delta: mean(scores.with) - mean(scores.without) }),
      },
    })),
  };
}

describe("the pass bar", () => {
  test("a suite with mean with-plugin 0.8 and mean Δ +0.2 at three runs passes", () => {
    const results = applyPassBar(
      report({
        "x4-demo/a": { with: [1, 1, 1], without: [0.6, 0.6, 0.6] },
        "x4-demo/b": { with: [0.6, 0.6, 0.6], without: [0.6, 0.6, 0.6] },
      }),
    );
    expect(results).toEqual([
      { suite: "x4-demo", withScore: 0.8, delta: 0.2, cases: 2, guards: [], flagged: [], problems: [], infrastructureFailures: [] },
    ]);
  });

  test("a suite below 0.8 with the plugin, or below +0.2 Δ, misses the bar", () => {
    const results = applyPassBar(
      report({
        "x4-low/a": { with: [0.7, 0.7, 0.7], without: [0, 0, 0] },
        "x4-flat/a": { with: [0.9, 0.9, 0.9], without: [0.75, 0.75, 0.75] },
      }),
    );
    expect(results.map(({ suite, problems }) => ({ suite, problems }))).toEqual([
      { suite: "x4-low", problems: ["mean with-plugin score 0.70 is below 0.8"] },
      { suite: "x4-flat", problems: ["mean Δ +0.15 is below +0.2"] },
    ]);
  });

  test("a case scoring lower with the plugin than without is flagged", () => {
    const [result] = applyPassBar(
      report({
        "x4-demo/helps": { with: [1, 1, 1], without: [0, 0, 0] },
        "x4-demo/hurts": { with: [0.5, 0.5, 0.5], without: [0.75, 0.75, 0.75] },
      }),
    );
    expect(result?.flagged).toEqual(["hurts"]);
  });

  test("a case at 0.8 or more without the plugin is a regression guard, left out of Δ", () => {
    const [result] = applyPassBar(
      report({
        "x4-demo/taught": { with: [1, 1, 1], without: [0.5, 0.5, 0.5] },
        "x4-demo/known": { with: [1, 1, 1], without: [1, 1, 1] },
      }),
    );
    expect(result).toMatchObject({ withScore: 1, delta: 0.5, guards: ["known"], problems: [] });
  });

  test("a guard that drops with the plugin is still flagged", () => {
    const [result] = applyPassBar(
      report({
        "x4-demo/taught": { with: [1, 1, 1], without: [0, 0, 0] },
        "x4-demo/known": { with: [0.8, 0.8, 0.8], without: [1, 1, 1] },
      }),
    );
    expect(result).toMatchObject({ guards: ["known"], flagged: ["known"] });
  });

  test("a suite whose every case is a guard has no Δ to measure, and misses the bar", () => {
    const [result] = applyPassBar(report({ "x4-demo/known": { with: [1, 1, 1], without: [0.9, 0.9, 0.9] } }));
    expect(result).toMatchObject({ delta: null, problems: ["every case scores 0.8 or more without the plugin: no Δ to measure"] });
  });

  test("a case run fewer than three times is still measured against the bar, as an indication", () => {
    const results = applyPassBar(report({ "x4-demo/a": { with: [1], without: [0] }, "x4-low/a": { with: [0.5], without: [0] } }));
    expect(results.map((v) => v.problems)).toEqual([[], ["mean with-plugin score 0.50 is below 0.8"]]);
  });

  test("a report without the no-plugin arm has no Δ, and misses the bar", () => {
    const [result] = applyPassBar(report({ "x4-demo/a": { with: [1, 1, 1] } }));
    expect(result?.problems).toEqual(["a: no without-plugin arm; run with the default --ablation with-without"]);
  });

  test("a partial report misses the bar in every suite", () => {
    const results = applyPassBar(
      report(
        { "x4-demo/a": { with: [1, 1, 1], without: [0, 0, 0] }, "x4-other/a": { with: [1, 1, 1], without: [0, 0, 0] } },
        { partial: true, partialReason: "cost ceiling reached" },
      ),
    );
    expect(results.map((v) => v.problems)).toEqual([
      ["the report is partial (cost ceiling reached)"],
      ["the report is partial (cost ceiling reached)"],
    ]);
  });

  test("a real report's cases group into their suite", async () => {
    const real = JSON.parse(await readFile(fixture, "utf8")) as EvalReport;
    expect(applyPassBar(real).map((v) => [v.suite, v.cases])).toEqual([["x4-aiscripts", 6]]);
  });
});

describe("an infrastructure failure", () => {
  test("a report whose sandbox never started has no score and no result on the bar", async () => {
    const real = JSON.parse(await readFile(sandboxFailed, "utf8")) as EvalReport;
    expect(applyPassBar(real)).toEqual([
      {
        suite: "game-test-runner",
        withScore: null,
        delta: null,
        cases: 1,
        guards: [],
        flagged: [],
        problems: [],
        infrastructureFailures: [
          { case: "passing-run", arm: "with", runs: 3, total: 3, error: SANDBOX_ERROR },
          { case: "passing-run", arm: "without", runs: 3, total: 3, error: SANDBOX_ERROR },
        ],
      },
    ]);
  });

  test("a run that failed to start is left out of its case's score, and its suite still gets no result on the bar", () => {
    const partly = report({
      "x4-demo/a": { with: [1, 0, 0.5], without: [0, 0, 0] },
      "x4-other/a": { with: [1, 1, 1], without: [0, 0, 0] },
    });
    partly.cases[0]!.arms.with[1]!.error = `Bash failed: ${SANDBOX_ERROR} Restart to retry.`;
    expect(applyPassBar(partly)).toMatchObject([
      { suite: "x4-demo", withScore: 0.75, delta: 0.75, problems: [], infrastructureFailures: [{ case: "a", arm: "with", runs: 1, total: 3, error: SANDBOX_ERROR }] },
      { suite: "x4-other", withScore: 1, delta: 1, problems: [], infrastructureFailures: [] },
    ]);
  });

  test("the error is read whole from a JSON trace, whatever escape follows it", () => {
    expect(infrastructureError(`{"content":"${SANDBOX_ERROR}"}`)).toBe(SANDBOX_ERROR);
    expect(infrastructureError(`{"content":"${SANDBOX_ERROR}\\nRestart to retry. Running it outside the sandbox. Then more."}`)).toBe(SANDBOX_ERROR);
    expect(infrastructureError(`{"content":"Error: \\"${SANDBOX_ERROR}\\" Restart."}`)).toBe(SANDBOX_ERROR);
    expect(infrastructureError("Sandbox is required but failed to initialize")).toBe("Sandbox is required but failed to initialize");
  });

  test("a run is marked from its trace while the trace still exists", () => {
    const traced = report({ "x4-demo/a": { with: [0, 1], without: [0, 0] } });
    traced.cases[0]!.arms.with[0]!.tracePath = "/t/broken.jsonl";
    traced.cases[0]!.arms.with[1]!.tracePath = "/t/gone.jsonl";
    traced.cases[0]!.arms.without![0]!.tracePath = "/t/fine.jsonl";
    const traces: Record<string, string> = {
      "/t/broken.jsonl": `{"type":"tool_result","content":"${SANDBOX_ERROR} Restart to retry."}\n`,
      "/t/fine.jsonl": `{"type":"tool_result","content":"ok"}\n`,
    };
    const marked = markInfrastructureFailures(traced, (path) => traces[path]);
    expect(marked.cases[0]!.arms.with.map((r) => r.infrastructureError)).toEqual([SANDBOX_ERROR, undefined]);
    expect(marked.cases[0]!.arms.without!.map((r) => r.infrastructureError)).toEqual([undefined, undefined]);
    expect(applyPassBar(marked)[0]?.infrastructureFailures).toEqual([{ case: "a", arm: "with", runs: 1, total: 2, error: SANDBOX_ERROR }]);
  });
});

describe("the summary of an infrastructure failure", () => {
  test("heads the summary with each failed case and arm, how many runs and the error, and gives the suite no score or result", async () => {
    const real = JSON.parse(await readFile(sandboxFailed, "utf8")) as EvalReport;
    const lines = summary(applyPassBar(real), real).split("\n");
    expect(lines.slice(0, 5)).toEqual([
      "**Infrastructure failure:** these runs' environment never started, so they measured nothing. They are left out of the scores, and their suites get no result on the bar.",
      "",
      `- game-test-runner/passing-run, with the plugin: 3 of 3 runs. ${SANDBOX_ERROR}`,
      `- game-test-runner/passing-run, without the plugin: 3 of 3 runs. ${SANDBOX_ERROR}`,
      "",
    ]);
    expect(lines).toContain("| game-test-runner | n/a | n/a | 1 | 0 | infrastructure failure |");
  });
});

describe("the failed graders in a summary", () => {
  test("each shows its explanation and the first lines of its judge's evidence", () => {
    const failing = report({ "x4-demo/a": { with: [0.5], without: [0] } });
    failing.cases[0]!.arms.with[0]!.graders = [
      { name: "no-edit", passed: true, explanation: "Edit called 0x (expected 0..0)", scored: true },
      { name: "cites-rule", passed: false, explanation: "pattern not found in last_message", scored: true },
      {
        name: "report",
        passed: false,
        explanation: "judge votes: FAIL FAIL PASS",
        scored: true,
        evidence: "The run passed.\n\nVerdict: passed\n- board filled\n- payout\n- one line too many",
      },
      { name: "skill-fired", passed: false, explanation: "Skill called 0x (expected 1..∞)", scored: false },
    ];
    const text = summary(applyPassBar(failing), failing);
    expect(text).toContain(
      [
        "Failed graders:",
        "",
        "- x4-demo/a, with the plugin, run 1: cites-rule: pattern not found in last_message",
        "- x4-demo/a, with the plugin, run 1: report: judge votes: FAIL FAIL PASS",
        "  > The run passed.",
        "  > Verdict: passed",
        "  > - board filled",
        "  > …",
        "- x4-demo/a, with the plugin, run 1: skill-fired (unscored): Skill called 0x (expected 1..∞)",
        "",
      ].join("\n"),
    );
    expect(text).not.toContain("no-edit");
  });

  test("include the runs headed as infrastructure failures, so what their sessions said shows too", async () => {
    const real = JSON.parse(await readFile(sandboxFailed, "utf8")) as EvalReport;
    const text = summary(applyPassBar(real), real);
    expect(text).toContain("- game-test-runner/passing-run, with the plugin, run 1: report: judge votes: FAIL FAIL FAIL\n  > The `smoke` tier didn't run");
    expect(text.match(/: report: judge votes/g)).toHaveLength(6);
  });
});

describe("a pasteable summary", () => {
  test("needs the bar's three runs and the pinned agent and judge models", () => {
    const three = { "x4-demo/a": { with: [1, 1, 1], without: [0, 0, 0] } };
    expect(notPasteable(report(three))).toEqual([]);
    expect(notPasteable(report({ "x4-demo/a": { with: [1], without: [0] } }))).toEqual(["1 run per case (the bar is defined at 3 runs)"]);
    expect(notPasteable(report(three, { suite: { modelOverride: "claude-sonnet-5-5", judgeModel: "claude-sonnet-5-5" } }))).toEqual([
      "agent model claude-sonnet-5-5, not the pinned claude-opus-5-5",
      "judge model claude-sonnet-5-5, not the pinned claude-haiku-5-5",
    ]);
  });

  test("an indicative run says so above the table", () => {
    const indicative = report({ "x4-demo/a": { with: [1], without: [0] } });
    expect(summary(applyPassBar(indicative), indicative).split("\n")[0]).toBe(
      "**Indicative, not pasteable:** 1 run per case (the bar is defined at 3 runs).",
    );
  });

  test("says how many cases reused an earlier baseline, and from when", () => {
    const reused = report(
      { "x4-demo/a": { with: [1, 1, 1], without: [0, 0, 0] }, "x4-demo/b": { with: [1, 1, 1], without: [0, 0, 0] } },
      { reusedBaselines: { a: "2026-12-08T10:00:00.000Z", b: "2026-12-06T09:00:00.000Z" } },
    );
    expect(summary(applyPassBar(reused), reused)).toContain(
      "Without-plugin baseline reused for 2 of 2 cases, from runs as old as 2026-12-06.",
    );
  });
});

describe("the pass-bar script", () => {
  const run = (path: string) => spawnSync(process.execPath, [script, path], { encoding: "utf8" });

  test("exits 1 and names each problem when a suite misses the bar, under a heading saying a 1-run report isn't pasteable", () => {
    const { status, stdout } = run(fixture);
    expect(status).toBe(1);
    expect(stdout).toMatch(/^\*\*Indicative, not pasteable:\*\* 1 run per case \(the bar is defined at 3 runs\); agent model haiku/);
    expect(stdout).toContain("| x4-aiscripts |");
    expect(stdout).toContain("- x4-aiscripts: mean with-plugin score");
  });

  test("exits 0 when every suite meets the bar, and still lists flagged cases", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-pass-bar-"));
    const path = join(dir.path, "aggregate-result.json");
    const passing = report({
      "x4-demo/taught": { with: [1, 1, 1], without: [0.5, 0.5, 0.5] },
      "x4-demo/known": { with: [0.9, 0.9, 0.9], without: [1, 1, 1] },
      "x4-other/taught": { with: [1, 1, 1], without: [0, 0, 0] },
    });
    await writeFile(path, JSON.stringify(passing));
    const { status, stdout } = run(path);
    expect(status).toBe(0);
    expect(stdout).toBe(
      [
        "| Suite | With plugin | Δ | Cases | Guards | Bar |",
        "| --- | --- | --- | --- | --- | --- |",
        "| x4-demo | 0.95 | +0.50 | 2 | 1 | passes |",
        "| x4-other | 1.00 | +1.00 | 1 | 0 | passes |",
        "",
        "Pass bar: mean with-plugin ≥ 0.8 and mean Δ ≥ +0.2 at 3 runs; guards (≥ 0.8 without the plugin) are left out of Δ.",
        "",
        "- x4-demo: known scores lower with the plugin than without (flagged)",
        "",
      ].join("\n"),
    );
  });
});
