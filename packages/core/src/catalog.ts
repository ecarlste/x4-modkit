import { createHash } from "node:crypto";
import { access, open, readFile, stat, type FileHandle } from "node:fs/promises";
import { ModkitError } from "./errors.ts";
import { toGamePath } from "./game-path.ts";
import { retryRefused } from "./refused.ts";

/** One file in a catalog: where its bytes sit in the `.dat`, and their MD5. */
export type CatalogEntry = { gamePath: string; offset: number; size: number; md5: string };

type CachedIndex = { mtimeMs: number; size: number; entries: Map<string, CatalogEntry> };

const cache = new Map<string, CachedIndex>();

/**
 * Reads a `.cat`: one `path size time md5` line per file. Paths can contain
 * spaces, so fields are taken from the right. Offsets are cumulative sizes.
 * Indexes are cached per catalog until its size or mtime changes.
 */
export async function catalogIndex(catPath: string): Promise<Map<string, CatalogEntry>> {
  const info = await retryRefused(() => stat(catPath));
  const cached = cache.get(catPath);
  if (cached && cached.mtimeMs === info.mtimeMs && cached.size === info.size) return cached.entries;

  const entries = new Map<string, CatalogEntry>();
  let offset = 0;
  for (const line of (await retryRefused(() => readFile(catPath, "utf8"))).split(/\r?\n/)) {
    if (line.trim() === "") continue;
    const parts = line.split(" ");
    const md5 = parts.at(-1)!.toLowerCase();
    const size = Number(parts.at(-3));
    const gamePath = toGamePath(parts.slice(0, -3).join(" "));
    entries.set(gamePath, { gamePath, offset, size, md5 });
    offset += size;
  }
  cache.set(catPath, { mtimeMs: info.mtimeMs, size: info.size, entries });
  return entries;
}

/**
 * Reads one entry's bytes from the catalog's `.dat` and checks them against
 * the entry's MD5 (an empty entry may carry an all-zero MD5, as the base
 * game's do). Reads through `dat`, an open handle on the `.dat`, when given;
 * else opens and closes the file.
 */
export async function readCatalogEntry(catPath: string, entry: CatalogEntry, dat?: FileHandle): Promise<Uint8Array> {
  if (dat === undefined) {
    await using file = await openDat(catPath);
    return await readCatalogEntry(catPath, entry, file);
  }
  const buffer = Buffer.alloc(entry.size);
  const { bytesRead } = entry.size === 0 ? { bytesRead: 0 } : await dat.read(buffer, 0, entry.size, entry.offset);
  const bytes = buffer.subarray(0, bytesRead);
  const actual = createHash("md5").update(bytes).digest("hex");
  if (actual !== entry.md5 && !(entry.size === 0 && /^0{32}$/.test(entry.md5))) {
    throw new ModkitError(
      "install-md5-mismatch",
      { catalog: catPath, gamePath: entry.gamePath, expected: entry.md5, actual },
      `${entry.gamePath} in ${catPath} does not match its MD5 (expected ${entry.md5}, got ${actual})`,
    );
  }
  return bytes;
}

/** Opens a catalog's `.dat` for reading. Throws `install-missing-catalog` when it is missing. */
export async function openDat(catPath: string): Promise<FileHandle> {
  const dat = datPath(catPath);
  try {
    return await retryRefused(() => open(dat, "r"));
  } catch (error) {
    if (isNotFound(error)) throw missingDat(dat, error);
    throw error;
  }
}

/** Throws `install-missing-catalog` unless the catalog's `.dat` exists. */
export async function assertDatExists(catPath: string): Promise<void> {
  const dat = datPath(catPath);
  try {
    await retryRefused(() => access(dat));
  } catch (error) {
    if (isNotFound(error)) throw missingDat(dat, error);
    throw error;
  }
}

function missingDat(dat: string, cause: unknown): ModkitError<"install-missing-catalog"> {
  return new ModkitError("install-missing-catalog", { path: dat }, `catalog data file ${dat} is missing`, { cause });
}

function datPath(catPath: string): string {
  return catPath.replace(/\.cat$/i, ".dat");
}

/** Whether nothing is at the path: it doesn't exist, or a folder in it is a file. */
export function isMissing(error: unknown): boolean {
  return isNotFound(error) || (error as NodeJS.ErrnoException | undefined)?.code === "ENOTDIR";
}

export function isNotFound(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";
}
