import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, posix, resolve, win32 } from "node:path";
import { parseEnv } from "node:util";
import { CONTENT_XML } from "./content-xml.ts";
import { ModkitError } from "./errors.ts";
import { currentPathHost, toNativePath, type PathHost } from "./paths.ts";

/** The keys of `x4.env`. Their names and precedence are contract. */
export const CONFIG_KEYS = ["X4_PATH", "X4_MOD_PATH", "X4_LOG"] as const;
export type ConfigKey = (typeof CONFIG_KEYS)[number];

/**
 * `x4-mod-runner`'s keys of `x4.env`, resolved with the same precedence as
 * {@link CONFIG_KEYS}. Core never defaults them: the runner owns the defaults,
 * so an unset one is absent, never missing.
 */
export const RUNNER_CONFIG_KEYS = [
  "X4_EXE",
  "X4_PROFILE_ROOT",
  "X4_TEST_PROFILE_ID",
  "X4_RUN_ARCHIVE",
  "X4_GAME_LOCK_WAIT",
  "X4_GAME_LOCK_STALE",
  "X4_GAME_LOCK_POLL",
  "X4_GAME_LOCK_BUDGET",
] as const;
export type RunnerConfigKey = (typeof RUNNER_CONFIG_KEYS)[number];

/** The config file name looked for in the repo. */
export const CONFIG_FILE = "x4.env";

const TESTS_XML = "tests.xml";

/** How many folders below the repo root the deeper mod search and the test-extension search go. */
const SEARCH_DEPTH = 4;

/** Where a resolved key came from, highest precedence first. */
export type ConfigSource =
  | { kind: "argument" }
  | { kind: "environment" }
  | { kind: "repo-file"; path: string }
  | { kind: "main-checkout-file"; path: string }
  | { kind: "user-file"; path: string }
  /** `X4_MOD_PATH` only: the folder of the single `content.xml` at the repo root or one folder down. */
  | { kind: "content-xml"; path: string };

export type ResolvedKey = { value: string; source: ConfigSource };

export type ResolvedConfig = {
  /** Each key that was found. A missing key is absent. */
  keys: Partial<Record<ConfigKey, ResolvedKey>>;
  /** Each of {@link RUNNER_CONFIG_KEYS} that was found. Always set by {@link resolveConfig}. */
  runnerKeys?: Partial<Record<RunnerConfigKey, ResolvedKey>>;
  /** Every config file path looked at, in the order searched, whether or not it existed. */
  searched: string[];
  /**
   * The `content.xml` files found when looking for the mod folder, which happens
   * only when no other source sets `X4_MOD_PATH`. Two or more leave it unset.
   * A test extension's `content.xml` is never one.
   */
  modCandidates: string[];
  /**
   * Every folder whose `content.xml` was looked for when looking for the mod
   * folder, in search order: empty when another source sets `X4_MOD_PATH` or
   * there is no repo. Always set by {@link resolveConfig}.
   */
  modSearched?: string[];
  /**
   * The repo's test extensions: each folder holding both a `content.xml` and
   * a `tests.xml`, down to four folders below the repo root (else the working
   * folder), skipping dot-folders and `node_modules`, sorted. Always set by
   * {@link resolveConfig}.
   */
  testExtensions?: string[];
};

export type ResolveConfigOptions = {
  /** Explicit values. They beat every other source. Empty strings count as unset. */
  args?: Partial<Record<ConfigKey, string>>;
  /** Explicit values for {@link RUNNER_CONFIG_KEYS}, as `args` is for the others. */
  runnerArgs?: Partial<Record<RunnerConfigKey, string>>;
  /** The environment to read. Defaults to `process.env`. */
  env?: Record<string, string | undefined>;
  /** The system values are made native for (see {@link toNativePath}). Defaults to the running system's. */
  pathHost?: PathHost;
};

