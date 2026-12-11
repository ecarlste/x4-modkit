// A paid run of the eval suites under evals/, then the pass bar over its report (spec "Evals").
// Usage: npm run evals -- <suite>... | --case <name> | --tag <tag> | --all  [options]
//   e.g. npm run evals -- game-test-runner            1 run per case, after you confirm the session count
//        npm run evals -- x4-aiscripts --runs 3      the run whose summary a PR pastes
//
// Every run is a real model call on your credentials. Runs only on demand, never in CI on push or PR.
// A run names what it covers and is small unless asked otherwise: --runs 1 and -j 1 by default (#171). It prints the
// session count and asks before starting (--yes answers for CI). When an earlier local report measured every selected
// case's without-plugin arm against the same case files, mocks, CLI and models, it reuses those runs and runs only
// the with-plugin arm (--fresh-baseline runs both). The report, report.html, fingerprints.json and summary.md land in
// evals/results/<timestamp>/ (gitignored). On Linux the CLI gets its own TMPDIR outside /tmp (#172). Before that
// folder goes, each run's trace is read for a sandbox that never started, an infrastructure failure (#218).

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, dirname, join, relative, sep } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { readEvalCases } from "../plugin/read.ts";
import { findBaselines, fingerprint, withBaselines, writeFingerprints, type Baseline, type RunMeta } from "./baseline.ts";
import { applyPassBar, failsBar, markInfrastructureFailures, PINNED, plural, summary, type EvalReport } from "./pass-bar.ts";

/** A command line that can't run: the message says why. */
export class UsageError extends Error {}

/** What one `npm run evals` invocation asked for, with the defaults applied. */
export type RunPlan = {
  /** Suite folders under `evals/`, selected through their cases' `suite:<folder>` tags. */
  suites: string[];
  all: boolean;
  caseGlob?: string;
  tags: string[];
  runs: number;
  concurrency: number;
  model: string;
  judgeModel: string;
  maxCostUsd: string;
  keepTemp: boolean;
  yes: boolean;
  freshBaseline: boolean;
};

const OPTIONS = {
  all: { type: "boolean" },
  yes: { type: "boolean", short: "y" },
  "fresh-baseline": { type: "boolean" },
  case: { type: "string" },
  tag: { type: "string", multiple: true },
  runs: { type: "string" },
  concurrency: { type: "string", short: "j" },
  model: { type: "string" },
  "judge-model": { type: "string" },
  "max-cost-usd": { type: "string" },
  "keep-temp": { type: "boolean" },
} as const;

