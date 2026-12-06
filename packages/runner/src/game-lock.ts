/**
 * The game lock: pirates' protocol (`tools/game-lock.sh` and `tools/README.md`,
 * "The game lock"), adopted unchanged as contract (ADR 0004). One `game.lock`
 * per install, a `game.queue/` line beside it, `key=value` lines, a heartbeat,
 * temp-and-rename rewrites, the stale takeover and `X4_GAME_LOCK_TOKEN`
 * hand-down. Every clock compared is this process's own.
 */
import { spawnSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { existsSync, mkdirSync, openSync, closeSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { CouldNotRun } from "./exit-codes.ts";

/** The lock file, in the install folder. */
export const GAME_LOCK_FILE = "game.lock";
/** The line's folder, beside the lock. */
export const GAME_QUEUE_FOLDER = "game.queue";
/** The variable a holder hands its token down in. */
export const GAME_LOCK_TOKEN_ENV = "X4_GAME_LOCK_TOKEN";

/** The lock's and each ticket's `key=value` lines, in pirates' order. */
export const GAME_LOCK_KEYS = ["token", "what", "repo", "branch", "pid", "host", "started", "heartbeat"] as const;
/** The longest a holder goes between heartbeats, in seconds (shorter when `stale`/6 is). */
export const GAME_LOCK_HEARTBEAT_SECONDS = 10;
/** A ticket's name in the line: its place, counting up, zero-padded to this many digits. */
export const GAME_LOCK_TICKET_DIGITS = 6;

/** `X4_GAME_LOCK_WAIT`, `_STALE` and `_POLL`, in seconds, with pirates' defaults. */
export type GameLockSettings = {
  /** How long to wait in line. `undefined` (unset): no limit. `0` refuses at once if the lock is held or anyone is in line. */
  wait: number | undefined;
  /** How long a lock or ticket may go unchanged before it counts as crashed. Default 60. */
  stale: number;
  /** How long between checks while waiting. Default 5. */
  poll: number;
};

/** pirates' defaults: no wait limit, stale after 60 s, poll every 5 s. */
export const GAME_LOCK_DEFAULTS: GameLockSettings = { wait: undefined, stale: 60, poll: 5 };

/** The lock settings from `X4_GAME_LOCK_*` values as resolved. Throws {@link CouldNotRun} for a value that isn't seconds. */
export function gameLockSettings(values: { wait?: string; stale?: string; poll?: string }): GameLockSettings {
  const seconds = (key: string, value: string | undefined, fallback: number | undefined) => {
    if (value === undefined || value.trim() === "") return fallback;
    if (!/^\d+(\.\d+)?$/.test(value.trim())) throw new CouldNotRun(`${key} takes seconds, not ${JSON.stringify(value)}`);
    return Number(value);
  };
  const stale = seconds("X4_GAME_LOCK_STALE", values.stale, GAME_LOCK_DEFAULTS.stale)!;
  const poll = seconds("X4_GAME_LOCK_POLL", values.poll, GAME_LOCK_DEFAULTS.poll)!;
  if (stale <= 0) throw new CouldNotRun("X4_GAME_LOCK_STALE must be more than 0 seconds");
  if (poll <= 0) throw new CouldNotRun("X4_GAME_LOCK_POLL must be more than 0 seconds");
  return { wait: seconds("X4_GAME_LOCK_WAIT", values.wait, undefined), stale, poll };
}

/** A held game lock. Dispose (or {@link GameLock.release}) to let it go. */
export type GameLock = {
  /** The lock file. */
  file: string;
  token: string;
  /** True when a caller handed its hold down: this process leaves the file to that caller. */
  handedDown: boolean;
  /**
   * What to add to a child process's environment so a tool it starts shares
   * this hold: the token, and `WSLENV` listing it for Windows programs started from WSL.
   */
  childEnv(env: Record<string, string | undefined>): Record<string, string>;
  /** Stops the heartbeat and deletes the file if its token is still this one. Safe to call twice. */
  release(): void;
  [Symbol.asyncDispose](): Promise<void>;
};

export type TakeGameLockOptions = {
  /** What the holder is doing, for messages: `preflight`, `run`, `manual`. */
  what: string;
  settings: GameLockSettings;
  /** The environment the token is handed down in. */
  env: Record<string, string | undefined>;
  /** The folder whose repo and branch name the holder. */
  cwd: string;
  /** Where waiting messages go. */
  log: (text: string) => void;
};

const GONE = "\u0001gone";

/**
 * Takes the install's game lock in turn: joins the line, waits until first in
 * line, then creates the lock exclusively. A lock handed down in
 * `X4_GAME_LOCK_TOKEN` is used without joining the line. Throws
 * {@link CouldNotRun} past `X4_GAME_LOCK_WAIT`, or when the lock's first lines
 * can't be written (the empty lock then goes stale for the next in line).
 */
export async function takeGameLock(install: string, options: TakeGameLockOptions): Promise<GameLock> {
  const file = join(install, GAME_LOCK_FILE);
  const queue = join(install, GAME_QUEUE_FOLDER);
  const { settings, log } = options;
  if (!isDirectory(install)) throw new CouldNotRun(`X4 install folder not found: ${install}`);

  const handed = options.env[GAME_LOCK_TOKEN_ENV];
  if (handed && field(readText(file), "token") === handed) return heldLock(file, handed, true, () => {});

  const token = `${process.pid}-${randomInt(1e9)}-${Math.floor(Date.now() / 1000)}`;
  const holder: Holder = { token, what: options.what, ...repoAndBranch(options.cwd), started: utcNow(), beat: 0 };
  const ticket = joinLine(queue, holder);
  const leave = () => rmSync(ticket, { force: true });
  const onSignal = (signal: NodeJS.Signals) => {
    leave();
    process.kill(process.pid, signal);
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
  try {
    const started = now();
    const ticketsSeen = new Map<string, { text: string; at: number }>();
    let lockSeen = { text: GONE, at: now() };
    let shown = "";
    for (;;) {
      // Stay in line: rewrite the ticket, so the waiters behind can tell it from a crashed one.
      tryReplace(ticket, holder);
      holder.beat++;

      const ahead: string[] = [];
      for (const t of lineTickets(queue)) {
        if (basename(t) >= basename(ticket)) continue;
        const text = readText(t);
        if (text === undefined) continue;
        const seen = ticketsSeen.get(t);
        if (!seen || seen.text !== text) {
          ticketsSeen.set(t, { text, at: now() });
        } else if (now() - seen.at >= settings.stale && readText(t) === text) {
          log(`Dropping ${holderName(text)} from the game lock's line: its ticket hasn't changed for ${settings.stale} s, so it looks crashed`);
          rmSync(t, { force: true });
          continue;
        }
        ahead.push(t);
      }

      const current = readText(file) ?? GONE;
      if (current !== lockSeen.text) lockSeen = { text: current, at: now() };
      if (ahead.length === 0) {
        if (createExclusive(file)) {
          holder.started = utcNow();
          holder.beat = 0;
          await writeFirstLines(file, holder, settings.stale);
          leave();
          const behind = lineTickets(queue).length;
          if (behind > 0) log(`Took the game lock; ${behind} waiting behind you; keep this run short`);
          return heldLock(file, token, false, startHeartbeat(file, holder, settings.stale));
        }
        if (lockSeen.text !== GONE && now() - lockSeen.at >= settings.stale && readText(file) === lockSeen.text) {
          log(`Taking over the game lock: ${lockWho(lockSeen.text)} hasn't updated it for ${settings.stale} s, so it looks crashed`);
          rmSync(file, { force: true });
          continue;
        }
        if (!existsSync(file)) continue;
      }

      const names = ahead.map((t) => holderName(readText(t) ?? ""));
      const place = `${ordinal(ahead.length + 1)} in line${names.length ? `, behind ${joinNames(names)}` : ""}`;
      const held = describeHeld(file);
      if (settings.wait !== undefined && now() - started >= settings.wait) {
        throw new CouldNotRun(
          `The game lock (${file}) isn't yours yet: ${held}${names.length ? `, with ${names.length} in line ahead of you: ${joinNames(names)}` : ""}. ` +
            `Try again when they're done (x4-mod-runner lock shows the line); a crashed run's lock or ticket frees itself ${settings.stale} s after its last update`,
        );
      }
      const message = `${place}; ${held}`;
      if (message !== shown) {
        shown = message;
        log(`Waiting for the game lock: ${message}`);
      }
      await sleep(settings.poll * 1000);
    }
  } finally {
    leave();
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
  }
}

/**
 * The holder and the line of an install's game lock, changing nothing: what
 * `x4-mod-runner lock` prints. Ages are by this machine's clock.
 */
export function describeGameLock(install: string, settings: GameLockSettings): string {
  const file = join(install, GAME_LOCK_FILE);
  const line = lineTickets(join(install, GAME_QUEUE_FOLDER));
  const text = readText(file);
  if (text === undefined && line.length === 0) return `The game lock (${file}) is free, nobody waiting`;
  const lines: string[] = [];
  if (text === undefined) {
    lines.push(`The game lock (${file}) is free`);
  } else if (!field(text, "token")) {
    const mtime = safeMtime(file);
    lines.push(
      `The game lock (${file}) is ${lockWho(text)}, unchanged for ${mtime === undefined ? "?" : age(mtime)}: ` +
        `the first in line takes it over once it has been unchanged for ${settings.stale} s`,
    );
  } else {
    lines.push(
      `The game lock (${file}) is held by ${holderName(text)}: for ${ageOf(field(text, "started"))}, last heartbeat ${ageOf(heartbeatTime(text))} ago`,
    );
  }
  if (line.length === 0) {
    lines.push("In line: nobody waiting");
  } else {
    lines.push(`In line: ${line.length} waiting, first in line first`);
    line.forEach((t, i) => {
      const ticket = readText(t) ?? "";
      lines.push(`  ${i + 1}. ${holderName(ticket)}: waiting ${ageOf(field(ticket, "started"))}, last heartbeat ${ageOf(heartbeatTime(ticket))} ago`);
    });
  }
  return lines.join("\n");
}

type Holder = { token: string; what: string; repo: string; branch: string; started: string; beat: number };

function heldLock(file: string, token: string, handedDown: boolean, stopHeartbeat: () => void): GameLock {
  let released = handedDown;
  const release = () => {
    if (released) return;
    released = true;
    stopHeartbeat();
    process.off("exit", release);
    if (field(readText(file), "token") === token) rmSync(file, { force: true });
  };
  if (!handedDown) process.once("exit", release);
  return {
    file,
    token,
    handedDown,
    childEnv(env) {
      const wslenv = env.WSLENV ?? "";
      return {
        [GAME_LOCK_TOKEN_ENV]: token,
        WSLENV: wslenv.split(":").includes(GAME_LOCK_TOKEN_ENV) ? wslenv : [GAME_LOCK_TOKEN_ENV, wslenv].filter(Boolean).join(":"),
      };
    },
    release,
    async [Symbol.asyncDispose]() {
      release();
    },
  };
}

/** Rewrites the lock at least every 10 s (and every `stale`/6 s) while it is still ours. */
function startHeartbeat(file: string, holder: Holder, stale: number): () => void {
  const timer = setInterval(
    () => {
      if (field(readText(file), "token") !== holder.token) return clearInterval(timer);
      holder.beat++;
      tryReplace(file, holder); // a reader holding it open (Windows): the next beat will do
    },
    Math.min(GAME_LOCK_HEARTBEAT_SECONDS, stale / 6) * 1000,
  );
  timer.unref();
  return () => clearInterval(timer);
}

/** The lock's lines, in pirates' order. */
function lockText(holder: Holder): string {
  const values: Record<(typeof GAME_LOCK_KEYS)[number], string | number> = {
    token: holder.token,
    what: holder.what,
    repo: holder.repo,
    branch: holder.branch,
    pid: process.pid,
    host: hostKind(),
    started: holder.started,
    heartbeat: `${holder.beat} ${utcNow()}`,
  };
  return GAME_LOCK_KEYS.map((key) => `${key}=${values[key]}`).join("\n") + "\n";
}

/**
 * Writes the lines to a file beside `file`, then renames it over `file`, so a
 * reader sees the old lines or the new, never an empty or half-written file.
 */
function replace(file: string, holder: Holder): void {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, lockText(holder));
    renameSync(tmp, file);
  } catch (error) {
    try {
      rmSync(tmp, { force: true });
    } catch {
      // Left for a human to delete; nothing reads a .tmp.
    }
    throw error;
  }
}

function tryReplace(file: string, holder: Holder): void {
  try {
    replace(file, holder);
  } catch {
    // A reader holding it open (Windows): the next poll or beat will do.
  }
}

/**
 * The newly taken lock's first lines. A Windows waiter reading it can block the
 * rename for a moment, so it retries every 20 ms for about a second; past that
 * the run fails, and the empty lock goes stale for the next in line.
 */
async function writeFirstLines(file: string, holder: Holder, stale: number): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      replace(file, holder);
      return;
    } catch (error) {
      if (attempt >= 50) {
        throw new CouldNotRun(
          `Took the game lock (${file}) but couldn't write its first lines: ${(error as Error).message}. ` +
            `It's left empty, so the next in line takes it over once it has sat unchanged for ${stale} s`,
          { cause: error },
        );
      }
      await sleep(20);
    }
  }
}

