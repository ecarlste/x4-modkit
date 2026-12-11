// Reusing an earlier run's without-plugin arm (#171). That arm never loads the plugin, so its score depends only on
// the case's own files, the shared mocks, the agent and judge models and the CLI. When all of those match an earlier
// local report, its without-plugin runs stand in for a new run of that arm.

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { runInfrastructureError, type EvalReport, type EvalRun } from "./pass-bar.ts";

/** What a run's without-plugin arm depends on besides each case's files. */
export type RunMeta = { claudeVersion: string; model: string; judgeModel: string };

/** `fingerprints.json`, beside each run's report: what its without-plugin runs were measured against. */
export type Fingerprints = RunMeta & { cases: Record<string, string> };

/** One case's earlier without-plugin runs: when they ran, and the runs. */
export type Baseline = { at: string; runs: EvalRun[] };

export const FINGERPRINTS = "fingerprints.json";

/** A hash of every file under the case's folder and the shared mocks folder, paths included, in a stable order. */
export function fingerprint(caseDir: string, mocksDir: string): string {
  const hash = createHash("sha256");
  for (const [label, dir] of [
    ["case", caseDir],
    ["mocks", mocksDir],
  ] as const) {
    if (!existsSync(dir)) continue;
    const files = readdirSync(dir, { withFileTypes: true, recursive: true })
      .filter((e) => e.isFile())
      .map((e) => join(e.parentPath, e.name))
      .map((path) => [relative(dir, path).replaceAll("\\", "/"), path] as const)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    for (const [rel, path] of files) {
      hash.update(`${label}/${rel}\0`);
      hash.update(readFileSync(path));
      hash.update("\0");
    }
  }
  return hash.digest("hex");
}

/**
 * For each wanted case, the without-plugin runs of the newest report under `resultsDir` that measured the same
 * fingerprint with the same CLI and models, at least `runs` of them, none failed and every one started (#218). A
 * report that itself reused a baseline passes on when that baseline ran. Cases with no such report are left out.
 */
export function findBaselines(resultsDir: string, meta: RunMeta, wanted: Record<string, string>, runs: number): Map<string, Baseline> {
  const found = new Map<string, Baseline>();
  if (!existsSync(resultsDir)) return found;
  const newestFirst = readdirSync(resultsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
    .reverse();
  for (const name of newestFirst) {
    const fingerprints = readJson<Fingerprints>(join(resultsDir, name, FINGERPRINTS));
    const report = readJson<EvalReport>(join(resultsDir, name, "aggregate-result.json"));
    if (!fingerprints || !report) continue;
    if (fingerprints.claudeVersion !== meta.claudeVersion || fingerprints.model !== meta.model || fingerprints.judgeModel !== meta.judgeModel) {
      continue;
    }
    for (const c of report.cases) {
      if (found.has(c.name) || wanted[c.name] === undefined || fingerprints.cases[c.name] !== wanted[c.name]) continue;
      const without = c.arms.without ?? [];
      if (without.length < runs || without.some((r) => r.error !== null || runInfrastructureError(r))) continue;
      const at = report.reusedBaselines?.[c.name] ?? report.startedAt ?? name;
      found.set(c.name, { at, runs: without });
    }
  }
  return found;
}

/** `report`, a with-plugin-only run, with each case's without-plugin runs and aggregates taken from its baseline. */
export function withBaselines(report: EvalReport, baselines: Map<string, Baseline>): EvalReport {
  const reusedBaselines: Record<string, string> = {};
  const cases = report.cases.map((c) => {
    const baseline = baselines.get(c.name);
    if (!baseline) return c;
    reusedBaselines[c.name] = baseline.at;
    const scoreWithout = mean(baseline.runs.map((r) => r.score));
    return {
      ...c,
      arms: { ...c.arms, without: baseline.runs },
      aggregates: {
        ...c.aggregates,
        scoreWithout,
        passRateWithout: mean(baseline.runs.map((r) => (r.passed ? 1 : 0))),
        delta: c.aggregates.score - scoreWithout,
      },
    };
  });
  return { ...report, cases, reusedBaselines };
}

export function writeFingerprints(outputDir: string, fingerprints: Fingerprints): void {
  writeFileSync(join(outputDir, FINGERPRINTS), `${JSON.stringify(fingerprints, null, 2)}\n`);
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function readJson<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return null;
  }
}
