// Every Windows command the runner runs has a failing stub on the tests' PATH (#197). The names live twice: in the
// `runWindows("<name>", …)` calls under `src/` and in `global-setup.ts`, which tests can't import `src/` to share. This
// reads the source as text, the way `harness.test.ts` reads the harness MD, and checks the stub folder holds each one.
import { existsSync, globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, inject, test } from "vitest";

const SRC = join(import.meta.dirname, "../src");

/** Each `runWindows(` call's first argument, as written, with the file it is in. */
function runWindowsCalls(): { file: string; arg: string }[] {
  return globSync("**/*.ts", { cwd: SRC }).flatMap((file) =>
    [...readFileSync(join(SRC, file), "utf8").matchAll(/(?<!function )\brunWindows\(\s*([^,)]*)/g)].map((m) => ({
      file,
      arg: m[1]!.trim(),
    })),
  );
}

test.skipIf(process.platform === "win32")("every command runWindows is called with has a Windows stub", () => {
  const calls = runWindowsCalls();
  expect(calls.length, "found no runWindows calls under src/").toBeGreaterThan(0);

  const nonLiteral = calls.filter(({ arg }) => !/^"[^"]+"$/.test(arg));
  expect(nonLiteral, "runWindows called with a name this test can't read; pass a string literal").toEqual([]);

  const stubs = inject("windowsStubs");
  const missing = [...new Set(calls.map(({ arg }) => arg.slice(1, -1)))].filter(
    (name) => !existsSync(join(stubs, `${name}.exe`)),
  );
  expect(missing, "add these to WINDOWS_COMMANDS in test/global-setup.ts").toEqual([]);
});
