import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseEnv } from "node:util";
import { ModkitError } from "./errors.ts";

/** The keys of `x4.env`. Their names and precedence are contract. */
export const CONFIG_KEYS = ["X4_PATH", "X4_MOD_PATH", "X4_LOG"] as const;
export type ConfigKey = (typeof CONFIG_KEYS)[number];

/** The config file name looked for in the repo. */
export const CONFIG_FILE = "x4.env";

/** Where a resolved key came from, highest precedence first. */
export type ConfigSource =
  | { kind: "argument" }
  | { kind: "environment" }
  | { kind: "repo-file"; path: string };

export type ResolvedKey = { value: string; source: ConfigSource };

export type ResolvedConfig = {
  /** Each key that was found. A missing key is absent. */
  keys: Partial<Record<ConfigKey, ResolvedKey>>;
  /** Every config file path looked at, in the order searched, whether or not it existed. */
  searched: string[];
};

export type ResolveConfigOptions = {
  /** Explicit values. They beat every other source. Empty strings count as unset. */
  args?: Partial<Record<ConfigKey, string>>;
  /** The environment to read. Defaults to `process.env`. */
  env?: Record<string, string | undefined>;
};

/**
 * Resolves the `x4.env` keys for a working folder. Precedence, highest first:
 * explicit arguments, the environment, then the repo's `x4.env` (the nearest
 * one found walking up from `cwd` to the repo root).
 *
 * It never throws for a missing key; see {@link requireConfigKey}.
 */
export function resolveConfig(cwd: string, options: ResolveConfigOptions = {}): ResolvedConfig {
  const env = options.env ?? process.env;
  const searched: string[] = [];
  const repoFile = findRepoFile(resolve(cwd), searched);

  const keys: ResolvedConfig["keys"] = {};
  for (const key of CONFIG_KEYS) {
    const fromArgs = options.args?.[key];
    const fromEnv = env[key];
    const fromFile = repoFile?.values[key];
    if (fromArgs) keys[key] = { value: fromArgs, source: { kind: "argument" } };
    else if (fromEnv) keys[key] = { value: fromEnv, source: { kind: "environment" } };
    else if (fromFile && repoFile) keys[key] = { value: fromFile, source: { kind: "repo-file", path: repoFile.path } };
  }
  return { keys, searched };
}

/** Returns a resolved key's value, or throws `ModkitError` `config-missing-key`. */
export function requireConfigKey(config: ResolvedConfig, key: ConfigKey): string {
  const resolved = config.keys[key];
  if (resolved) return resolved.value;
  throw new ModkitError(
    "config-missing-key",
    { key, searched: [...config.searched] },
    `${key} is not set. Pass it as an argument, set it in the environment, or add it to ${CONFIG_FILE} ` +
      `(searched: ${config.searched.join(", ")}).`,
  );
}

type ConfigFile ={ path: string; values: Record<string, string | undefined> };

/** Walks up from `start` to the repo root (the folder holding `.git`), or the filesystem root. */
function findRepoFile(start: string, searched: string[]): ConfigFile | undefined {
  for (let dir = start; ; dir = dirname(dir)) {
    const path = join(dir, CONFIG_FILE);
    searched.push(path);
    if (existsSync(path)) return { path, values: parseEnv(readFileSync(path, "utf8")) };
    if (existsSync(join(dir, ".git")) || dirname(dir) === dir) return undefined;
  }
}
