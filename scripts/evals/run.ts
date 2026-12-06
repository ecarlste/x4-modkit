// A paid run of the eval suites under evals/, then the pass bar over its report (spec "Evals").
// Usage: npm run evals [-- <claude plugin eval options>]   e.g. npm run evals -- --case narrow-handlers-first
//
// Every run is a real model call on your credentials. Runs only on demand, never in CI on push or PR.
// The report, report.html and summary.md land in evals/results/<timestamp>/ (gitignored).

import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { applyPassBar, summary, type EvalReport } from "./pass-bar.ts";

/** Defaults a caller can replace by passing the same option. The judge is pinned so a model update can't move a score. */
const DEFAULTS = { "--max-cost-usd": "10", "--model": "claude-opus-5-5", "--judge-model": "claude-haiku-5-5" };

/** The `claude` arguments for a run writing to `outputDir`, with the caller's `extra` options last. */
export function evalArgs(extra: string[], outputDir: string): string[] {
  const defaults = Object.entries(DEFAULTS).filter(([flag]) => !extra.includes(flag));
  return [
    "plugin",
    "eval",
    ".",
    "--eval-dir",
    "evals",
    "--trust-plugin",
    "--no-publish",
    // The pass bar decides, per suite; the CLI's own threshold is one overall score.
    "--threshold",
    "0",
    // Our own cases' scaffold scripts: the patch-reviewer cases build a git repo with a base commit and a change,
    // the x4-ingame-selftest cases a minimal test extension, the game-test-runner cases a mod repo and a run record.
    "--scaffold",
    // The patch reviewer reads its scope with git. Any Bash grant runs under the OS sandbox (bubblewrap and socat on Linux).
    // The game-test runner calls `npx -y x4-mod-runner@<pin>`, which the run cases' scaffolds answer with a stand-in
    // installed in the workspace's node_modules/, so it runs offline.
    // The x4-ingame-selftest cases write and edit the test extension's files; each case's allowed_tools still decides.
    "--allow-tools",
    "Bash(git:*)",
    "Bash(npx:*)",
    "Write",
    "Edit",
    "--output-dir",
    outputDir,
    ...defaults.flat(),
    ...extra,
  ];
}

/** `env` with this Node's folder first on its PATH, under the key `env` already uses (Windows spells it `Path`). */
function withNodeFirstOnPath(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const key = Object.keys(env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
  return { ...env, [key]: [dirname(process.execPath), env[key]].filter(Boolean).join(delimiter) };
}

export type RunOptions = {
  /** The command that starts `claude`, then any arguments before ours. */
  claude: string[];
  args: string[];
  outputDir: string;
  log: (text: string) => void;
};

/** Runs the suites and applies the bar. Returns the CLI's exit code when it failed (load error, partial run), else the bar's. */
export async function runEvals({ claude: [command, ...prefix], args, outputDir, log }: RunOptions): Promise<number> {
  if (!command) throw new Error("no claude command");
  const cliCode = await new Promise<number>((resolve, reject) => {
    const child = spawn(command, [...prefix, ...evalArgs(args, outputDir)], {
      stdio: "inherit",
      // This Node's own folder first: a version manager's per-shell shim folder (fnm's, say) isn't visible inside the
      // eval sandbox, so without it `npx` isn't found there.
      env: withNodeFirstOnPath(process.env),
      // An npm global install puts claude.cmd on PATH on Windows, which only a shell runs.
      shell: process.platform === "win32" && prefix.length === 0,
    });
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? 1));
  });
  const reportPath = join(outputDir, "aggregate-result.json");
  if (!existsSync(reportPath)) {
    log(`No report at ${reportPath}.`);
    return cliCode || 1;
  }
  const results = applyPassBar(JSON.parse(readFileSync(reportPath, "utf8")) as EvalReport);
  const text = summary(results);
  writeFileSync(join(outputDir, "summary.md"), text);
  log(text);
  return cliCode || (results.some((v) => v.problems.length) ? 1 : 0);
}

if (import.meta.main) {
  const stamp = new Date().toISOString().replaceAll(":", "-").replace(/\.\d+Z$/, "Z");
  process.exitCode = await runEvals({
    claude: ["claude"],
    args: process.argv.slice(2),
    outputDir: join("evals", "results", stamp),
    log: (text) => process.stdout.write(text.endsWith("\n") ? text : `${text}\n`),
  });
}
