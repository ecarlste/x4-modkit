// In-game runs: a run of a test tier, which the harness extension drives, and a manual run, which a human plays
// without the harness. Both share one flow: lock, preflight, deploy, launch, record, clean up, judge.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  checkGameTests,
  checkLog,
  formatReport,
  inGameRunPassed,
  isModkitError,
  requireConfigKey,
  resolveConfig,
  resolveStack,
  summarizeStack,
  type LogCheckReport,
  type Stack,
} from "x4-modkit";
import { cleanUpLeftoverDeploy, deploy, formatCleanup, type CleanupReport, type DeploySource } from "./deploy.ts";
import { formatDuration } from "./duration.ts";
import { CouldNotRun, EXIT } from "./exit-codes.ts";
import { takeGameLock } from "./game-lock.ts";
import { HARNESS_ID, harnessFolder, writeRunParameters } from "./harness.ts";
import { catchInterrupts } from "./interrupt.ts";
import { launchAndWait, timings, type Launched } from "./launch.ts";
import { formatPreflight, HOLD_BUDGET_FIX, preflight, type PreflightResult } from "./preflight.ts";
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

/**
 * The shared flow. Inside the lock hold it copies the debug log into a new
 * run record and cleans the deploy up; after letting the lock go it checks
 * the log and writes the record's summary. SIGINT or SIGTERM kills the game
 * and runs the same steps, then ends the process by that signal.
 */
