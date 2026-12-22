// In-game runs: a run of a test tier, which the harness extension drives, and a manual run, which a human plays
// without the harness. Both share one flow: lock, preflight, deploy, launch, record, clean up, judge.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  checkGameTests,
  checkLog,
  formatReport,
  inGameRunPassed,
  requireConfigKey,
  resolveStack,
  summarizeStack,
  type CheckStackOptions,
  type LogCheckReport,
  type PathHost,
  type Stack,
} from "x4-modkit";
import { cleanUpLeftoverDeploy, deploy, formatCleanup, type CleanupReport, type Deploy, type DeploySource } from "./deploy.ts";
import { formatDuration } from "./duration.ts";
import { asCouldNotRun, CouldNotRun, EXIT } from "./exit-codes.ts";
import { takeGameLock } from "./game-lock.ts";
import { git } from "./git.ts";
import { HARNESS_ID, harnessFolder, writeRunParameters } from "./harness.ts";
import { catchInterrupts } from "./interrupt.ts";
import { launchAndWait, timings, type Launched, type Watch } from "./launch.ts";
import { againstBudget, formatPreflight, overBudget, preflight, type PreflightResult } from "./preflight.ts";
import { contentId, DEBUG_LOG, prepareTestProfile, profileFolder } from "./profile.ts";
import { junitReport, markdownReport } from "./run-reports.ts";
import { RUN_LOG_FILE, RUN_SUMMARY_VERSION, startRunRecord, writeRunSummary, type RepoState, type RunSummary, type RunTier } from "./run-record.ts";
import type { RunnerSettings } from "./settings.ts";
import { holdEstimate, killLimit, tierTests, type DeclaredTier, type TestPlan } from "./tests-xml.ts";

export type InGameRunOptions = {
  cwd: string;
  env: Record<string, string | undefined>;
  /** The run's result: the record's path and its checks, or the summary as JSON. */
  out: (text: string) => void;
  /** Progress, for the human. */
  log: (text: string) => void;
  /**
   * Content ids of more layers whose log lines the log check judges, besides
   * the mod and its test extension: the layers the mod patches. Each must be
   * a layer of the mod's stack, so that it is loaded and owns its lines.
   */
  judge?: string[];
  /** Print the summary as JSON instead of the readable result. */
  json?: boolean;
  /** Write the record's JUnit rendering to this path (relative to `cwd`). */
  junit?: string;
  /** Write the record's Markdown rendering to this path (relative to `cwd`). */
  markdown?: string;
};

/**
 * A manual run: takes the game lock, undoes any leftover deploy, prepares the
 * test profile, deploys the mod and the repo's test extension (without the
 * harness), launches the game and waits for the human to quit. Returns the
 * exit code: 0 the log passed, 1 it failed, 2 the game couldn't run or the log
 * couldn't be checked.
 */
export async function manualRun(settings: RunnerSettings, options: InGameRunOptions): Promise<number> {
  return await inGameRun(settings, options, undefined);
}

/**
 * A run of test tier `tierName`: as a manual run, plus the harness extension
 * with this run's parameters, ending on the harness's `run end` or the kill
 * limit, and judged by both the `log` and `game-tests` checks. Returns the
 * exit code: 0 both passed, 1 tests or the log failed (or the run ended
 * otherwise than normally), 2 it couldn't run.
 */
export async function tierRun(settings: RunnerSettings, tier: TierChoice, options: InGameRunOptions): Promise<number> {
  return await inGameRun(settings, options, tier);
}

/** The tier a run names, and with `only` the ids of a partial run's selection. */
export type TierChoice = { name: string; only?: string[] };

/**
 * What a tier run needs from preflight's `tests.xml`. `partial`: the selection is `--only`'s, not the whole tier.
 * The kill limit and hold estimate (ms) cover the selected tests only.
 */
type TierPlan = { plan: TestPlan; tier: DeclaredTier; selection: string[]; partial: boolean; killLimit: number; holdEstimate: number };

