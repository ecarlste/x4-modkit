import type { Dirent } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { assertDatExists, catalogIndex, isNotFound, readCatalogEntry } from "./catalog.ts";
import { ModkitError } from "./errors.ts";
import { toGamePath } from "./game-path.ts";

/**
 * One source of files inside a layer: its loose folder, or one catalog.
 * `name` is what results show (`"loose"`, `"01.cat"`, `"ext_02.cat"`, `"subst_01.cat"`).
 * A loose source's `path` is the layer folder, and `exclude` lists the
 * lowercase names at its root that are not game files (beyond catalogs).
 * A catalog's `path` is its `.cat` file.
 */
export type Source =
  | { kind: "loose"; name: "loose"; path: string; exclude: string[] }
  | { kind: "catalog"; name: string; path: string };

/** Finds a layer's sources, lowest first: loose files, `subst_NN`, `ext_NN` (or vanilla's `NN`), numbers ascending. */
export async function discoverSources(
  folder: string,
  options: { vanilla: boolean; preferLooseFiles?: boolean },
): Promise<Source[]> {
  let names: string[];
  try {
    names = await readdir(folder);
  } catch (error) {
    if (!options.vanilla || !isNotFound(error)) throw error;
    names = [];
  }
  const unsupported = names.find((name) => /^(subst|ext)_v\d+\.cat$/i.test(name));
  if (unsupported !== undefined) {
    const path = join(folder, unsupported);
    throw new ModkitError("install-unsupported-catalog", { path }, `${path}: versioned catalogs are not supported`);
  }
  // `_sig.cat` names never match: the number must be followed directly by `.cat`.
  const catalogs = (prefix: string) =>
    names
      .map((name) => ({ name, n: new RegExp(`^${prefix}(\\d+)\\.cat$`, "i").exec(name)?.[1] }))
      .filter((c): c is { name: string; n: string } => c.n !== undefined)
      .sort((a, b) => Number(a.n) - Number(b.n))
      .map((c): Source => ({ kind: "catalog", name: c.name, path: join(folder, c.name) }));
  const packed = options.vanilla ? catalogs("") : [...catalogs("subst_"), ...catalogs("ext_")];
  if (options.vanilla && packed.length === 0) {
    const path = join(folder, "01.cat");
    throw new ModkitError("install-missing-catalog", { path }, `${folder} has no catalogs: is it an X4 install?`);
  }
  for (const source of packed) await assertDatExists(source.path);
  const loose: Source = {
    kind: "loose",
    name: "loose",
    path: folder,
    exclude: options.vanilla ? ["extensions", "version.dat"] : ["content.xml", "ui.xml"],
  };
  return options.preferLooseFiles ? [...packed, loose] : [loose, ...packed];
}

/**
 * Reads the file at `gamePath` from one source, or `undefined` if the source
 * has none. The lookup ignores case and accepts backslashes.
 */
export async function readSourceFile(source: Source, gamePath: string): Promise<Uint8Array | undefined> {
  const path = toGamePath(gamePath);
  if (source.kind === "catalog") {
    const entry = (await indexOf(source)).get(path);
    return entry && readCatalogEntry(source.path, entry);
  }
  const native = await findLoose(source, path);
  return native === undefined ? undefined : readFile(native);
}

/**
 * A catalog source's index, checked against the `.cat` (stat) once per
 * `Source` object rather than on every read: a stat per file per catalog
 * dominated a full merge on a drvfs install. A new `resolveStack` re-checks.
 */
const indexes = new WeakMap<Source, ReturnType<typeof catalogIndex>>();

function indexOf(source: Extract<Source, { kind: "catalog" }>): ReturnType<typeof catalogIndex> {
  let index = indexes.get(source);
  if (!index) {
    index = catalogIndex(source.path);
    index.catch(() => indexes.delete(source));
    indexes.set(source, index);
  }
  return index;
}

/** Whether one source has a file at `gamePath`, without reading it. Same lookup as {@link readSourceFile}. */
export async function hasSourceFile(source: Source, gamePath: string): Promise<boolean> {
  const path = toGamePath(gamePath);
  if (source.kind === "catalog") return (await indexOf(source)).has(path);
  return (await findLoose(source, path)) !== undefined;
}

/** Lists the game paths one source holds. */
export async function listSourceFiles(source: Source): Promise<string[]> {
  if (source.kind === "catalog") return [...(await indexOf(source)).keys()];
  const found: string[] = [];
  const walk = async (dir: string, prefix: string) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (prefix === "" && isRootExcluded(source, entry.name)) continue;
      const gamePath = prefix + entry.name.toLowerCase();
      if (entry.isDirectory()) await walk(join(dir, entry.name), `${gamePath}/`);
      else if (entry.isFile()) found.push(gamePath);
    }
  };
  await walk(source.path, "");
  return found.sort();
}

function isRootExcluded(source: Extract<Source, { kind: "loose" }>, name: string): boolean {
  const lower = name.toLowerCase();
  return source.exclude.includes(lower) || /\.(cat|dat)$/.test(lower);
}

/**
 * Directory listings per loose source object, so a stack reads each folder
 * once (one `readdir` per segment per lookup took minutes on a drvfs install).
 * The cache lives as long as the `Source`: a new `resolveStack` sees changes.
 */
const listings = new WeakMap<Source, Map<string, Promise<Dirent[] | undefined>>>();

function listDir(source: Source, dir: string): Promise<Dirent[] | undefined> {
  let cache = listings.get(source);
  if (!cache) listings.set(source, (cache = new Map()));
  let entries = cache.get(dir);
  if (!entries) cache.set(dir, (entries = readdir(dir, { withFileTypes: true }).catch(() => undefined)));
  return entries;
}

/** Resolves a game path to a real file under a loose folder, matching each segment case-insensitively. */
async function findLoose(source: Extract<Source, { kind: "loose" }>, gamePath: string): Promise<string | undefined> {
  const segments = gamePath.split("/");
  if (isRootExcluded(source, segments[0]!)) return undefined;
  let dir = source.path;
  for (const [i, segment] of segments.entries()) {
    const entries = await listDir(source, dir);
    if (!entries) return undefined;
    const last = i === segments.length - 1;
    const match = entries.find((e) => e.name.toLowerCase() === segment && (last ? e.isFile() : e.isDirectory()));
    if (!match) return undefined;
    dir = join(dir, match.name);
  }
  return dir;
}
