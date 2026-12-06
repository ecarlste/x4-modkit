import { spawnSync } from "node:child_process";
import { mkdtempDisposable, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { applyPassBar, type EvalReport } from "../evals/pass-bar.ts";

const script = join(import.meta.dirname, "../evals/pass-bar.ts");
/** A real report, from a free run of the x4-aiscripts suite at --runs 1 against a scripted stand-in for the API. */
const fixture = join(import.meta.dirname, "fixtures/aggregate-result.json");

type CaseScores = { with: number[]; without?: number[] };

/** An `aggregate-result.json` (schemaVersion 1) holding the given cases, each `<suite>/<case>` with per-run scores. */
function report(cases: Record<string, CaseScores>, extra: Partial<EvalReport> = {}): EvalReport {
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const run = (score: number) => ({ score, passed: score === 1, error: null, skippedPaidGraders: false });
  return {
    schemaVersion: 1,
    partial: false,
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
    const verdicts = applyPassBar(
      report({
        "x4-demo/a": { with: [1, 1, 1], without: [0.6, 0.6, 0.6] },
        "x4-demo/b": { with: [0.6, 0.6, 0.6], without: [0.6, 0.6, 0.6] },
      }),
    );
    expect(verdicts).toEqual([
      { suite: "x4-demo", withScore: 0.8, delta: 0.2, cases: 2, guards: [], flagged: [], problems: [] },
    ]);
  });

  test("a suite below 0.8 with the plugin, or below +0.2 Δ, misses the bar", () => {
    const verdicts = applyPassBar(
      report({
        "x4-low/a": { with: [0.7, 0.7, 0.7], without: [0, 0, 0] },
        "x4-flat/a": { with: [0.9, 0.9, 0.9], without: [0.75, 0.75, 0.75] },
      }),
    );
    expect(verdicts.map(({ suite, problems }) => ({ suite, problems }))).toEqual([
      { suite: "x4-low", problems: ["mean with-plugin score 0.70 is below 0.8"] },
      { suite: "x4-flat", problems: ["mean Δ +0.15 is below +0.2"] },
    ]);
  });

  test("a case scoring lower with the plugin than without is flagged", () => {
    const [verdict] = applyPassBar(
      report({
        "x4-demo/helps": { with: [1, 1, 1], without: [0, 0, 0] },
        "x4-demo/hurts": { with: [0.5, 0.5, 0.5], without: [0.75, 0.75, 0.75] },
      }),
    );
    expect(verdict?.flagged).toEqual(["hurts"]);
  });

  test("a case at 0.8 or more without the plugin is a regression guard, left out of Δ", () => {
    const [verdict] = applyPassBar(
      report({
        "x4-demo/taught": { with: [1, 1, 1], without: [0.5, 0.5, 0.5] },
        "x4-demo/known": { with: [1, 1, 1], without: [1, 1, 1] },
      }),
    );
    expect(verdict).toMatchObject({ withScore: 1, delta: 0.5, guards: ["known"], problems: [] });
  });

  test("a guard that drops with the plugin is still flagged", () => {
    const [verdict] = applyPassBar(
      report({
        "x4-demo/taught": { with: [1, 1, 1], without: [0, 0, 0] },
        "x4-demo/known": { with: [0.8, 0.8, 0.8], without: [1, 1, 1] },
      }),
    );
    expect(verdict).toMatchObject({ guards: ["known"], flagged: ["known"] });
  });

  test("a suite whose every case is a guard has no Δ to measure, and misses the bar", () => {
    const [verdict] = applyPassBar(report({ "x4-demo/known": { with: [1, 1, 1], without: [0.9, 0.9, 0.9] } }));
    expect(verdict).toMatchObject({ delta: null, problems: ["every case scores 0.8 or more without the plugin: no Δ to measure"] });
  });

  test("a case run fewer than three times isn't measured against the bar", () => {
    const [verdict] = applyPassBar(report({ "x4-demo/a": { with: [1], without: [0] } }));
    expect(verdict?.problems).toEqual(["a: ran 1 time with the plugin; the bar is measured at 3 runs"]);
  });

  test("a report without the no-plugin arm has no Δ, and misses the bar", () => {
    const [verdict] = applyPassBar(report({ "x4-demo/a": { with: [1, 1, 1] } }));
    expect(verdict?.problems).toEqual(["a: no without-plugin arm; run with the default --ablation with-without"]);
  });

  test("a partial report misses the bar in every suite", () => {
    const verdicts = applyPassBar(
      report(
        { "x4-demo/a": { with: [1, 1, 1], without: [0, 0, 0] }, "x4-other/a": { with: [1, 1, 1], without: [0, 0, 0] } },
        { partial: true, partialReason: "cost ceiling reached" },
      ),
    );
    expect(verdicts.map((v) => v.problems)).toEqual([
      ["the report is partial (cost ceiling reached)"],
      ["the report is partial (cost ceiling reached)"],
    ]);
  });

  test("a real report's cases group into their suite", async () => {
    const real = JSON.parse(await readFile(fixture, "utf8")) as EvalReport;
    expect(applyPassBar(real).map((v) => [v.suite, v.cases])).toEqual([["x4-aiscripts", 6]]);
  });
});

describe("the pass-bar script", () => {
  const run = (path: string) => spawnSync(process.execPath, [script, path], { encoding: "utf8" });

  test("exits 1 and names each problem when a suite misses the bar", () => {
    const { status, stdout } = run(fixture);
    expect(status).toBe(1);
    expect(stdout).toContain("| x4-aiscripts |");
    expect(stdout).toContain("burst-counts-turrets: ran 1 time with the plugin; the bar is measured at 3 runs");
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
        "| Suite | With plugin | Δ | Cases | Guards | Verdict |",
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