/** Where a run's log copy is, as the log and game-tests checks take it. */
type LogSource = { cwd: string; env: Record<string, string | undefined>; pathHost: PathHost; path: string };

/** What sets a manual run and a tier run apart, past preflight. */
type RunKind = {
  kind: RunSummary["kind"];
  /** The hold budget the measured hold warns against; none for a manual run or a `hold="long"` tier. */
  budget: number | undefined;
  /** What to deploy beside the mod and the repo's test extension. */
  extraSources: DeploySource[];
  /** Readies the deploy for launch. */
  configure(deployed: Deploy): void;
  /** What the launch watches for, given the timings' kill limit override. */
  watch(killLimitOverride: number | undefined): Watch | undefined;
  /** The summary's `tier`. */
  runTier: RunTier | undefined;
  /** The game-tests check, for a tier run. */
  checkGameTests(source: LogSource): Promise<LogCheckReport | undefined>;
  exit(run: Run, log: LogCheckReport, gameTests: LogCheckReport | undefined): number;
  /** The readable result's lines about the kind, after the record's path and before its end reason. */
  headLines: string[];
  /** The readable result's lines about the kind, after the hold. */
  tailLines(runId: string): string[];
};

/** A manual run: the human plays and quits, then attaches a result. */
const MANUAL: RunKind = {
  kind: "manual",
  budget: undefined,
  extraSources: [],
  configure: () => {},
  watch: () => undefined,
  runTier: undefined,
  checkGameTests: async () => undefined,
  exit: (run, log) => manualExit(run, log),
  headLines: [],
  tailLines: (runId) => [`  Attach your result: x4-mod-runner attach ${runId} --result pass|fail [--note <text>]`],
};

/** A tier run: the harness runs `planned`'s selection, and the game-tests check judges it with the log check. */
function tierKind(planned: TierPlan, budget: number): RunKind {
  const { plan, tier, partial, selection } = planned;
  const runTier: RunTier = { name: tier.name, gamestart: tier.gamestart, timing: tier.timing, ...(partial && { selection }) };
  return {
    kind: "run",
    budget: tier.hold === "long" ? undefined : budget,
    extraSources: [{ id: HARNESS_ID, folder: harnessFolder(), disable: true }],
    configure: (deployed) => writeRunParameters(deployed.folders.find((f) => f.id === HARNESS_ID)!.folder, planned),
    watch: (killLimitOverride) => ({ marker: plan.marker, killLimit: killLimitOverride ?? planned.killLimit, gamestart: tier.gamestart }),
    runTier,
    checkGameTests: async (source) => await checkGameTests({ ...source, marker: plan.marker }),
    exit: (run, log, gameTests) => tierExit(run, log, gameTests!, partial),
    headLines: [
      `  Tier: ${runTier.name} (gamestart ${runTier.gamestart}, timing ${runTier.timing})`,
      ...(partial ? [`  Partial run: ${ofTier(planned)} (${selection.join(", ")}). It never passes as the tier's run.`] : []),
    ],
    tailLines: () => [],
  };
}

/**
 * The shared flow. Inside the lock hold it copies the debug log into a new
 * run record and cleans the deploy up; after letting the lock go it checks
 * the log and writes the record's summary. SIGINT or SIGTERM kills the game
 * and runs the same steps, then ends the process by that signal.
 */
