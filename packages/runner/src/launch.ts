// Launching the game for an in-game run and watching it until it ends, with the end reason.
import type { ChildProcess } from "node:child_process";
import { closeSync, existsSync, openSync, readSync, statSync } from "node:fs";
import { StringDecoder } from "node:string_decoder";
import { setTimeout as sleep } from "node:timers/promises";
import { readLog } from "x4-modkit";
import { DEBUG_LOG } from "./profile.ts";
import type { Interrupts } from "./interrupt.ts";
import type { ProcessSide } from "./process.ts";
import { localClock, runIdFromClock, type EndReason } from "./run-record.ts";
import type { RunnerSettings } from "./settings.ts";

/** The arguments every launch passes. Contract. */
export function launchArgs(profileId: string): string[] {
  return ["-skipintro", "-debug", "all", "-logfile", DEBUG_LOG, "-scriptlogfiles", "-personalfolderid", profileId];
}

/** Why a launch with no log may have failed, and the fix. */
export const LAUNCH_FAILED_HINT =
  "The game wrote no debug log. An X4_EXE that hands the launch to Steam loses the runner's arguments: use a NoSteam copy or a DRM-free install. " +
  "Or X4_PROFILE_ROOT is wrong: the log goes to <profile root>/<test profile>.";

/** How the runner times a launch, in ms. */
export type Timings = {
  /** How often it looks at a launched game: its exit first, then its log. */
  poll: number;
  /** How long a launched game has to start its log before the launch counts as failed. */
  launchLog: number;
  /** How long the game has to quit by itself after `run end` before it is killed. */
  quitGrace: number;
};

export const TIMINGS: Timings = { poll: 2000, launchLog: 60_000, quitGrace: 30_000 };

/**
 * The timings, with any override from `X4_MOD_RUNNER_TIMINGS` (JSON, ms:
 * `poll`, `launchLog`, `quitGrace`, `killLimit`). For the runner's own tests
 * only: not a config key and not contract.
 */
export function timings(env: Record<string, string | undefined>): Timings & { killLimit?: number } {
  const raw = env.X4_MOD_RUNNER_TIMINGS;
  return raw ? { ...TIMINGS, ...(JSON.parse(raw) as Partial<Timings & { killLimit: number }>) } : TIMINGS;
}

/** What a harness run's watch looks for in the log. */
export type Watch = {
  /** The test extension's marker: lines carrying it are the harness's. */
  marker: string;
  /** Past this many ms from the launch the game is killed and the run ends as `timeout`. */
  killLimit: number;
  /** The tier's gamestart: a second game started with it means the player died and X4 restarted. */
  gamestart: string;
};

/** A launch that ended. */
export type Launched = {
  started: Date;
  ended: Date;
  endReason: EndReason;
  hint?: string;
  /** From the log's clock, or the launch's when there is no log. */
  runId: string;
};

export type LaunchOptions = {
  side: ProcessSide;
  settings: RunnerSettings;
  logPath: string;
  env: Record<string, string | undefined>;
  interrupts: Interrupts;
  log: (text: string) => void;
  timings: Timings;
  /** A harness run: end on `run end` or the kill limit, and print the harness's lines as they come. */
  watch?: Watch;
};

/**
 * Launches the game and waits for it to end. Looks every `poll` ms: the exit
 * first, then the log. Kills the game on an interrupt, when no log appears in
 * time, and in a harness run past the kill limit or once the game hasn't quit
 * `quitGrace` ms after `run end`.
 */