/** Joins the line: the next number, created exclusively, so two joiners never share one. */
function joinLine(queue: string, holder: Holder): string {
  try {
    mkdirSync(queue, { recursive: true });
  } catch (error) {
    throw new CouldNotRun(`Can't join the game lock's line in ${queue}: ${(error as Error).message}`, { cause: error });
  }
  for (;;) {
    const last = lineTickets(queue).at(-1);
    const ticket = join(queue, String((last ? Number(basename(last)) : 0) + 1).padStart(GAME_LOCK_TICKET_DIGITS, "0"));
    try {
      writeFileSync(ticket, lockText(holder), { flag: "wx" });
      return ticket;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw new CouldNotRun(`Can't join the game lock's line in ${queue}: ${(error as Error).message}`, { cause: error });
      }
    }
  }
}

/** The tickets in the line, in line order (the zero-padded numbers sort). */
function lineTickets(queue: string): string[] {
  let names: string[];
  try {
    names = readdirSync(queue);
  } catch {
    return [];
  }
  return names
    .filter((name) => /^\d{6}$/.test(name))
    .sort()
    .map((name) => join(queue, name));
}

function createExclusive(file: string): boolean {
  try {
    closeSync(openSync(file, "wx"));
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw new CouldNotRun(`Can't create the game lock ${file}: ${(error as Error).message}`, { cause: error });
  }
}