async function inGameRun(settings: RunnerSettings, options: InGameRunOptions, choice: TierChoice | undefined): Promise<number> {
  const { log } = options;
  const stack = await modStack(settings);
  const modFolder = topLayerFolder(stack);
  const notInStack = options.judge?.find((id) => !stack.layers.some((l) => l.id === id));
  if (notInStack !== undefined) {
    throw new CouldNotRun(`--judge ${notInStack}: not a layer of the mod's stack (${stack.layers.map((l) => l.id).join(", ")}). It takes content ids of layers the mod loads.`);
  }
  const what = choice === undefined ? "manual" : `run --tier ${choice.name}${choice.only ? " --only" : ""}`;
  const lock = await takeGameLock(settings.install, { what, settings: settings.lock, env: options.env, cwd: options.cwd, log });
  const heldAt = performance.now();
  const interrupts = catchInterrupts(log);
  try {
    let run: Run;
    try {
      const checked = preflight(settings);
      if (checked.refusals.length || !checked.side) {
        log(formatPreflight(checked));
        return EXIT.couldNotRun;
      }
      let kind = MANUAL;
      if (choice) {
        const planned = planTier(checked, choice);
        log(formatEstimates(planned, settings.holdBudget));
        kind = tierKind(planned, settings.holdBudget);
      }
      const leftover = checked.leftoverDeploy && undoLeftoverDeploy(settings.install, log);
      if (interrupts.signal) return EXIT.couldNotRun;
      const profile = profileFolder(settings.profileRoot!, settings.profileId);
      const sources: DeploySource[] = [{ id: stack.top, folder: modFolder }];
      if (checked.testExtension) sources.push(testExtensionSource(checked.testExtension.folder, stack.top));
      const judged = [...sources];
      sources.push(...kind.extraSources);
      prepareTestProfile(profile, stack, sources.slice(1).map((s) => s.id));
      const repo = repoState(modFolder, options.env);
      const deployed = deploy(settings.install, sources);
      try {
        kind.configure(deployed);
        log(`Deployed (run ${deployed.runId}):\n${deployed.folders.map((f) => `  ${f.source} to ${f.folder}`).join("\n")}`);
        if (interrupts.signal) return EXIT.couldNotRun;
        const env = { ...options.env, ...lock.childEnv(options.env) };
        const times = timings(options.env);
        const watch = kind.watch(times.killLimit);
        const launched = await launchAndWait({
          side: checked.side,
          settings,
          logPath: join(profile, DEBUG_LOG),
          env,
          interrupts,
          log,
          timings: times,
          ...(watch && { watch }),
        });
        run = { ...launched, kind, judged, judge: [...new Set([...judged.map((s) => s.id), ...(options.judge ?? [])])], record: startRunRecord(settings.runArchive, stack.top, launched.runId, join(profile, DEBUG_LOG)) };
        if (repo) run.repo = repo;
        if (leftover) run.leftoverDeploy = leftover;
      } finally {
        log(`Cleaned up the deploy:\n${formatCleanup(deployed.cleanup())}`);
      }
    } finally {
      lock.release();
    }
    const hold = Math.round(performance.now() - heldAt);
    const exit = await finishRecord(settings, stack, run, hold, options);
    // The budget only warns: never a refusal, never another exit code. Manual runs and hold="long" tiers have none.
    const { budget } = run.kind;
    if (budget !== undefined && hold > budget) log(`Warning: ${overBudget(`this run held the game lock ${formatDuration(hold)},`, budget)}`);
    return exit;
  } finally {
    interrupts.reraise();
  }
}

/** The tier to run from preflight's test extension, or why it can't run. */
function planTier(checked: PreflightResult, { name, only }: TierChoice): TierPlan {
  const plan = checked.testExtension?.plan;
  if (!plan) throw new CouldNotRun(`run --tier needs a test extension: a folder in the repo with content.xml and tests.xml`);
  const tier = plan.tiers.find((t) => t.name === name);
  if (!tier) throw new CouldNotRun(`No tier ${JSON.stringify(name)} in ${join(checked.testExtension!.folder, "tests.xml")}: it declares ${plan.tiers.map((t) => t.name).join(", ")}`);
  const ids = tierTests(plan, tier).map((t) => t.id);
  const unknown = only?.find((id) => !ids.includes(id));
  if (unknown !== undefined) throw new CouldNotRun(`No test ${JSON.stringify(unknown)} in tier ${name}: --only takes ids of the tier's tests (${ids.join(", ")})`);
  const selection = only ? ids.filter((id) => only.includes(id)) : ids;
  return {
    plan,
    tier,
    selection,
    partial: only !== undefined,
    killLimit: killLimit(plan, tier, selection),
    holdEstimate: holdEstimate(plan, tier, selection),
  };
}

