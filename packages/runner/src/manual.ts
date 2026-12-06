// A manual run: an in-game run a human plays, without the harness extension.
import type { ChildProcess } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { isModkitError, requireConfigKey, resolveConfig, resolveStack, type Stack } from "x4-modkit";
import { deployMod } from "./deploy.ts";
import { CouldNotRun, EXIT } from "./exit-codes.ts";
import { takeGameLock } from "./game-lock.ts";
import { formatPreflight, preflight } from "./preflight.ts";
import { prepareTestProfile, profileFolder } from "./profile.ts";
import type { RunnerSettings } from "./settings.ts";

/** How often the runner looks at a launched game: its exit first, then its log. */
export const POLL_MS = 2000;

/** The arguments every launch passes. Contract. */
export function launchArgs(profileId: string): string[] {
  return ["-skipintro", "-debug", "all", "-logfile", "debuglog.txt", "-scriptlogfiles", "-personalfolderid", profileId];
}

export type ManualRunOptions = {
  cwd: string;
  env: Record<string, string | undefined>;
  /** Progress, for the human. */
  log: (text: string) => void;
};

/**
 * Takes the game lock, deploys the mod, launches the game in the test profile,
 * waits for the human to quit, and cleans up inside the hold. Returns the exit code.
 */
export async function manualRun(settings: RunnerSettings, options: ManualRunOptions): Promise<number> {
  const { log } = options;
  const stack = await modStack(settings, options);
  await using lock = await takeGameLock(settings.install, { what: "manual", settings: settings.lock, env: options.env, cwd: options.cwd, log });
  const checked = preflight(settings, { cwd: options.cwd });
  if (checked.refusals.length || !checked.side) {
    log(formatPreflight(checked));
    return EXIT.couldNotRun;
  }
  prepareTestProfile(profileFolder(settings.profileRoot!, settings.profileId), stack);
  const deploy = deployMod(settings.install, { id: stack.top, folder: stack.layers.find((l) => l.id === stack.top)!.folder });
  try {
    const game = checked.side.launch(launchArgs(settings.profileId), { ...options.env, ...lock.childEnv(options.env) });
    log(`Launched ${settings.exe} in test profile ${settings.profileId}. Quit the game when you're done.`);
    await exitOf(game);
  } finally {
    deploy.cleanup();
  }
  return EXIT.passed;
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

/** Resolves when the game exits, looking every {@link POLL_MS}. */
async function exitOf(game: ChildProcess): Promise<void> {
  const exited = new Promise<void>((resolve) => {
    if (game.exitCode !== null || game.signalCode !== null) resolve();
    game.once("exit", () => resolve());
    game.once("error", () => resolve());
  });
  let done = false;
  void exited.then(() => (done = true));
  while (!done) {
    const tick = new AbortController();
    await Promise.race([exited, sleep(POLL_MS, undefined, { signal: tick.signal }).catch(() => {})]);
    tick.abort();
  }
}