/**
 * Resolves the `x4.env` keys for a working folder. Precedence, highest first:
 * explicit arguments; the environment; the repo's `x4.env` (the nearest one
 * found walking up from `cwd` to the repo root); the main checkout's `x4.env`
 * when the repo is a linked worktree; the per-user file
 * `$XDG_CONFIG_HOME/x4-modkit/x4.env` (default `~/.config`). The runner's
 * keys ({@link RUNNER_CONFIG_KEYS}) follow the same precedence. An `X4_MOD_PATH`
 * set by none of these falls back to the folder of the single `content.xml`
 * at the repo root or one folder down; only when those hold none, down to
 * four folders, skipping dot-folders and `node_modules`. A test extension
 * (a folder with both `content.xml` and `tests.xml`) is never the mod
 * folder; the test extensions found are `testExtensions`. Every value goes
 * through {@link toNativePath}, and a relative path key (`X4_PATH`,
 * `X4_MOD_PATH`, `X4_LOG`, `X4_EXE`, `X4_PROFILE_ROOT`, `X4_RUN_ARCHIVE`) is
 * made absolute: against its config file's folder (the repo root for the
 * main checkout's), or `cwd` for an argument or the environment, never
 * `process.cwd()`.
 *
 * It never throws for a missing key; see {@link requireConfigKey}.
 */
export function resolveConfig(cwd: string, options: ResolveConfigOptions = {}): ResolvedConfig {
  const env = options.env ?? process.env;
  const searched: string[] = [];
  const { file: repoFile, root } = findRepoFile(resolve(cwd), searched);
  const files: ConfigFile[] = [];
  if (repoFile) files.push(repoFile);
  const mainCheckout = root && findMainCheckout(root);
  if (mainCheckout) {
    const mainFile = readConfigFile(join(mainCheckout, CONFIG_FILE), "main-checkout-file", searched);
    if (mainFile) files.push(mainFile);
  }
  const userPath = userConfigPath(env);
  if (userPath) {
    const userFile = readConfigFile(userPath, "user-file", searched);
    if (userFile) files.push(userFile);
  }

  const resolveKey = (key: string, fromArgs: string | undefined): ResolvedKey | undefined => {
    const fromEnv = env[key];
    const fromFile = files.find((file) => file.values[key]);
    if (fromArgs) return { value: fromArgs, source: { kind: "argument" } };
    if (fromEnv) return { value: fromEnv, source: { kind: "environment" } };
    if (fromFile) return { value: fromFile.values[key]!, source: fromFile.source };
    return undefined;
  };
  const keys: ResolvedConfig["keys"] = {};
  for (const key of CONFIG_KEYS) {
    const resolved = resolveKey(key, options.args?.[key]);
    if (resolved) keys[key] = resolved;
  }
  const runnerKeys: NonNullable<ResolvedConfig["runnerKeys"]> = {};
  for (const key of RUNNER_CONFIG_KEYS) {
    const resolved = resolveKey(key, options.runnerArgs?.[key]);
    if (resolved) runnerKeys[key] = resolved;
  }

  let modCandidates: string[] = [];
  let modSearched: string[] = [];
  if (!keys.X4_MOD_PATH && root) {
    ({ found: modCandidates, searched: modSearched } = findModNearRoot(root));
    if (modCandidates.length === 0) ({ found: modCandidates, searched: modSearched } = findModDeep(root));
    const [only] = modCandidates;
    if (only && modCandidates.length === 1) {
      keys.X4_MOD_PATH = { value: dirname(only), source: { kind: "content-xml", path: only } };
    }
  }
  const host = options.pathHost ?? currentPathHost();
  for (const resolved of [...Object.values(keys), ...Object.values(runnerKeys)]) {
    resolved.value = toNativePath(resolved.value, host);
  }
  for (const key of PATH_KEYS) {
    const resolved = keys[key as ConfigKey] ?? runnerKeys[key as RunnerConfigKey];
    if (resolved) resolved.value = absolutePath(resolved, { cwd, root }, host);
  }
  const testExtensions = findTestExtensionFolders(root ?? resolve(cwd));
  return { keys, runnerKeys, searched, modCandidates, modSearched, testExtensions };
}