/** A file's text, or `undefined` when it can't be read (missing, or held by a Windows writer). */
function readText(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
}

/** One value from a lock's `key=value` lines; `""` when absent. */
function field(text: string | undefined, key: string): string {
  const match = new RegExp(`^${key}=(.*)$`, "m").exec(text ?? "");
  return match ? match[1]!.replace(/\r$/, "") : "";
}

/** Who holds a lock or ticket, for messages. */
function holderName(text: string): string {
  const f = (key: string) => field(text, key);
  return `${f("what")} (${f("repo")}, ${f("branch")}), pid ${f("pid")} on ${f("host")}, since ${f("started")}`;
}

/** Who holds a lock with this text; one with no token is "an empty lock file" or "an unreadable lock file". */
function lockWho(text: string): string {
  if (field(text, "token")) return holderName(text);
  return text === "" ? "an empty lock file" : "an unreadable lock file";
}

function describeHeld(file: string): string {
  const text = readText(file);
  return text === undefined ? "free" : `held by ${lockWho(text)}`;
}

function heartbeatTime(text: string): string {
  return field(text, "heartbeat").split(" ")[1] ?? "";
}

/** 1st, 2nd, 3rd, 4th, ..., 11th, 12th, 13th, ..., 21st. */
function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${suffix}`;
}

/** "A", "A and B", "A; B and C". */
function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join("; ")} and ${names.at(-1)}`;
}

