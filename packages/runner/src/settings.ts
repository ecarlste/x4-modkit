import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { currentPathHost, requireConfigKey, resolveConfig, type PathHost, type ResolvedConfig } from "x4-modkit";
import { parseDuration } from "./duration.ts";
import { asCouldNotRun, CouldNotRun } from "./exit-codes.ts";
import { gameLockSettings, type GameLockSettings } from "./game-lock.ts";
import { documentsFolder } from "./windows.ts";

/**
 * The test profile's `-personalfolderid` when `X4_TEST_PROFILE_ID` is unset:
 * one number shared by every mod repo, clear of the ids pirates, headhunter
 * and bounty-hunter used (90000201, 90000301, 90000401).
 */
export const DEFAULT_TEST_PROFILE_ID = "90000101";

/** How long a run should hold the game lock when `X4_GAME_LOCK_BUDGET` is unset. */
export const DEFAULT_HOLD_BUDGET = "5min";

/** Everything a runner command needs from config, with the runner's defaults applied. */
export type RunnerSettings = {
  host: PathHost;
  /** The environment the settings were resolved with, which every command the runner runs gets. */
  env: Record<string, string | undefined>;
  /** Core's config for the working folder, as resolved: what the run reads `X4_MOD_PATH` from. */
  config: ResolvedConfig;
  /** `X4_PATH`. */
  install: string;
  /** `X4_EXE`: default `X4_nonsteam.exe` in the install if it exists, else `X4.exe`. */
  exe: string;
  /**
   * `X4_PROFILE_ROOT`: default the Windows Documents folder plus `Egosoft\X4`.
   * `undefined` when unset and Documents can't be resolved (plain POSIX).
   */
  profileRoot: string | undefined;
  /** `X4_TEST_PROFILE_ID`, as given. Preflight refuses one that isn't numeric. */
  profileId: string;
  /** `X4_RUN_ARCHIVE`: default `$XDG_STATE_HOME/x4-modkit/runs`, `%LOCALAPPDATA%\x4-modkit\runs` on Windows. */
  runArchive: string;
  /** `X4_GAME_LOCK_WAIT`, `_STALE` and `_POLL`, with pirates' defaults. */
  lock: GameLockSettings;
  /** `X4_GAME_LOCK_BUDGET` in ms: default `5min`. */
  holdBudget: number;
};

export type SettingsOptions = {
  env: Record<string, string | undefined>;
  host?: PathHost;
};

/**
 * Resolves the runner's settings for a working folder through core's config
 * resolution (`x4.env` precedence), then fills in the runner's defaults.
 * Throws {@link CouldNotRun} when `X4_PATH` is missing, a lock setting isn't seconds
 * or `X4_GAME_LOCK_BUDGET` isn't a duration.
 */
export function resolveSettings(cwd: string, options: SettingsOptions): RunnerSettings {
  const { env, host, config } = configFor(cwd, options);
  let install: string;
  try {
    install = requireConfigKey(config, "X4_PATH");
  } catch (error) {
    throw asCouldNotRun(error);
  }
  const keys = config.runnerKeys ?? {};
  return {
    host,
    env,
    config,
    install,
    exe: keys.X4_EXE?.value ?? defaultExe(install),
    profileRoot: keys.X4_PROFILE_ROOT?.value ?? defaultProfileRoot(host, env),
    profileId: keys.X4_TEST_PROFILE_ID?.value ?? DEFAULT_TEST_PROFILE_ID,
    runArchive: keys.X4_RUN_ARCHIVE?.value ?? defaultRunArchive(host, env),
    lock: gameLockSettings({
      wait: keys.X4_GAME_LOCK_WAIT?.value,
      stale: keys.X4_GAME_LOCK_STALE?.value,
      poll: keys.X4_GAME_LOCK_POLL?.value,
    }),
    holdBudget: holdBudget(keys.X4_GAME_LOCK_BUDGET?.value ?? DEFAULT_HOLD_BUDGET),
  };
}

/**
 * `X4_RUN_ARCHIVE` with its default, for commands that need only the run
 * archive (`attach`): no `X4_PATH` needed.
 */
export function resolveRunArchive(cwd: string, options: SettingsOptions): string {
  const { env, host, config } = configFor(cwd, options);
  return config.runnerKeys?.X4_RUN_ARCHIVE?.value ?? defaultRunArchive(host, env);
}

/** Core's config for `cwd`, with the environment and path host it was resolved with. */
function configFor(cwd: string, options: SettingsOptions) {
  const { env } = options;
  const host = options.host ?? currentPathHost();
  return { env, host, config: resolveConfig(cwd, { env, pathHost: host }) };
}

/** `X4_GAME_LOCK_BUDGET` in ms: a duration such as `5min`, or a bare number of seconds as pirates' lock settings take. */
function holdBudget(text: string): number {
  const ms = /^\d+$/.test(text) ? Number(text) * 1000 : parseDuration(text);
  if (ms === undefined) throw new CouldNotRun(`X4_GAME_LOCK_BUDGET must be a duration such as 5min, not ${JSON.stringify(text)}`);
  return ms;
}

function defaultExe(install: string): string {
  const noSteam = join(install, "X4_nonsteam.exe");
  return existsSync(noSteam) ? noSteam : join(install, "X4.exe");
}

function defaultProfileRoot(host: PathHost, env: Record<string, string | undefined>): string | undefined {
  const documents = documentsFolder(host, env);
  return documents && join(documents, "Egosoft", "X4");
}

function defaultRunArchive(host: PathHost, env: Record<string, string | undefined>): string {
  if (host.kind === "windows" && env.LOCALAPPDATA) return join(env.LOCALAPPDATA, "x4-modkit", "runs");
  const home = env.HOME || env.USERPROFILE || homedir();
  return join(env.XDG_STATE_HOME || join(home, ".local", "state"), "x4-modkit", "runs");
}
