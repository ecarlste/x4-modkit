import fs from "node:fs/promises";
import { join } from "node:path";
import { checkPatches, checkReferences, mergedFile, resolveStack, type CheckReport } from "x4-modkit";
import { contentXml, diff, fakeInstall, layer, type FakeInstall } from "x4-modkit/testing";
import { afterEach, describe, expect, test, vi } from "vitest";

// While a ReFS volume (a Windows Dev Drive) freezes under heavy file churn, Windows refuses some opens on it with
// "access denied" (EPERM), whatever the file, and allows the very next try (#300). These stand in for that refusal.
vi.mock("node:fs/promises", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:fs/promises")>();
  const mocked = { ...real, readFile: vi.fn(real.readFile), readdir: vi.fn(real.readdir), open: vi.fn(real.open), stat: vi.fn(real.stat), access: vi.fn(real.access) };
  return { ...mocked, default: mocked };
});

const CALLS = ["readFile", "readdir", "open", "stat", "access"] as const;

/** Makes the first `times` calls of each fs function on each path under `folder` fail with EPERM; returns what it refused. */
function refuse(folder: string, times: number): Set<string> {
  const seen = new Map<string, number>();
  const refused = new Set<string>();
  for (const name of CALLS) {
    const mock = vi.mocked(fs[name] as (...args: unknown[]) => Promise<unknown>);
    const real = mock.getMockImplementation()!;
    restore.push(() => mock.mockImplementation(real));
    mock.mockImplementation(async (...args) => {
      const path = String(args[0]);
      const key = `${name} ${path}`;
      const n = seen.get(key) ?? 0;
      if (path.startsWith(folder) && n < times) {
        seen.set(key, n + 1);
        refused.add(name);
        throw Object.assign(new Error(`EPERM: operation not permitted, ${name} '${path}'`), { code: "EPERM", path });
      }
      return await real(...args);
    });
  }
  return refused;
}
const restore: (() => void)[] = [];
afterEach(() => restore.splice(0).forEach((undo) => undo()));

/** `mod` patches vanilla's packed md/a.xml, and one op of it misses. */
async function patched(): Promise<FakeInstall> {
  return await fakeInstall({
    vanilla: layer({ catalogs: [{ "md/a.xml": "<r><a/></r>" }], loose: { "md/b.xml": "<r/>" } }),
    extensions: {
      mod: layer({
        content: contentXml({ id: "mod" }),
        loose: { "md/a.xml": diff({ op: "remove", sel: "/r/a" }, { op: "remove", sel: "/r/nope" }), "md/b.xml": diff({ op: "add", sel: "/r", content: "<b/>" }) },
      }),
    },
  });
}

/** What a report says, without what differs between two installs. */
const said = ({ status, counts, findings }: CheckReport) => ({ status, counts, findings });

describe("reads Windows refuses for a moment", () => {
  test.each([
    ["checkPatches", checkPatches],
    ["checkReferences", checkReferences],
  ])("%s gives the same report when the first try of every read is refused", async (_name, check) => {
    await using calm = await patched();
    await using fixture = await patched();
    const options = (install: FakeInstall) => ({ cwd: install.path, env: { X4_PATH: install.path }, stack: { top: "mod" } });
    const expected = await check(options(calm));

    const refused = refuse(fixture.path, 1);
    const report = await check(options(fixture));

    expect([...refused].sort()).toEqual([...CALLS].sort());
    expect(said(report)).toEqual(said(expected));
  });

  test("a file that stays refused is an error, naming the file", async () => {
    await using fixture = await patched();

    refuse(join(fixture.path, "extensions", "mod", "md", "a.xml"), Infinity);

    await expect(checkPatches({ cwd: fixture.path, env: { X4_PATH: fixture.path }, stack: { top: "mod" } })).rejects.toThrow(/EPERM.*a\.xml/);
  });

  test("a folder that stays refused is an error, never read as an empty one", async () => {
    await using fixture = await patched();

    const stack = await resolveStack(fixture.path, "mod");

    // Vanilla's md/, which holds the md/b.xml that mod patches: resolving the stack doesn't list it, merging does.
    refuse(join(fixture.path, "md"), Infinity);

    await expect(mergedFile(stack, "md/b.xml")).rejects.toThrow(/EPERM.*md/);
  });
});