/** How long ago a UTC time was: "3 s", "4 min 12 s", "2 h 5 min", "1 d 3 h"; "?" when unreadable. */
function ageOf(utc: string): string {
  const at = Date.parse(utc);
  return Number.isNaN(at) ? "?" : age(at);
}

function age(at: number): string {
  const secs = Math.max(0, Math.floor((Date.now() - at) / 1000));
  if (secs < 60) return `${secs} s`;
  if (secs < 3600) return `${Math.floor(secs / 60)} min ${secs % 60} s`;
  if (secs < 86400) return `${Math.floor(secs / 3600)} h ${Math.floor((secs % 3600) / 60)} min`;
  return `${Math.floor(secs / 86400)} d ${Math.floor((secs % 86400) / 3600)} h`;
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function safeMtime(file: string): number | undefined {
  try {
    return statSync(file).mtimeMs;
  } catch {
    return undefined;
  }
}

/** This process's clock, in seconds. */
function now(): number {
  return performance.now() / 1000;
}

function utcNow(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

function hostKind(): "wsl" | "windows" | "linux" {
  if (process.platform === "win32") return "windows";
  return existsSync("/proc/sys/fs/binfmt_misc/WSLInterop") ? "wsl" : "linux";
}

/** The repo folder's name and branch, as pirates names a holder: the folder itself and `-` outside git. */
function repoAndBranch(cwd: string): { repo: string; branch: string } {
  const git = (...args: string[]) => {
    const result = spawnSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return result.status === 0 ? result.stdout.trim() : undefined;
  };
  const top = git("rev-parse", "--show-toplevel");
  return { repo: basename(top || cwd), branch: git("rev-parse", "--abbrev-ref", "HEAD") || "-" };
}