/**
 * Returns a resolved key's value, or throws `ModkitError` `config-missing-key`,
 * or `config-ambiguous-mod-path` when `X4_MOD_PATH` is unset and several
 * `content.xml` files were found.
 */
export function requireConfigKey(config: ResolvedConfig, key: ConfigKey): string {
  const resolved = config.keys[key];
  if (resolved) return resolved.value;
  if (key === "X4_MOD_PATH" && config.modCandidates.length > 1) {
    throw new ModkitError(
      "config-ambiguous-mod-path",
      { candidates: [...config.modCandidates] },
      `X4_MOD_PATH is not set and several content.xml files were found (${config.modCandidates.join(", ")}). ` +
        `Set X4_MOD_PATH to the mod folder.`,
    );
  }
  throw new ModkitError(
    "config-missing-key",
    { key, searched: [...config.searched] },
    `${key} is not set. Pass it as an argument, set it in the environment, or add it to ${CONFIG_FILE} ` +
      `(searched: ${config.searched.join(", ")}).`,
  );
}

/** The keys whose values are paths, which {@link resolveConfig} makes absolute. */
const PATH_KEYS: readonly (ConfigKey | RunnerConfigKey)[] = ["X4_PATH", "X4_MOD_PATH", "X4_LOG", "X4_EXE", "X4_PROFILE_ROOT", "X4_RUN_ARCHIVE"];

/**
 * A native path value made absolute on the running system, never against
 * `process.cwd()`. A value absolute on the running system or for the path
 * host is kept. Otherwise one from the repo's or the user's file resolves
 * against that file's folder, one from the main checkout's file against the
 * repo root (it stands in for the worktree's own file), any other against
 * `cwd`.
 */
function absolutePath({ value, source }: ResolvedKey, { cwd, root }: { cwd: string; root?: string }, host: PathHost): string {
  if (isAbsolute(value) || (host.kind === "windows" ? win32 : posix).isAbsolute(value)) return value;
  const base = source.kind === "main-checkout-file" ? (root ?? cwd) : "path" in source ? dirname(source.path) : cwd;
  return resolve(base, value);
}

type FileSourceKind = "repo-file" | "main-checkout-file" | "user-file";
type ConfigFile = {
  source: Extract<ConfigSource, { kind: FileSourceKind }>;
  values: Record<string, string | undefined>;
};

function readConfigFile(path: string, kind: FileSourceKind, searched: string[]): ConfigFile | undefined {
  searched.push(path);
  if (!existsSync(path)) return undefined;
  return { source: { kind, path }, values: parseEnv(readFileSync(path, "utf8")) };
}

/**
 * Walks up from `start` to the repo root (the folder holding `.git`), or the
 * filesystem root, stopping at the first `x4.env`. Also returns the repo root,
 * if there is one.
 */
function findRepoFile(start: string, searched: string[]): { file?: ConfigFile; root?: string } {
  let file: ConfigFile | undefined;
  for (let dir = start; ; dir = dirname(dir)) {
    file ??= readConfigFile(join(dir, CONFIG_FILE), "repo-file", searched);
    if (existsSync(join(dir, ".git"))) return { file, root: dir };
    if (dirname(dir) === dir) return { file };
  }
}

/** The repo root (the nearest folder holding `.git`) at or above `cwd`, if any. Internal. */
export function findRepoRoot(cwd: string): string | undefined {
  return findRepoFile(resolve(cwd), []).root;
}

/** Whether `folder` is a test extension: it holds both `content.xml` and `tests.xml`. */
function isTestExtension(folder: string): boolean {
  return existsSync(join(folder, CONTENT_XML)) && existsSync(join(folder, TESTS_XML));
}

/**
 * Visits `root` and every folder below it down to `depth`, parents first and
 * siblings sorted, skipping the folders `skip` names.
 */
