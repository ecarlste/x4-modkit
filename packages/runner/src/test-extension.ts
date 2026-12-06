import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { TESTS_XML } from "./tests-xml.ts";

/** How many folders below the repo root a test extension is looked for (pirates keeps it at `tests/game/<id>`). */
const SEARCH_DEPTH = 4;

/**
 * The repo's test extensions: each folder holding both a `content.xml` and a
 * `tests.xml`, searched from the repo root (the nearest folder up from `cwd`
 * holding `.git`, else `cwd`), skipping dot-folders and `node_modules`.
 */
export function findTestExtensions(cwd: string): string[] {
  const found: string[] = [];
  const visit = (folder: string, depth: number) => {
    if (existsSync(join(folder, TESTS_XML)) && existsSync(join(folder, "content.xml"))) found.push(folder);
    if (depth === SEARCH_DEPTH) return;
    let entries;
    try {
      entries = readdirSync(folder, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.filter((e) => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      visit(join(folder, entry.name), depth + 1);
    }
  };
  visit(repoRoot(cwd), 0);
  return found;
}

function repoRoot(cwd: string): string {
  for (let folder = resolve(cwd); ; folder = dirname(folder)) {
    if (existsSync(join(folder, ".git"))) return folder;
    if (dirname(folder) === folder) return resolve(cwd);
  }
}
