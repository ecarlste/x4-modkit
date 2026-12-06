// The run record: what one in-game run leaves in the run archive, `<X4_RUN_ARCHIVE>/<mod>/<run id>/`, holding
// the whole debug log (`debuglog.txt`) and a versioned summary (`summary.json`) whose JSON Schema this package
// publishes as `schemas/run-summary.schema.json`. Nothing deletes a record.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LogCheckReport, StackSummary } from "x4-modkit";
import type { CleanupReport } from "./deploy.ts";
import { CouldNotRun } from "./exit-codes.ts";

/** The summary's schema version. A change a reader must know about bumps it. */
export const RUN_SUMMARY_VERSION = 1;
/** The summary's file name in a record. */
export const RUN_SUMMARY_FILE = "summary.json";
/** The debug log's file name in a record. */
export const RUN_LOG_FILE = "debuglog.txt";

/**
 * How an in-game run ended. `interrupted`: the runner got SIGINT or SIGTERM,
 * killed the game and cleaned up. Open: later runs add values.
 */
export type EndReason = "normal" | "exited-early" | "launch-failed" | "timeout" | "player-died" | "restarted" | "interrupted" | (string & {});

/** The mod repo's state at launch: the working tree as it was deployed. */
export type RepoState = { commit: string; branch: string; dirty: boolean };

/** What a human attached to a manual run with `attach`. */
export type HumanResult = { result: "pass" | "fail"; note?: string; at: string };

/** The test tier a harness run ran; for a partial run (`--only`), the ids of its selection, in the tier's order. */
export type RunTier = { name: string; gamestart: string; timing: string; selection?: string[] };

/** A run record's summary. Contract: `schemas/run-summary.schema.json`. */
export type RunSummary = {
  schemaVersion: typeof RUN_SUMMARY_VERSION;
  /** The launch kind: `run`, a test tier the harness ran, or `manual`. Open. */
  kind: "run" | "manual" | (string & {});
  /** The record's folder name: the log's `Logfile started` clock (`YYYYMMDD-hhmmss`), `-2`, `-3`… on a clash. */
  runId: string;
  profileId: string;
  /** The mod's content id: the record's group in the archive. */
  mod: string;
  /** Absent when the mod isn't in a git repo with a commit. */
  repo?: RepoState;
  stack: StackSummary;
  /** As `version.dat` writes it (`"800"`). */
  gameVersion: string;
  /** A `run`'s tier: its name, gamestart and timing scale. */
  tier?: RunTier;
  endReason: EndReason;
  /** Why the run may have ended that way, and the fix, when the runner can tell. */
  hint?: string;
  /** Wall clock, UTC ISO: the launch and the game's exit. */
  started: string;
  ended: string;
  /** ms from taking the game lock to letting it go. */
  hold: number;
  /** A dead run's deploy this run found at preflight and undid before deploying. */
  leftoverDeploy?: CleanupReport;
  humanResult?: HumanResult;
  /** The `log` check, and for a `run` the `game-tests` check, both of the record's copy of the log. */
  checks: { log: LogCheckReport; gameTests?: LogCheckReport };
};

/** `"2026-12-05T14:03:22"` (a log header's local clock) → `"20261205-140322"`. */
export function runIdFromClock(clock: string): string {
  return clock.replace(/[-:]/g, "").replace("T", "-");
}

/** A local ISO clock without zone for `date`, as a log header gives it. */
export function localClock(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * Creates the record's folder in the archive and copies the debug log into it,
 * once. A run id already taken gets `-2`, `-3`…: no record is ever replaced.
 * Returns the folder and the run id it got.
 */
export function startRunRecord(archive: string, mod: string, runId: string, log: string | undefined): { folder: string; runId: string } {
  const group = join(archive, mod);
  mkdirSync(group, { recursive: true });
  for (let n = 1; ; n++) {
    const id = n === 1 ? runId : `${runId}-${n}`;
    const folder = join(group, id);
    try {
      mkdirSync(folder);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
      throw error;
    }
    if (log !== undefined && existsSync(log)) copyFileSync(log, join(folder, RUN_LOG_FILE));
    return { folder, runId: id };
  }
}

/** Writes (or replaces) a record's summary, whole. */
export function writeRunSummary(folder: string, summary: RunSummary): void {
  const path = join(folder, RUN_SUMMARY_FILE);
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(summary, null, 2)}\n`);
  renameSync(tmp, path);
}

/**
 * The folder of the record with `runId`, searched in every mod's group.
 * Throws {@link CouldNotRun} when none or several have it.
 */
export function findRunRecord(archive: string, runId: string): string {
  let groups: string[];
  try {
    groups = readdirSync(archive);
  } catch {
    groups = [];
  }
  const found = groups.map((group) => join(archive, group, runId)).filter((folder) => existsSync(join(folder, RUN_SUMMARY_FILE)));
  if (found.length === 0) throw new CouldNotRun(`No run record ${runId} in the run archive (${archive})`);
  if (found.length > 1) throw new CouldNotRun(`More than one run record is ${runId} in the run archive: ${found.join(", ")}`);
  return found[0]!;
}

/** Reads a record's summary. */
export function readRunSummary(folder: string): RunSummary {
  const path = join(folder, RUN_SUMMARY_FILE);
  try {
    return JSON.parse(readFileSync(path, "utf8")) as RunSummary;
  } catch (error) {
    throw new CouldNotRun(`Can't read the run record's summary ${path}: ${(error as Error).message}`, { cause: error });
  }
}

/**
 * Writes a human's verdict on a manual run into its record's summary,
 * replacing any earlier one. Returns the record's folder.
 */
export function attachHumanResult(archive: string, runId: string, human: Omit<HumanResult, "at">): string {
  const folder = findRunRecord(archive, runId);
  const summary = readRunSummary(folder);
  if (summary.kind !== "manual") throw new CouldNotRun(`Run ${runId} is a ${summary.kind} run: attach takes a manual run's record`);
  const { humanResult: _, checks, ...rest } = summary;
  writeRunSummary(folder, { ...rest, humanResult: { ...human, at: new Date().toISOString() }, checks });
  return folder;
}