/** `argv` as a plan, given the suites that exist. Throws `UsageError` for anything it can't run. */
export function parseRunArgs(argv: string[], suites: string[]): RunPlan {
  let parsed;
  try {
    parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
  const { values: v, positionals } = parsed;
  const unknown = positionals.filter((s) => !suites.includes(s));
  if (unknown.length) throw new UsageError(`No suite ${unknown.join(", ")}. The suites are: ${suites.join(", ")}.`);
  const tags = v.tag ?? [];
  if (v.all && (positionals.length || v.case || tags.length)) throw new UsageError("--all runs every case: name no suite, --case or --tag with it.");
  if (!v.all && !positionals.length && !v.case && !tags.length) {
    throw new UsageError(`Name what to run: a suite (${suites.join(", ")}), --case <name>, --tag <tag>, or --all for every suite.`);
  }
  // The CLI keeps a case carrying any one of the tags, so a suite's tag and yours would widen the run, not narrow it.
  if (positionals.length && tags.length) throw new UsageError("A suite and --tag can't be combined: the CLI would run cases matching either. Use --case to narrow a suite.");
  return {
    suites: positionals,
    all: v.all ?? false,
    ...(v.case !== undefined && { caseGlob: v.case }),
    tags,
    runs: count("--runs", v.runs ?? "1"),
    concurrency: count("--concurrency", v.concurrency ?? "1"),
    model: v.model ?? PINNED.model,
    judgeModel: v["judge-model"] ?? PINNED.judgeModel,
    maxCostUsd: v["max-cost-usd"] ?? "10",
    keepTemp: v["keep-temp"] ?? false,
    yes: v.yes ?? false,
    freshBaseline: v["fresh-baseline"] ?? false,
  };
}

function count(flag: string, text: string): number {
  const n = Number(text);
  if (!Number.isInteger(n) || n < 1) throw new UsageError(`${flag} takes a whole number of 1 or more, not ${text}.`);
  return n;
}

/** One eval case: its name as the CLI reports it, its suite folder, its folder and its tags. */
export type CaseInfo = { name: string; suite: string; dir: string; tags: string[] };

export function evalCases(evalsDir: string): CaseInfo[] {
  return readEvalCases(evalsDir).map(({ path, frontmatter, tags }) => {
    const dir = dirname(path);
    const named = "data" in frontmatter && typeof frontmatter.data.name === "string" ? frontmatter.data.name : undefined;
    return { name: named ?? basename(dir), suite: relative(evalsDir, dir).replaceAll("\\", "/").split("/")[0]!, dir, tags };
  });
}

/** The cases the CLI will run for `plan`, filtered as the CLI filters: a `*`/`?` glob over the name, any one tag. */
export function selectCases(cases: CaseInfo[], plan: RunPlan): CaseInfo[] {
  const glob = plan.caseGlob && new RegExp(`^${plan.caseGlob.replace(/[.+^${}()|[\]\\]/g, "\\$&").replaceAll("*", ".*").replaceAll("?", ".")}$`);
  const tags = [...plan.tags, ...plan.suites.map((s) => `suite:${s}`)];
  return cases.filter((c) => (!glob || glob.test(c.name)) && (!tags.length || c.tags.some((t) => tags.includes(t))));
}

/** The `claude` arguments for `plan` writing to `outputDir`, with or without the no-plugin baseline arm. */
export function evalArgs(plan: RunPlan, ablation: "with-without" | "none", outputDir: string): string[] {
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
    "--ablation",
    ablation,
    "--runs",
    String(plan.runs),
    "--concurrency",
    String(plan.concurrency),
    "--max-cost-usd",
    plan.maxCostUsd,
    "--model",
    plan.model,
    "--judge-model",
    plan.judgeModel,
    ...(plan.caseGlob !== undefined ? ["--case", plan.caseGlob] : []),
    ...[...plan.tags, ...plan.suites.map((s) => `suite:${s}`)].flatMap((t) => ["--tag", t]),
    ...(plan.keepTemp ? ["--keep-temp"] : []),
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
  /** The repo root: the CLI runs here, on `evals/` under it. */
  root: string;
  outputDir: string;
  log: (text: string) => void;
  /** Asks the question and resolves to the answer; not called with --yes. */
  confirm: (question: string) => Promise<boolean>;
  /** The environment the CLI starts from; `process.env` by default. */
  env?: NodeJS.ProcessEnv;
  /** `process.platform` by default. */
  platform?: NodeJS.Platform;
  /** Test seam: the longest TMPDIR, in bytes, the run hands the CLI; `TMPDIR_MAX_BYTES` by default. */
  tmpdirMaxBytes?: number;
};

/** Where the eval sandbox denies writes, even inside the run's own folder (#172). */
const SANDBOX_DENIED = ["/tmp", "/var/tmp", "/dev/shm", "/run/shm"];

/**
 * The longest TMPDIR the CLI can take on Linux (#216). The CLI gives each session `<TMPDIR>/claude-eval-XXXXXX/tmp`
 * as its temp folder, and the sandbox listens on `<that>/claude-socks-<16 hex>.sock` (also `claude-http-…`, which
 * is shorter). A Unix socket path holds at most 107 bytes (sun_path is 108, with its NUL); past that the sandbox
 * fails to start, "Failed to create bridge sockets", for every Bash call.
 */
export const TMPDIR_MAX_BYTES = 107 - "/claude-eval-XXXXXX/tmp".length - "/claude-socks-0123456789abcdef.sock".length;

/** What `mkdtempSync` adds to the base: a separator and six characters. */
const TMPDIR_SUFFIX_BYTES = "/XXXXXX".length;

/**
 * On Linux, the folder under the user's cache that holds the CLI's TMPDIR, outside `SANDBOX_DENIED`; elsewhere
 * undefined. Every sandboxed Bash call failed to record its working directory under /tmp and reported exit code 1
 * after a command that exited 0 (#172; anthropics/claude-code#104631 and #114472). Delete this once #104631 ships a
 * fix, then check whether #170's workaround (the run cases' records placed by the scaffold, since the stand-in runner
 * can't write the workspace) can go too. Throws `UsageError` when the cache itself is under a denied folder, or when
 * the TMPDIR would be longer than `maxBytes`.
 */
function evalTmpdirBase(env: NodeJS.ProcessEnv, platform: NodeJS.Platform, maxBytes: number): string | undefined {
  if (platform !== "linux") return undefined;
  // Short names: the whole TMPDIR has to fit in `maxBytes` (#216).
  const base = join(env.XDG_CACHE_HOME || join(env.HOME || homedir(), ".cache"), "x4mk");
  // As the Linux sandbox sees it: on Windows, where the tests also run, join spells it with backslashes.
  const posixBase = base.split(sep).join("/");
  const denied = SANDBOX_DENIED.find((d) => posixBase === d || posixBase.startsWith(`${d}/`));
  if (denied) {
    throw new UsageError(`The CLI's TMPDIR must be outside ${SANDBOX_DENIED.join(", ")}, but ${posixBase} is under ${denied}: set XDG_CACHE_HOME elsewhere (#172).`);
  }
  const bytes = Buffer.byteLength(posixBase) + TMPDIR_SUFFIX_BYTES;
  if (bytes > maxBytes) {
    throw new UsageError(
      `The CLI's TMPDIR, ${posixBase}/XXXXXX, would be ${bytes} bytes, over the ${maxBytes} the sandbox's socket paths leave room for, so every Bash call would fail: set XDG_CACHE_HOME to a shorter folder (#216).`,
    );
  }
  return base;
}

/**
 * Runs the selected cases and applies the bar. Returns 2 when nothing ran (a bad command line, or the run wasn't
 * confirmed), the CLI's exit code when it failed (load error, partial run), else the bar's.
 */
export async function runEvals({
  claude: [command, ...prefix],
  args,
  root,
  outputDir,
  log,
  confirm,
  env: baseEnv = process.env,
  platform = process.platform,
  tmpdirMaxBytes = TMPDIR_MAX_BYTES,
}: RunOptions): Promise<number> {
  if (!command) throw new Error("no claude command");
  const evalsDir = join(root, "evals");
  const cases = evalCases(evalsDir);
  let plan: RunPlan;
  try {
    plan = parseRunArgs(args, [...new Set(cases.map((c) => c.suite))].sort());
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    log(e.message);
    return 2;
  }
  let tmpBase: string | undefined;
  try {
    tmpBase = evalTmpdirBase(baseEnv, platform, tmpdirMaxBytes);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    log(e.message);
    return 2;
  }
  const selected = selectCases(cases, plan);
  if (!selected.length) {
    log("No eval case matches that selection.");
    return 2;
  }
  // An npm global install puts claude.cmd on PATH on Windows, which only a shell runs.
  const shell = platform === "win32" && prefix.length === 0;
  const env = withNodeFirstOnPath(baseEnv);

  const meta: RunMeta = { claudeVersion: claudeVersion(command, prefix, shell, env), model: plan.model, judgeModel: plan.judgeModel };
  const mocks = join(evalsDir, "mocks");
  const fingerprints = Object.fromEntries(selected.map((c) => [c.name, fingerprint(c.dir, mocks)]));
  const found = plan.freshBaseline ? new Map<string, Baseline>() : findBaselines(join(evalsDir, "results"), meta, fingerprints, plan.runs);
  const reuse = found.size === selected.length;

  const arms = reuse ? 1 : 2;
  const sessions = selected.length * plan.runs * arms;
  const bySuite = Map.groupBy(selected, (c) => c.suite);
  log(
    [
      `Selected ${selected.length} case${plural(selected.length)}: ${[...bySuite].map(([s, cs]) => `${s} (${cs.length})`).join(", ")}.`,
      baselineLine(plan, selected, found),
      `${selected.length} case${plural(selected.length)} × ${plan.runs} run${plural(plan.runs)} × ${arms} arm${plural(arms)} = ${sessions} agent session${plural(sessions)} on ${plan.model}, ` +
        `${plan.concurrency} at a time, plus judge votes on ${plan.judgeModel}. Cost ceiling: $${plan.maxCostUsd}.`,
    ].join("\n"),
  );
  if (!plan.yes && !(await confirm(`Start ${sessions} paid session${plural(sessions)}?`))) {
    log("Nothing ran.");
    return 2;
  }

  const tmp = tmpBase && (mkdirSync(tmpBase, { recursive: true }), mkdtempSync(`${tmpBase}${sep}`));
  if (tmp && plan.keepTemp) log(`The CLI's TMPDIR, kept: ${tmp}`);
  let cliCode: number;
  try {
    cliCode = await new Promise<number>((resolve, reject) => {
      const child = spawn(command, [...prefix, ...evalArgs(plan, reuse ? "none" : "with-without", outputDir)], {
        cwd: root,
        stdio: "inherit",
        // This Node's own folder first: a version manager's per-shell shim folder (fnm's, say) isn't visible inside the
        // eval sandbox, so without it `npx` isn't found there.
        env: tmp ? { ...env, TMPDIR: tmp } : env,
        shell,
      });
      child.on("error", reject);
      child.on("close", (code) => resolve(code ?? 1));
    });
    // The traces live under the TMPDIR, so read them before it goes (#218).
    markFromTraces(join(outputDir, "aggregate-result.json"));
  } finally {
    if (tmp && !plan.keepTemp) rmSync(tmp, { recursive: true, force: true });
  }
  const reportPath = join(outputDir, "aggregate-result.json");
  if (!existsSync(reportPath)) {
    log(`No report at ${reportPath}.`);
    return cliCode || 1;
  }
  let report = JSON.parse(readFileSync(reportPath, "utf8")) as EvalReport;
  if (reuse) {
    // The CLI's own report keeps only the with-plugin arm; the merged one is what the bar and later reuse read.
    renameSync(reportPath, join(outputDir, "aggregate-result.with-only.json"));
    report = withBaselines(report, found);
    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  }
  const ran = new Set(report.cases.map((c) => c.name));
  writeFingerprints(outputDir, { ...meta, cases: Object.fromEntries(Object.entries(fingerprints).filter(([name]) => ran.has(name))) });
  const results = applyPassBar(report);
  const text = summary(results, report);
  writeFileSync(join(outputDir, "summary.md"), text);
  log(text);
  return cliCode || (failsBar(results) ? 1 : 0);
}

/**
 * Marks, in the report at `reportPath`, each run whose trace shows its environment never started, so the mark
 * outlives the trace. Leaves the report as it is when there is none, or nothing to mark.
 */
function markFromTraces(reportPath: string): void {
  if (!existsSync(reportPath)) return;
  const report = JSON.parse(readFileSync(reportPath, "utf8")) as EvalReport;
  const marked = markInfrastructureFailures(report, (path) => (existsSync(path) ? readFileSync(path, "utf8") : undefined));
  // The CLI's own report carries no marks, so any mark is new.
  const anyMarked = marked.cases.some((c) => [...c.arms.with, ...(c.arms.without ?? [])].some((run) => run.infrastructureError));
  if (anyMarked) writeFileSync(reportPath, `${JSON.stringify(marked, null, 2)}\n`);
}

function baselineLine(plan: RunPlan, selected: CaseInfo[], found: Map<string, Baseline>): string {
  if (plan.freshBaseline) return "Baseline: --fresh-baseline, so both arms run.";
  if (found.size === selected.length) {
    const oldest = [...found.values()].map((b) => b.at).sort()[0]!.slice(0, 10);
    return `Baseline: reusing earlier without-plugin runs for every case (the oldest from ${oldest}), so only the with-plugin arm runs.`;
  }
  if (!found.size) return "Baseline: no earlier run matches these cases' files, CLI and models, so both arms run.";
  const missing = selected.filter((c) => !found.has(c.name)).map((c) => c.name);
  return (
    `Baseline: ${found.size} of ${selected.length} cases have one to reuse, but not ${missing.slice(0, 10).join(", ")}${missing.length > 10 ? ", ..." : ""}, ` +
    "so both arms run for all. Run those first with --case to reuse the rest next time."
  );
}

/** The CLI's version, e.g. `2.1.322`: a reused baseline must come from the same one. */
function claudeVersion(command: string, prefix: string[], shell: boolean, env: NodeJS.ProcessEnv): string {
  const { stdout, error } = spawnSync(command, [...prefix, "--version"], { encoding: "utf8", shell, env });
  if (error) throw error;
  const version = /\d+\.\d+\.\d+/.exec(stdout)?.[0];
  if (!version) throw new Error(`can't read the CLI's version from: ${stdout.trim()}`);
  return version;
}

/** Asks on the terminal; with none (CI), says to pass --yes and answers no. */
export async function askOnTerminal(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) {
    process.stdout.write("No terminal to confirm on: pass --yes to start without asking.\n");
    return false;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await rl.question(`${question} [y/N] `)).trim());
  } finally {
    rl.close();
  }
}

if (import.meta.main) {
  const stamp = new Date().toISOString().replaceAll(":", "-").replace(/\.\d+Z$/, "Z");
  process.exitCode = await runEvals({
    claude: ["claude"],
    args: process.argv.slice(2),
    root: process.cwd(),
    outputDir: join("evals", "results", stamp),
    log: (text) => process.stdout.write(text.endsWith("\n") ? text : `${text}\n`),
    confirm: askOnTerminal,
  });
}