/**
 * The run's kill limit and hold estimate against the budget, and for a partial run how much of the tier it runs;
 * then a warning when the estimate is over the budget, unless the tier is `hold="long"`.
 */
function formatEstimates(planned: TierPlan, budget: number): string {
  const lines = [
    `Kill limit ${formatDuration(planned.killLimit)}, hold estimate ${formatDuration(planned.holdEstimate)}${againstBudget(planned.tier, budget)}${planned.partial ? ` (${ofTier(planned)})` : ""}`,
  ];
  if (planned.tier.hold !== "long" && planned.holdEstimate > budget) {
    lines.push(`Warning: ${overBudget(`the hold estimate, ${formatDuration(planned.holdEstimate)}, is`, budget)}`);
  }
  return lines.join("\n");
}

/** `"1 of tier fast's 2 tests"`. */
function ofTier({ plan, tier, selection }: Pick<TierPlan, "plan" | "tier" | "selection">): string {
  const count = tierTests(plan, tier).length;
  return `${selection.length} of tier ${tier.name}'s ${count} test${count === 1 ? "" : "s"}`;
}

/** A launch that ended, what kind of run it was, and the record it started. */
type Run = Launched & {
  kind: RunKind;
  /** The layers the log check's stack is built from: the mod and its test extension. */
  judged: DeploySource[];
  /** The content ids whose log lines the log check judges: `judged`'s and `--judge`'s, all layers of the mod's stack. */
  judge: string[];
  record: { folder: string; runId: string };
  repo?: RepoState;
  leftoverDeploy?: CleanupReport;
};

/** Checks the record's log, writes its summary and prints the result. Returns the exit code. */
async function finishRecord(settings: RunnerSettings, stack: Stack, run: Run, hold: number, options: InGameRunOptions): Promise<number> {
  const { record, kind } = run;
  const source: LogSource = { cwd: options.cwd, env: options.env, pathHost: settings.host, path: join(record.folder, RUN_LOG_FILE) };
  const logReport = await checkLog({ ...source, stack: logStack(run.judged), judge: run.judge, unowned: "info" });
  const gameTests = await kind.checkGameTests(source);
  const summary: RunSummary = {
    schemaVersion: RUN_SUMMARY_VERSION,
    kind: kind.kind,
    runId: record.runId,
    profileId: settings.profileId,
    mod: stack.top,
    ...(run.repo && { repo: run.repo }),
    stack: summarizeStack(stack),
    gameVersion: stack.gameVersion,
    ...(kind.runTier && { tier: kind.runTier }),
    endReason: run.endReason,
    ...(run.hint !== undefined && { hint: run.hint }),
    ...(run.leftoverDeploy && { leftoverDeploy: run.leftoverDeploy }),
    started: run.started.toISOString(),
    ended: run.ended.toISOString(),
    hold,
    checks: { log: logReport, ...(gameTests && { gameTests }) },
  };
  writeRunSummary(record.folder, summary);
  const code = kind.exit(run, logReport, gameTests);
  writeRenderings(summary, code, options);
  if (options.json) {
    // stdout holds only the summary; the record's folder, which the summary doesn't name, goes with the progress.
    options.log(`Run record: ${record.folder}`);
    options.out(JSON.stringify(summary, null, 2));
  } else {
    options.out(
      [
        `Run record: ${record.folder}`,
        ...kind.headLines,
        `  End reason: ${run.endReason}${run.hint ? `. ${run.hint}` : ""}`,
        `  Held the game lock: ${formatDuration(hold)}`,
        ...kind.tailLines(record.runId),
        formatReport(logReport),
        ...(gameTests ? [formatReport(gameTests)] : []),
      ].join("\n"),
    );
  }
  return code;
}

