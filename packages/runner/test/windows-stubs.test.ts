// Every Windows command the runner runs has a failing stub on the tests' PATH (#197). The names live twice: in the
// `runWindows("<name>", …)` calls under `src/` and in `global-setup.ts`, which tests can't import `src/` to share. This
// reads the source as text, the way `harness.test.ts` reads the harness MD, and checks the stub folder holds each one.
import { existsSync, globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, inject, test } from "vitest";

const SRC = join(import.meta.dirname, "../src");

// The declaration, an import, or any other mention of `runWindows`, which must be a call with a literal name.
const MENTION =
  /function\s+runWindows\b|import\s*\{(?<imports>[^}]*)\}|\brunWindows\b(?:\("(?<name>[^"]+)"\s*,|(?<rest>.{0,30}))/g;

/** The command names `src/` calls `runWindows` with, and every mention this test can't read a name from. */
function readRunWindows(): { names: Set<string>; unreadable: string[] } {
  const names = new Set<string>();
  const unreadable: string[] = [];
  for (const file of globSync("**/*.ts", { cwd: SRC })) {
    const code = readFileSync(join(SRC, file), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
    for (const { groups } of code.matchAll(MENTION)) {
      if (groups?.imports && /\brunWindows\s+as\b/.test(groups.imports)) unreadable.push(`${file}: renamed import`);
      else if (groups?.name) names.add(groups.name);
      else if (groups?.rest !== undefined) unreadable.push(`${file}: runWindows${groups.rest}`);
    }
  }
  return { names, unreadable };
}

test.skipIf(process.platform === "win32")("every command runWindows is called with has a Windows stub", () => {
  const { names, unreadable } = readRunWindows();
  expect(unreadable, "runWindows used other than called with a literal name, which this test can't read").toEqual([]);
  expect(names.size, "found no runWindows calls under src/").toBeGreaterThan(0);

  const stubs = inject("windowsStubs");
  const missing = [...names].filter((name) => !existsSync(join(stubs, `${name}.exe`)));
  expect(missing, "add these to WINDOWS_COMMANDS in test/global-setup.ts").toEqual([]);
});
