// A manual run: an in-game run a human plays, without the harness extension. Its log is checked and kept.
import { spawnSync, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { checkLog, formatReport, isModkitError, readLog, requireConfigKey, resolveConfig, resolveStack, summarizeStack, type Stack } from "x4-modkit";
import { cleanUpLeftoverDeploy, deploy, formatCleanup, type CleanupReport, type DeploySource } from "./deploy.ts";
import { formatDuration } from "./duration.ts";
import { CouldNotRun, EXIT } from "./exit-codes.ts";
import { takeGameLock } from "./game-lock.ts";
import { catchInterrupts, type Interrupts } from "./interrupt.ts";
import { formatPreflight, preflight } from "./preflight.ts";
import type { ProcessSide } from "./process.ts";
import { contentId, DEBUG_LOG, prepareTestProfile, profileFolder } from "./profile.ts";
import {
  localClock,
  RUN_LOG_FILE,
  RUN_SUMMARY_VERSION,
  runIdFromClock,
  startRunRecord,
  writeRunSummary,
  type EndReason,
  type RepoState,
  type RunSummary,
} from "./run-record.ts";
import type { RunnerSettings } from "./settings.ts";

/** How often the runner looks at a launched game: its exit first, then its log. */
export const POLL_MS = 2000;
/** How long a launched game has to start its log before the launch counts as failed. */
export const LAUNCH_LOG_MS = 60_000;

/** Why a launch with no log may have failed, and the fix. */
export const LAUNCH_FAILED_HINT =
  "The game wrote no debug log. An X4_EXE that hands the launch to Steam loses the runner's arguments: use a NoSteam copy or a DRM-free install. " +
  "Or X4_PROFILE_ROOT is wrong: the log goes to <profile root>/<test profile>.";

/** The arguments every launch passes. Contract. */
export function launchArgs(profileId: string): string[] {
  return ["-skipintro", "-debug", "all", "-logfile", DEBUG_LOG, "-scriptlogfiles", "-personalfolderid", profileId];
}

export type ManualRunOptions = {
  cwd: string;
  env: Record<string, string | undefined>;
  /** The run's result: the record's path and its log check, or the summary as JSON. */
  out: (text: string) => void;
  /** Progress, for the human. */
  log: (text: string) => void;
  /** Print the summary as JSON instead of the readable result. */
  json?: boolean;
};

/**
 * Takes the game lock, undoes any leftover deploy, prepares the test
 * profile, deploys the mod and the repo's test extension (without the
 * harness), launches the game and waits for the human to quit. Inside the hold it copies the
 * debug log into a new run record and cleans the deploy up; after letting the
 * lock go it checks the log and writes the record's summary. SIGINT or SIGTERM
 * kills the game and runs the same steps, then ends the process by that
 * signal. Returns the exit code: 0 the log passed, 1 it failed, 2 the game
 * couldn't run or the log couldn't be checked.
 */
export async function manualRun(settings: RunnerSettings, options: ManualRunOptions): Promise<number> {
  const { log } = options;
  const stack = await modStack(settings, options);
  const modFolder = stack.layers.find((l) => l.id === stack.top)!.folder;
  const lock = await takeGameLock(settings.install, { what: "manual", settings: settings.lock, env: options.env, cwd: options.cwd, log });
  const heldAt = performance.now();
  const interrupts = catchInterrupts(log);
  try {
    let run: Launched;
    try {
      const checked = preflight(settings, { cwd: options.cwd });
      if (checked.refusals.length || !checked.side) {
        log(formatPreflight(checked));
        return EXIT.couldNotRun;
      }
      const leftover = checked.leftoverDeploy && undoLeftoverDeploy(settings.install, log);
      if (interrupts.signal) return EXIT.couldNotRun;
      const profile = profileFolder(settings.profileRoot!, settings.profileId);
      const sources: DeploySource[] = [{ id: stack.top, folder: modFolder }];
      if (checked.testExtension) sources.push(testExtensionSource(checked.testExtension.folder, stack.top));
      prepareTestProfile(profile, stack, sources.slice(1).map((s) => s.id));
      const repo = repoState(modFolder);
      const deployed = deploy(settings.install, sources);
      try {
        log(`Deployed (run ${deployed.runId}):\n${deployed.folders.map((f) => `  ${f.source} to ${f.folder}`).join("\n")}`);
        if (interrupts.signal) return EXIT.couldNotRun;
        const env = { ...options.env, ...lock.childEnv(options.env) };
        run = await launchAndWait(checked.side, settings, join(profile, DEBUG_LOG), env, interrupts, log);
        run.record = startRunRecord(settings.runArchive, stack.top, run.runId, join(profile, DEBUG_LOG));
        if (repo) run.repo = repo;
        if (leftover) run.leftoverDeploy = leftover;
      } finally {
        log(`Cleaned up the deploy:\n${formatCleanup(deployed.cleanup())}`);
      }
    } finally {
      lock.release();
    }
    const hold = Math.round(performance.now() - heldAt);
    return await finishRecord(settings, stack, run, hold, options);
  } finally {
    interrupts.reraise();
  }
}

/** A launch that ended, and the record it started. */
type Launched = {
  started: Date;
  ended: Date;
  endReason: EndReason;
  hint?: string;
  /** From the log's clock, or the launch's when there is no log. */
  runId: string;
  record?: { folder: string; runId: string };
  repo?: RepoState;
  leftoverDeploy?: CleanupReport;
};

/**
 * Launches the game and waits for it to exit. Looks every {@link POLL_MS}:
 * the exit first, then the log. Kills the game on an interrupt, or when no
 * log appears within {@link LAUNCH_LOG_MS}.
 */
async function launchAndWait(
  side: ProcessSide,
  settings: RunnerSettings,
  logPath: string,
  env: Record<string, string | undefined>,
  interrupts: Interrupts,
  log: (text: string) => void,
): Promise<Launched> {
  const game = side.launch(launchArgs(settings.profileId), env);
  const started = new Date();
  let done = false;
  const exited = exitOf(game).then(() => {
    done = true;
  });
  interrupts.onSignal(() => side.stop(game));
  log(`Launched ${settings.exe} in test profile ${settings.profileId}. Play, then quit the game when you're done.`);
  let noLog = false;
  while (!done) {
    if (!existsSync(logPath) && Date.now() - started.getTime() > LAUNCH_LOG_MS) {
      noLog = true;
      side.stop(game);
      await exited;
      break;
    }
    const tick = new AbortController();
    await Promise.race([exited, sleep(POLL_MS, undefined, { signal: tick.signal }).catch(() => {})]);
    tick.abort();
  }
  const ended = new Date();
  const hasLog = !noLog && existsSync(logPath);
  const endReason: EndReason = interrupts.signal ? "interrupted" : hasLog ? "normal" : "launch-failed";
  log(`The game exited: ${endReason}.`);
  const header = hasLog ? await readLog(logPath).then((l) => l.header, () => undefined) : undefined;
  return {
    started,
    ended,
    endReason,
    ...(endReason === "launch-failed" && { hint: LAUNCH_FAILED_HINT }),
    runId: runIdFromClock(header?.started ?? localClock(started)),
  };
}

/** Checks the record's log, writes its summary and prints the result. Returns the exit code. */
async function finishRecord(settings: RunnerSettings, stack: Stack, run: Launched, hold: number, options: ManualRunOptions): Promise<number> {
  const record = run.record!;
  const logCopy = join(record.folder, RUN_LOG_FILE);
  const report = await checkLog({ cwd: options.cwd, env: options.env, pathHost: settings.host, path: logCopy });
  const summary: RunSummary = {
    schemaVersion: RUN_SUMMARY_VERSION,
    kind: "manual",
    runId: record.runId,
    profileId: settings.profileId,
    mod: stack.top,
    ...(run.repo && { repo: run.repo }),
    stack: summarizeStack(stack),
    gameVersion: stack.gameVersion,
    endReason: run.endReason,
    ...(run.hint !== undefined && { hint: run.hint }),
    ...(run.leftoverDeploy && { leftoverDeploy: run.leftoverDeploy }),
    started: run.started.toISOString(),
    ended: run.ended.toISOString(),
    hold,
    checks: { log: report },
  };
  writeRunSummary(record.folder, summary);
  if (options.json) {
    options.out(JSON.stringify(summary, null, 2));
  } else {
    options.out(
      [
        `Run record: ${record.folder}`,
        `  End reason: ${run.endReason}${run.hint ? `. ${run.hint}` : ""}`,
        `  Held the game lock: ${formatDuration(hold)}`,
        `  Attach your verdict: x4-mod-runner attach ${record.runId} --result pass|fail [--note <text>]`,
        formatReport(report),
      ].join("\n"),
    );
  }
  if (run.endReason !== "normal") return EXIT.couldNotRun;
  return report.status === "pass" ? EXIT.passed : report.status === "fail" ? EXIT.failed : EXIT.couldNotRun;
}

/** The repo's test extension as the deploy takes it: under its content id, switched off for every profile. */
function testExtensionSource(folder: string, modId: string): DeploySource {
  const id = contentId(folder);
  if (id === undefined) throw new CouldNotRun(`The test extension's ${join(folder, "content.xml")} has no content id`);
  if (id === modId) throw new CouldNotRun(`The test extension ${folder} has the mod's own content id, ${id}: give it its own`);
  return { id, folder, disable: true };
}

/** Undoes a dead run's deploy and says what it did. Hold the game lock, with no X4 running. */
export function undoLeftoverDeploy(install: string, log: (text: string) => void): CleanupReport | undefined {
  const report = cleanUpLeftoverDeploy(install);
  if (report) log(`Undid a leftover deploy${report.runId ? ` (run ${report.runId})` : ""}:\n${formatCleanup(report)}`);
  return report;
}

/** The stack of the mod under test (`X4_MOD_PATH`) on the install. */
async function modStack(settings: RunnerSettings, options: ManualRunOptions): Promise<Stack> {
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

/** Resolves when the game exits, or couldn't start. */
function exitOf(game: ChildProcess): Promise<void> {
  return new Promise<void>((resolve) => {
    if (game.exitCode !== null || game.signalCode !== null) resolve();
    game.once("exit", () => resolve());
    game.once("error", () => resolve());
  });
}