function visitFolders(root: string, depth: number, skip: (name: string) => boolean, visit: (folder: string) => void): void {
  const walk = (folder: string, level: number) => {
    visit(folder);
    if (level === depth) return;
    let entries;
    try {
      entries = readdirSync(folder, { withFileTypes: true });
    } catch {
      // Any error counts as no folders below: resolveConfig never throws, and a repo may hold a folder nobody can read
      // that has nothing to do with the mod. The cost: a mod or test extension below such a folder is not found, so
      // another mod can look like the only one. The config names the mod folder and test extensions it did find, so
      // the caller can tell, and X4_MOD_PATH settles which mod.
      return;
    }
    const names = entries
      .filter((e) => e.isDirectory() && !skip(e.name))
      .map((e) => e.name)
      .sort();
    for (const name of names) walk(join(folder, name), level + 1);
  };
  walk(root, 0);
}

/** Dot-folders and `node_modules`, which the deeper searches skip. */
const skipHiddenAndPackages = (name: string) => name.startsWith(".") || name === "node_modules";

/** The mod search near the root: the repo root and each folder directly under it but `.git`. */
const findModNearRoot = (root: string) => findModContentXml(root, 1, (name) => name === ".git");

/** The deeper mod search: down to four folders, skipping dot-folders and `node_modules`. */
const findModDeep = (root: string) => findModContentXml(root, SEARCH_DEPTH, skipHiddenAndPackages);

/**
 * The `content.xml` of each folder that isn't a test extension, down to
 * `depth` folders, skipping folders `skip` names, in search order, and every
 * folder looked in.
 */
function findModContentXml(root: string, depth: number, skip: (name: string) => boolean): { found: string[]; searched: string[] } {
  const found: string[] = [];
  const searched: string[] = [];
  visitFolders(root, depth, skip, (folder) => {
    searched.push(folder);
    const path = join(folder, CONTENT_XML);
    if (existsSync(path) && !isTestExtension(folder)) found.push(path);
  });
  return { found, searched };
}

/** The test extensions from `root` down to four folders, skipping dot-folders and `node_modules`, in search order. */
function findTestExtensionFolders(root: string): string[] {
  const found: string[] = [];
  visitFolders(root, SEARCH_DEPTH, skipHiddenAndPackages, (folder) => {
    if (isTestExtension(folder)) found.push(folder);
  });
  return found;
}

/**
 * The per-user file: `$XDG_CONFIG_HOME/x4-modkit/x4.env`, defaulting to
 * `~/.config`. Home is read from the given environment (`HOME`, then
 * `USERPROFILE`), so a caller passing its own `env` is never shown the real
 * user's file. `undefined` when neither is set.
 */
function userConfigPath(env: Record<string, string | undefined>): string | undefined {
  const home = env.HOME || env.USERPROFILE;
  const configHome = env.XDG_CONFIG_HOME || (home && join(home, ".config"));
  return configHome ? join(configHome, "x4-modkit", CONFIG_FILE) : undefined;
}

/**
 * For a linked worktree, the main checkout's folder: its `.git` file names a
 * `gitdir`, whose `commondir` names the main `.git` folder. Reads git's files
 * directly, with no subprocess. `undefined` for a main checkout, a submodule
 * or a bare repo.
 */
function findMainCheckout(root: string): string | undefined {
  try {
    const dotGit = join(root, ".git");
    if (!statSync(dotGit).isFile()) return undefined;
    const match = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync(dotGit, "utf8"));
    if (!match) return undefined;
    const gitdir = resolve(root, match[1]!);
    const commondirFile = join(gitdir, "commondir");
    if (!existsSync(commondirFile)) return undefined;
    const commondir = resolve(gitdir, readFileSync(commondirFile, "utf8").trim());
    return basename(commondir) === ".git" ? dirname(commondir) : undefined;
  } catch {
    return undefined;
  }
}
