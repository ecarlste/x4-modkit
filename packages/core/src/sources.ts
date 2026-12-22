import type { Dirent } from "node:fs";
import { readdir, readFile, type FileHandle } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";
import {
  assertDatExists,
  catalogIndex,
  isNotFound,
  openDat,
  readCatalogEntry,
  type CatalogEntry,
} from "./catalog.ts";
import { ModkitError } from "./errors.ts";
import { toGamePath } from "./game-path.ts";
import { retryRefused } from "./refused.ts";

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
    names = await retryRefused(() => readdir(folder));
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
    return entry === undefined ? undefined : await readFromDat(source, entry);
  }
  const native = await findLoose(source, path);
  return native === undefined ? undefined : await retryRefused(() => readFile(native));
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

/** A catalog's `.dat`, kept open between reads. */
type OpenDat = { file: Promise<FileHandle>; reading: number; lastUsed: number; closing: boolean };

/**
 * Open `.dat` handles per catalog `Source` object: opening the file for each
 * read dominated a full merge on a drvfs install (about 3 ms an open against
 * 0.2 ms a read). Keyed by `Source`, so a new `resolveStack` opens the `.dat`
 * as it is then. A handle idle for {@link DAT_IDLE_MS} is closed, and
 * {@link closeCatalogs} closes them at once (Windows can't remove a folder
 * while a file in it is open).
 */
const dats = new Map<Source, OpenDat>();
const DAT_IDLE_MS = 10_000;
let sweeper: ReturnType<typeof setInterval> | undefined;

async function readFromDat(source: Extract<Source, { kind: "catalog" }>, entry: CatalogEntry): Promise<Uint8Array> {
  let dat = dats.get(source);
  if (!dat) {
    const opened: OpenDat = { file: openDat(source.path), reading: 0, lastUsed: 0, closing: false };
    opened.file.catch(() => {
      if (dats.get(source) === opened) dats.delete(source);
    });
    dats.set(source, (dat = opened));
    sweeper ??= setInterval(sweepIdle, DAT_IDLE_MS).unref();
  }
  dat.reading++;
  try {
    return await readCatalogEntry(source.path, entry, await dat.file);
  } finally {
    dat.reading--;
    dat.lastUsed = performance.now();
    if (dat.closing && dat.reading === 0) await closeDat(dat);
  }
}

function sweepIdle(): void {
  const now = performance.now();
  for (const [source, dat] of dats) {
    if (dat.reading === 0 && now - dat.lastUsed >= DAT_IDLE_MS) void release(source, dat);
  }
}

async function release(source: Source, dat: OpenDat): Promise<void> {
  if (dats.get(source) === dat) dats.delete(source);
  if (dats.size === 0 && sweeper !== undefined) {
    clearInterval(sweeper);
    sweeper = undefined;
  }
  dat.closing = true;
  if (dat.reading === 0) await closeDat(dat);
}

async function closeDat(dat: OpenDat): Promise<void> {
  const file = await dat.file.catch(() => undefined);
  await file?.close().catch(() => undefined);
}

/**
 * Closes the catalog `.dat` files kept open for reading: those under the
 * folder `under`, or all; a read in flight keeps its file until it ends. Later reads open
 * the file again. Call it before removing an install folder, as Windows can't
 * remove a folder with an open file in it; idle files close on their own
 * after a few seconds.
 */
export async function closeCatalogs(under?: string): Promise<void> {
  const root = under === undefined ? undefined : resolve(under);
  const closing: Promise<void>[] = [];
  for (const [source, dat] of dats) {
    if (root !== undefined && !isInside(root, source.path)) continue;
    closing.push(release(source, dat));
  }
  await Promise.all(closing);
}

function isInside(root: string, path: string): boolean {
  const rel = relative(root, resolve(path));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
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
    for (const entry of await retryRefused(() => readdir(dir, { withFileTypes: true }))) {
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
  if (!entries) {
    entries = retryRefused(() => readdir(dir, { withFileTypes: true })).catch((error: unknown) => {
      if (isNotFound(error) || (error as NodeJS.ErrnoException).code === "ENOTDIR") return undefined;
      // Any other failure is thrown, or the folder's files would silently go missing from the merge.
      cache.delete(dir);
      throw error;
    });
    cache.set(dir, entries);
  }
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
