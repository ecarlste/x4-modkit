// The runner reads only the environment and working folder its CLI is given (#287): `bin.ts` hands `process.env` and
// `process.cwd()` to `main`, and nothing else under `src/` reads them, so a test that calls `main` in-process never
// reaches the developer's own. This reads the source as text, the way `windows-stubs.test.ts` does.
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const SRC = join(import.meta.dirname, "../src");

// `process.env` and `process.cwd`, and the ways to reach them this test can't follow: a computed key, `process`
// itself assigned (or destructured), and importing it.
const READ = /\bprocess\s*(?:\?\.|\.)\s*(?:env|cwd)\b|\bprocess\s*(?:\?\.)?\s*\[|=\s*process\b(?!\s*[.?[(])|["'](?:node:)?process["']/g;

/** Every read of the process's own environment or working folder in `file`, as `<file>: <read>`. */
function readsIn(file: string): string[] {
  const code = readFileSync(join(SRC, file), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
  return [...code.matchAll(READ)].map(([read]) => `${file}: ${read}`);
}

test("only the bin reads process.env or process.cwd()", () => {
  expect(readsIn("bin.ts"), "the bin no longer reads both, so this test may be looking for the wrong thing").toEqual([
    "bin.ts: process.cwd",
    "bin.ts: process.env",
  ]);

  const others = globSync("**/*.ts", { cwd: SRC }).filter((file) => file !== "bin.ts");
  expect(others.flatMap(readsIn), "take the environment or cwd from the caller, as main's io gives it").toEqual([]);
});