/** Writes the `--junit` and `--markdown` renderings the options ask for, creating their folders. */
function writeRenderings(summary: RunSummary, code: number, options: InGameRunOptions): void {
  const write = (path: string, text: string) => {
    const target = resolve(options.cwd, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
    options.log(`Wrote ${target}`);
  };
  if (options.junit !== undefined) write(options.junit, junitReport(summary));
  if (options.markdown !== undefined) write(options.markdown, markdownReport(summary, code));
}

function manualExit(run: Run, log: LogCheckReport): number {
  if (run.endReason !== "normal") return EXIT.couldNotRun;
  return log.status === "pass" ? EXIT.passed : log.status === "fail" ? EXIT.failed : EXIT.couldNotRun;
}

/**
 * A tier run that launched and ended otherwise than normally failed; one that couldn't launch or be checked couldn't run.
 * A partial run never passes: at best its selected tests passed, which says nothing of the whole tier.
 */
function tierExit(run: Run, log: LogCheckReport, gameTests: LogCheckReport, partial: boolean): number {
  if (run.endReason === "launch-failed" || run.endReason === "interrupted") return EXIT.couldNotRun;
  if (log.status === "not-checked" || gameTests.status === "not-checked") return EXIT.couldNotRun;
  return run.endReason === "normal" && inGameRunPassed({ log, gameTests, partial }) ? EXIT.passed : EXIT.failed;
}

/** The repo's test extension as the deploy takes it: under its content id, switched off for every profile. */
function testExtensionSource(folder: string, modId: string): DeploySource {
  const id = contentId(folder);
  if (id === undefined) throw new CouldNotRun(`The test extension's ${join(folder, "content.xml")} has no content id`);
  if (id === modId) throw new CouldNotRun(`The test extension ${folder} has the mod's own content id, ${id}: give it its own`);
  if (id === HARNESS_ID) throw new CouldNotRun(`The test extension ${folder} has the harness's content id, ${id}: give it its own`);
  return { id, folder, disable: true };
}

/**
 * The stack the log check names lines' owners from: the test extension, if
 * any, stacked on the mod from their own folders, so that both own their
 * lines. The harness the test extension depends on is left out: the run
 * deployed it and cleaned it up.
 */
function logStack([mod, testExtension]: DeploySource[]): CheckStackOptions {
  return testExtension ? { top: testExtension.folder, extraLayers: [mod!.folder], disabled: [HARNESS_ID] } : { top: mod!.folder };
}

/** Undoes a dead run's deploy and says what it did. Hold the game lock, with no X4 running. */
export function undoLeftoverDeploy(install: string, log: (text: string) => void): CleanupReport | undefined {
  const report = cleanUpLeftoverDeploy(install);
  if (report) log(`Undid a leftover deploy${report.runId ? ` (run ${report.runId})` : ""}:\n${formatCleanup(report)}`);
  return report;
}

/** The stack of the mod under test (`X4_MOD_PATH`) on the install. */
async function modStack(settings: RunnerSettings): Promise<Stack> {
  try {
    return await resolveStack(settings.install, requireConfigKey(settings.config, "X4_MOD_PATH"));
  } catch (error) {
    throw asCouldNotRun(error);
  }
}

/** The folder of the stack's top layer: the mod's. A resolved stack always holds its top. */
function topLayerFolder(stack: Stack): string {
  return stack.layers.find((l) => l.id === stack.top)!.folder;
}

/** The mod folder's commit and branch, and whether its working tree differs from the commit. */
function repoState(folder: string, env: Record<string, string | undefined>): RepoState | undefined {
  const commit = git(folder, env, "rev-parse", "HEAD");
  const status = git(folder, env, "status", "--porcelain", "--", ".");
  if (!commit || status === undefined) return undefined;
  return { commit, branch: git(folder, env, "rev-parse", "--abbrev-ref", "HEAD") ?? "HEAD", dirty: status !== "" };
}
