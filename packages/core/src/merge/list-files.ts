import { matchesGlob } from "node:path/posix";
import { toGamePath } from "../game-path.ts";
import { listSourceFiles } from "../sources.ts";
import type { Stack } from "../stack.ts";
import { extensionLayer, mergeDocument, unparsedFile } from "./merged-file.ts";
import type { FileList, ListedFile } from "./types.ts";

export type ListFilesOptions = {
  /** At most this many paths. Default: all. */
  limit?: number;
  /** A `nextCursor` from an earlier page: list the paths after it. */
  cursor?: string;
};

/**
 * Lists the game paths matching `glob` (ignoring case; `*`, `**`, `?`, `{a,b}`)
 * that any layer touches, sorted, each with every source file that
 * contributes to it, in merge order, and the merge rule each one used. A file
 * at `extensions/<folder>/<rel>` for a layer in the stack is listed under
 * `<rel>`, the path that extension's file contributes to. Each listed path is
 * merged to find its rules, so page large globs with `limit` and `cursor`.
 * A path with a file that isn't well-formed is listed with `unparsed` and no
 * contributions. Throws the install read errors.
 */
export async function listFiles(stack: Stack, glob: string, options: ListFilesOptions = {}): Promise<FileList> {
  const pattern = toGamePath(glob);
  const paths = new Set<string>();
  for (const layer of stack.layers) {
    for (const source of layer.sources) {
      for (const file of await listSourceFiles(source)) {
        const path = gamePathOf(stack, file);
        if (matchesGlob(path, pattern)) paths.add(path);
      }
    }
  }
  const sorted = [...paths].sort();
  const start = options.cursor === undefined ? 0 : sorted.findIndex((p) => p > options.cursor!);
  const page = start === -1 ? [] : sorted.slice(start, options.limit === undefined ? undefined : start + options.limit);
  const files: ListedFile[] = [];
  for (const gamePath of page) {
    try {
      files.push({ gamePath, contributions: (await mergeDocument(stack, gamePath)).contributions });
    } catch (error) {
      const unparsed = unparsedFile(error);
      if (!unparsed) throw error;
      files.push({ gamePath, contributions: [], unparsed });
    }
  }
  const more = start !== -1 && start + page.length < sorted.length;
  return more ? { files, nextCursor: page.at(-1)! } : { files };
}

/** The game path a source file contributes to: `<rel>` for `extensions/<folder>/<rel>` when that folder is in the stack. */
export function gamePathOf(stack: Stack, file: string): string {
  const m = /^extensions\/([^/]+)\/(.+)$/.exec(file);
  return m && extensionLayer(stack, m[1]!) ? m[2]! : file;
}
