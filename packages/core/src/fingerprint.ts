import { createHash } from "node:crypto";
import type { Dirent } from "node:fs";
import { join } from "node:path";
import { isMissing } from "./catalog.ts";
import { CONTENT_XML } from "./content-xml.ts";
import { readdir, stat } from "./refused.ts";
import type { Source } from "./sources.ts";
import { VANILLA_ID, type Stack } from "./stack.ts";

/**
 * A short hash of what a stack was built from: the path, size and mtime of
 * each source (every loose file under a layer folder, each catalog's `.cat`
 * and `.dat`), plus `version.dat` and every installed extension's
 * `content.xml`, which decide the layers. Two calls give the same value
 * exactly when none of those changed, so a cache keyed by it serves an
 * unchanged stack and drops one whose files were edited. Only stats, never
 * reads file contents. Throws when it can't look at one of them, as an edit
 * there would go unseen; a missing one is part of the value.
 */
export async function stackFingerprint(stack: Stack): Promise<string> {
  // Every stat starts at once (each is slow on a drvfs install); the lines
  // keep this fixed order, so the hash doesn't depend on which finishes first.
  const parts: Promise<string | string[]>[] = [line(join(stack.install, "version.dat")), contentXmls(stack.install)];
  for (const layer of stack.layers) {
    parts.push(Promise.resolve(`layer\t${layer.id}\t${layer.folder}`));
    for (const source of layer.sources) {
      if (source.kind === "catalog") parts.push(line(source.path), line(source.path.replace(/\.cat$/i, ".dat")));
      else parts.push(looseFiles(source, layer.id === VANILLA_ID));
    }
  }
  const lines = (await Promise.all(parts)).flat();
  return createHash("sha256").update(lines.join("\n")).digest("hex");
}

/** A path and its stamp, as one fingerprint line. */
async function line(path: string): Promise<string> {
  return `${path}\t${await stamp(path)}`;
}

async function stamp(path: string): Promise<string> {
  try {
    const info = await stat(path);
    return `${info.size}\t${info.mtimeMs}`;
  } catch (error) {
    if (isMissing(error)) return "-";
    throw error;
  }
}

/** A folder's entries: none when it is missing. */
async function listFolder(path: string): Promise<Dirent[]> {
  try {
    return await readdir(path, { withFileTypes: true });
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

/** The line of every installed extension's `content.xml`, in folder-name order. */
async function contentXmls(install: string): Promise<string[]> {
  const extensions = join(install, "extensions");
  const installed = await listFolder(extensions);
  const folders = installed.filter((e) => e.isDirectory()).map((e) => e.name);
  folders.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return await Promise.all(folders.map((folder) => line(join(extensions, folder, CONTENT_XML))));
}

/**
 * Every file under a loose folder with its stamp, and each folder's own
 * mtime (which moves when a file is added, removed or renamed). It skips what
 * other parts already cover: catalogs, vanilla's `extensions/` and
 * `version.dat`. Stats run in parallel: on a drvfs install each one is slow.
 */
async function looseFiles(source: Extract<Source, { kind: "loose" }>, vanilla: boolean): Promise<string[]> {
  const paths: string[] = [];
  const walk = async (dir: string, root: boolean): Promise<void> => {
    const entries = await listFolder(dir);
    const nested: Promise<void>[] = [];
    for (const entry of entries) {
      const lower = entry.name.toLowerCase();
      if (root && (/\.(cat|dat)$/.test(lower) || (vanilla && lower === "extensions"))) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        paths.push(path);
        nested.push(walk(path, false));
      } else if (entry.isFile()) paths.push(path);
    }
    await Promise.all(nested);
  };
  paths.push(source.path);
  await walk(source.path, true);
  paths.sort();
  return await Promise.all(paths.map(line));
}