async function inGameRun(settings: RunnerSettings, options: InGameRunOptions, choice: TierChoice | undefined): Promise<number> {
  const { log } = options;
  const stack = await modStack(settings, options);
  const modFolder = stack.layers.find((l) => l.id === stack.top)!.folder;
  const what = choice === undefined ? "manual" : `run --tier ${choice.name}${choice.only ? " --only" : ""}`;
  const lock = await takeGameLock(settings.install, { what, settings: settings.lock, env: options.env, cwd: options.cwd, log });
  const heldAt = performance.now();
  const interrupts = catchInterrupts(log);
  let budget: number | undefined;
  try {
    let run: Run;
    try {
      const checked = preflight(settings, { cwd: options.cwd });
      if (checked.refusals.length || !checked.side) {
        log(formatPreflight(checked));
        return EXIT.couldNotRun;
      }
      const tier = choice && tierPlan(checked, choice);
      if (tier && tier.tier.hold !== "long") budget = checked.holdBudget;
      if (tier) log(formatEstimates(tier, checked.holdBudget!));
      const leftover = checked.leftoverDeploy && undoLeftoverDeploy(settings.install, log);
      if (interrupts.signal) return EXIT.couldNotRun;
      const profile = profileFolder(settings.profileRoot!, settings.profileId);
      const sources: DeploySource[] = [{ id: stack.top, folder: modFolder }];
      if (checked.testExtension) sources.push(testExtensionSource(checked.testExtension.folder, stack.top));
      if (tier) sources.push({ id: HARNESS_ID, folder: harnessFolder(), disable: true });
      prepareTestProfile(profile, stack, sources.slice(1).map((s) => s.id));
      const repo = repoState(modFolder);
      const deployed = deploy(settings.install, sources);
      try {
        if (tier) writeRunParameters(deployed.folders.find((f) => f.id === HARNESS_ID)!.folder, tier);
        log(`Deployed (run ${deployed.runId}):\n${deployed.folders.map((f) => `  ${f.source} to ${f.folder}`).join("\n")}`);
        if (interrupts.signal) return EXIT.couldNotRun;
        const env = { ...options.env, ...lock.childEnv(options.env) };
        const times = timings(options.env);
        const launched = await launchAndWait({
          side: checked.side,
          settings,
          logPath: join(profile, DEBUG_LOG),
          env,
          interrupts,
          log,
          timings: times,
          ...(tier && { watch: { marker: tier.plan.marker, killLimit: times.killLimit ?? tier.killLimit, gamestart: tier.tier.gamestart } }),
        });
        run = { ...launched, record: startRunRecord(settings.runArchive, stack.top, launched.runId, join(profile, DEBUG_LOG)) };
        if (tier) run.tier = tier;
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
    if (budget !== undefined && hold > budget) {
      log(`Warning: this run held the game lock ${formatDuration(hold)}, over the ${formatDuration(budget)} budget (X4_GAME_LOCK_BUDGET). ${HOLD_BUDGET_FIX}`);
    }
    return exit;
  } finally {
    interrupts.reraise();
  }
}

/** The tier to run from preflight's test extension, or why it can't run. */
function tierPlan(checked: PreflightResult, { name, only }: TierChoice): TierPlan {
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
function formatEstimates(run: TierPlan, budget: number): string {
  const long = run.tier.hold === "long";
  const against = long ? ` (hold="long": no budget)` : ` of the ${formatDuration(budget)} budget`;
  const lines = [`Kill limit ${formatDuration(run.killLimit)}, hold estimate ${formatDuration(run.holdEstimate)}${against}${run.partial ? ` (${ofTier(run)})` : ""}`];
  if (!long && run.holdEstimate > budget) {
    lines.push(`Warning: the hold estimate, ${formatDuration(run.holdEstimate)}, is over the ${formatDuration(budget)} budget (X4_GAME_LOCK_BUDGET). ${HOLD_BUDGET_FIX}`);
  }
  return lines.join("\n");
}

/** `"1 of tier fast's 2 tests"`. */
function ofTier({ plan, tier, selection }: Pick<TierPlan, "plan" | "tier" | "selection">): string {
  const count = tierTests(plan, tier).length;
  return `${selection.length} of tier ${tier.name}'s ${count} test${count === 1 ? "" : "s"}`;
}

/** A launch that ended, and the record it started. */
type Run = Launched & {
  record: { folder: string; runId: string };
  tier?: TierPlan;
  repo?: RepoState;
  leftoverDeploy?: CleanupReport;
};

/** Checks the record's log, writes its summary and prints the result. Returns the exit code. */
async function finishRecord(settings: RunnerSettings, stack: Stack, run: Run, hold: number, options: InGameRunOptions): Promise<number> {
  const { record, tier } = run;
  const logCopy = join(record.folder, RUN_LOG_FILE);
  const logReport = await checkLog({ cwd: options.cwd, env: options.env, pathHost: settings.host, path: logCopy });
  const gameTests = tier && (await checkGameTests({ cwd: options.cwd, env: options.env, pathHost: settings.host, path: logCopy, marker: tier.plan.marker }));
  const runTier: RunTier | undefined = tier && {
    name: tier.tier.name,
    gamestart: tier.tier.gamestart,
    timing: tier.tier.timing,
    ...(tier.partial && { selection: tier.selection }),
  };
  const summary: RunSummary = {
    schemaVersion: RUN_SUMMARY_VERSION,
    kind: tier ? "run" : "manual",
    runId: record.runId,
    profileId: settings.profileId,
    mod: stack.top,
    ...(run.repo && { repo: run.repo }),
    stack: summarizeStack(stack),
    gameVersion: stack.gameVersion,
    ...(runTier && { tier: runTier }),
    endReason: run.endReason,
    ...(run.hint !== undefined && { hint: run.hint }),
    ...(run.leftoverDeploy && { leftoverDeploy: run.leftoverDeploy }),
    started: run.started.toISOString(),
    ended: run.ended.toISOString(),
    hold,
    checks: { log: logReport, ...(gameTests && { gameTests }) },
  };
  writeRunSummary(record.folder, summary);
  const code = gameTests ? tierExit(run, logReport, gameTests, tier!.partial) : manualExit(run, logReport);
  writeRenderings(summary, code, options);
  if (options.json) {
    // stdout holds only the summary; the record's folder, which the summary doesn't name, goes with the progress.
    options.log(`Run record: ${record.folder}`);
    options.out(JSON.stringify(summary, null, 2));
  } else {
    options.out(
      [
        `Run record: ${record.folder}`,
        ...(runTier ? [`  Tier: ${runTier.name} (gamestart ${runTier.gamestart}, timing ${runTier.timing})`] : []),
        ...(tier?.partial ? [`  Partial run: ${ofTier(tier)} (${tier.selection.join(", ")}). It never passes as the tier's run.`] : []),
        `  End reason: ${run.endReason}${run.hint ? `. ${run.hint}` : ""}`,
        `  Held the game lock: ${formatDuration(hold)}`,
        ...(tier ? [] : [`  Attach your result: x4-mod-runner attach ${record.runId} --result pass|fail [--note <text>]`]),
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

/** Undoes a dead run's deploy and says what it did. Hold the game lock, with no X4 running. */
export function undoLeftoverDeploy(install: string, log: (text: string) => void): CleanupReport | undefined {
  const report = cleanUpLeftoverDeploy(install);
  if (report) log(`Undid a leftover deploy${report.runId ? ` (run ${report.runId})` : ""}:\n${formatCleanup(report)}`);
  return report;
}

/** The stack of the mod under test (`X4_MOD_PATH`) on the install. */
async function modStack(settings: RunnerSettings, options: InGameRunOptions): Promise<Stack> {
  try {
    const config = resolveConfig(options.cwd, { env: options.env, pathHost: settings.host });
    return await resolveStack(settings.install, requireConfigKey(config, "X4_MOD_PATH"));
  } catch (error) {
    if (isModkitError(error)) throw new CouldNotRun(error.message, { cause: error });
    throw error;
  }
}

/** The mod folder's commit and branch, and whether its working tree differs from the commit. */
function repoState(folder: string): RepoState | undefined {
  const git = (...args: string[]) => {
    const result = spawnSync("git", args, { cwd: folder, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return result.status === 0 ? result.stdout.trim() : undefined;
  };
  const commit = git("rev-parse", "HEAD");
  const status = git("status", "--porcelain", "--", ".");
  if (!commit || status === undefined) return undefined;
  return { commit, branch: git("rev-parse", "--abbrev-ref", "HEAD") ?? "HEAD", dirty: status !== "" };
}