export async function launchAndWait(options: LaunchOptions): Promise<Launched> {
  const { side, settings, logPath, interrupts, log, watch } = options;
  const { poll, launchLog, quitGrace } = options.timings;
  const game = side.launch(launchArgs(settings.profileId), options.env);
  const started = new Date();
  let done = false;
  const exited = exitOf(game).then(() => {
    done = true;
  });
  interrupts.onSignal(() => side.stop(game));
  log(
    watch
      ? `Launched ${settings.exe} in test profile ${settings.profileId}; the harness runs the tests and quits the game.`
      : `Launched ${settings.exe} in test profile ${settings.profileId}. Play, then quit the game when you're done.`,
  );
  const lines = watch && new LogLines(logPath);
  let gamesStarted = 0;
  let runEndAt: number | undefined;
  let stopped: EndReason | undefined;
  const stop = async (reason: EndReason) => {
    stopped = reason;
    side.stop(game);
    await exited;
  };
  for (;;) {
    const gone = done;
    let ended: EndReason | undefined;
    for (const line of lines?.read() ?? []) {
      const text = markedText(line, watch!.marker);
      if (text !== undefined) {
        log(`  ${text}`);
        if (/^run end\b/.test(text)) runEndAt ??= Date.now();
      } else if (runEndAt === undefined && line.includes("Player has died")) {
        ended ??= "player-died";
      } else if (runEndAt === undefined && line.includes(`Starting new game using gamestart '${watch!.gamestart}'`) && ++gamesStarted > 1) {
        ended ??= "restarted";
      }
    }
    if (gone) break;
    if (ended) {
      log(ended === "player-died" ? "The player died before the run's end: killed the game." : "The game restarted before the run's end: killed it.");
      await stop(ended);
      break;
    }
    const elapsed = Date.now() - started.getTime();
    if (!existsSync(logPath) && elapsed > launchLog) {
      await stop("launch-failed");
      break;
    }
    if (runEndAt !== undefined && Date.now() - runEndAt > quitGrace) {
      log(`The game didn't quit within ${quitGrace / 1000} s of the run's end: killed it.`);
      await stop("normal");
      break;
    }
    if (watch && runEndAt === undefined && elapsed > watch.killLimit) {
      log(`The run passed its kill limit: killed the game.`);
      await stop("timeout");
      break;
    }
    const tick = new AbortController();
    await Promise.race([exited, sleep(poll, undefined, { signal: tick.signal }).catch(() => {})]);
    tick.abort();
  }
  const ended = new Date();
  const hasLog = existsSync(logPath);
  const endReason: EndReason = interrupts.signal
    ? "interrupted"
    : (stopped ?? (!hasLog ? "launch-failed" : watch && runEndAt === undefined ? "exited-early" : "normal"));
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

/**
 * Reads a growing debug log's new complete lines, only those X4 starts
 * (`[<channel>] <time> …`), so a script error's `* Expression:` line quoting
 * one is never read as it.
 */
class LogLines {
  #offset = 0;
  #partial = "";
  readonly #decoder = new StringDecoder("utf8");
  readonly #path: string;
  constructor(path: string) {
    this.#path = path;
  }

  read(): string[] {
    let size: number;
    try {
      size = statSync(this.#path).size;
    } catch {
      return [];
    }
    if (size <= this.#offset) return [];
    const buffer = Buffer.alloc(size - this.#offset);
    const fd = openSync(this.#path, "r");
    try {
      readSync(fd, buffer, 0, buffer.length, this.#offset);
    } finally {
      closeSync(fd);
    }
    this.#offset = size;
    const text = this.#partial + this.#decoder.write(buffer);
    const all = text.split(/\r?\n/);
    this.#partial = all.pop()!;
    return all.filter((line) => /^\[[^\]]+\] /.test(line));
  }
}

/** The harness grammar text after the marker in a log line, or `undefined` when the line doesn't carry it. */
function markedText(line: string, marker: string): string | undefined {
  const at = line.indexOf(marker);
  return at < 0 ? undefined : line.slice(at + marker.length).replace(/^[\s:]+/, "").trimEnd();
}

/** Resolves when the game exits, or couldn't start. */
function exitOf(game: ChildProcess): Promise<void> {
  return new Promise<void>((resolve) => {
    if (game.exitCode !== null || game.signalCode !== null) resolve();
    game.once("exit", () => resolve());
    game.once("error", () => resolve());
  });
}
