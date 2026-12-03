import { createHash } from "node:crypto";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import type { Source } from "./sources.ts";
import { VANILLA_ID, type Stack } from "./stack.ts";

/**
 * A short hash of what a stack was built from: the path, size and mtime of
 * each source (every loose file under a layer folder, each catalog's `.cat`
 * and `.dat`), plus `version.dat` and every installed extension's
 * `content.xml`, which decide the layers. Two calls give the same value
 * exactly when none of those changed, so a cache keyed by it serves an
 * unchanged stack and drops one whose files were edited. Only stats, never
 * reads file contents.
 */
export async function stackFingerprint(stack: Stack): Promise<string> {
  const lines: string[] = [];
  const add = async (path: string) => lines.push(`${path}\t${await stamp(path)}`);

  await add(join(stack.install, "version.dat"));
  const extensions = join(stack.install, "extensions");
  const installed = await readdir(extensions, { withFileTypes: true }).catch(() => []);
  for (const entry of installed.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    if (entry.isDirectory()) await add(join(extensions, entry.name, "content.xml"));
  }
  for (const layer of stack.layers) {
    lines.push(`layer\t${layer.id}\t${layer.folder}`);
    for (const source of layer.sources) {
      if (source.kind === "catalog") {
        await add(source.path);
        await add(source.path.replace(/\.cat$/i, ".dat"));
      } else {
        for (const file of await looseFiles(source, layer.id === VANILLA_ID)) lines.push(file);
      }
    }
  }
  return createHash("sha256").update(lines.join("\n")).digest("hex");
}

async function stamp(path: string): Promise<string> {
  try {
    const info = await stat(path);
    return `${info.size}\t${info.mtimeMs}`;
  } catch {
    return "-";
  }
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
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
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
  return await Promise.all(paths.map(async (path) => `${path}\t${await stamp(path)}`));
}
