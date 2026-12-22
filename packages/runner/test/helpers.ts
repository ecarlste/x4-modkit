import { spawn, spawnSync } from "node:child_process";
import { copyFile, link, mkdir, mkdtempDisposable, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { inject } from "vitest";
import type { FakeGameScript } from "./fake-game/script.ts";

const BIN = join(import.meta.dirname, "../src/bin.ts");

/**
 * Node's compile cache for the CLI runs, so they don't each compile the runner's sources again: the contributor's own,
 * else a folder the suite keeps between runs, which deleting `node_modules` clears.
 */
const COMPILE_CACHE = process.env.NODE_COMPILE_CACHE || join(import.meta.dirname, "../../../node_modules/.cache/x4-modkit-compile-cache");

export type CliResult = { code: number | null; stdout: string; stderr: string };

/**
 * How a test runs the CLI. `interop: true` lets the CLI reach the real Windows
 * commands (`tasklist`, `reg`, ...) through WSL interop, which takes seconds a
 * call; without it they are stubs that fail at once (#197). Only a test about
 * what Windows answers opts in.
 */
export type RunnerOptions = { cwd: string; env?: Record<string, string>; interop?: boolean };

/**
 * Runs the `x4-mod-runner` CLI from source in a child process, as a user would.
 * The environment is `env` plus only what a process needs to start and a
 * compile cache: no real `x4.env` keys, and home and the XDG folders point into
 * `cwd`, so the user's own config and run archive stay out.
 */
export function runner(args: string[], options: RunnerOptions): CliResult {
  const result = spawnSync(process.execPath, ["--conditions=x4-modkit-source", BIN, ...args], {
    cwd: options.cwd,
    env: runnerEnv(options),
    encoding: "utf8",
  });
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** A CLI run started with {@link startRunner}, still running or finished. */
export type RunningRunner = {
  pid: number;
  /** Everything it has written to stderr so far. */
  stderr(): string;
  /** Resolves when it exits. */
  done: Promise<CliResult>;
};

/** Starts the CLI like {@link runner}, without waiting for it: for runs that race each other. */
export function startRunner(args: string[], options: RunnerOptions): RunningRunner {
  const child = spawn(process.execPath, ["--conditions=x4-modkit-source", BIN, ...args], {
    cwd: options.cwd,
    env: runnerEnv(options),
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
  const done = new Promise<CliResult>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) => resolve({ code, stdout, stderr }));
  });
  return { pid: child.pid!, stderr: () => stderr, done };
}

/** Polls `check` every 10 ms until it returns something truthy, failing after `ms`. */
export async function until<T>(check: () => T | undefined | false, what: string, ms = 10_000): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await sleep(10);
  }
}

/**
 * Narrows the probe for a running X4 to the fake install at `install`, so on Windows a CLI run sees only its own test's
 * fake game, never another test file's or worktree's (`probeFolder` in `src/process.ts`).
 */
export function ownFakeGameOnly(install: string | undefined): Record<string, string> {
  return install ? { X4_MOD_RUNNER_PROBE_FOLDER: install } : {};
}

/**
 * The CLI's environment: {@link baseEnv}, the compile cache, {@link ownFakeGameOnly}, `env`, and the Windows command
 * stubs first on PATH unless `interop`. The cache isn't in `baseEnv`, which the packed bin runs with: Node keys entries
 * by path, so a bin installed in a new temp folder would add entries on every run that nothing reads again.
 */
function runnerEnv({ cwd, env = {}, interop = false }: RunnerOptions): Record<string, string> {
  const merged: Record<string, string> = { ...baseEnv(cwd), NODE_COMPILE_CACHE: COMPILE_CACHE, ...ownFakeGameOnly(env.X4_PATH), ...env };
  const stubs = inject("windowsStubs");
  if (interop || !stubs) return merged;
  return { ...merged, PATH: merged.PATH ? `${stubs}${delimiter}${merged.PATH}` : stubs };
}

/**
 * The environment a child process needs, with home folders under `home`, and the C locale the root `vitest.config.ts`
 * gives every test worker, so git starts faster on Windows.
 */
export function baseEnv(home: string): Record<string, string> {
  const keep = ["PATH", "Path", "SystemRoot", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "WSL_DISTRO_NAME", "WSL_INTEROP", "TEMP", "TMP"];
  const env: Record<string, string> = {};
  for (const key of keep) if (process.env[key] !== undefined) env[key] = process.env[key];
  return {
    ...env,
    LC_ALL: "C",
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: join(home, ".config"),
    XDG_STATE_HOME: join(home, ".state"),
  };
}

/** A temp folder holding `.git`, so config lookups stop there. Dispose to remove it. */
export async function repo() {
  const dir = await mkdtempDisposable(join(tmpdir(), "x4-runner-repo-"));
  await mkdir(join(dir.path, ".git"));
  return dir;
}

/** A temp folder. Dispose to remove it. */
export async function tempDir() {
  return await mkdtempDisposable(join(tmpdir(), "x4-runner-"));
}

/**
 * Puts the fake game into `folder` as `name`, hard-linked when it can be (it
 * is as big as Node). Each test links its own copy into its own install: the
 * probe for a running X4 sees only processes of the configured `X4_EXE` on
 * POSIX, and only those inside the install on Windows ({@link ownFakeGameOnly}).
 */
export async function addFakeGame(folder: string, name: string): Promise<string> {
  const target = join(folder, name);
  await mkdir(folder, { recursive: true });
  try {
    await link(inject("fakeGame"), target);
  } catch {
    await copyFile(inject("fakeGame"), target);
  }
  return target;
}

/** Writes a fake game case script into `folder` and returns its path, for `X4_FAKE_GAME_SCRIPT`. */
export async function writeScript(folder: string, script: FakeGameScript): Promise<string> {
  const path = join(folder, `fake-game-${Math.random().toString(36).slice(2)}.json`);
  await writeFile(path, JSON.stringify(script));
  return path;
}

/**
 * Starts `exe` (a linked fake game) running until disposed, and waits until it
 * is up. Disposing kills it.
 */
export async function startGame(exe: string, folder: string) {
  const started = join(folder, `started-${Math.random().toString(36).slice(2)}.json`);
  const script = await writeScript(folder, { started, steps: [{ hang: true }] });
  const child = spawn(exe, [], { env: { ...process.env, X4_FAKE_GAME_SCRIPT: script }, stdio: "ignore" });
  const exited = new Promise((resolve) => child.once("exit", resolve));
  for (let i = 0; ; i++) {
    try {
      await readFile(started);
      break;
    } catch {
      if (i > 200) throw new Error("the fake game never started");
      await sleep(25);
    }
  }
  return {
    pid: child.pid!,
    async [Symbol.asyncDispose]() {
      child.kill("SIGKILL");
      await exited;
    },
  };
}
