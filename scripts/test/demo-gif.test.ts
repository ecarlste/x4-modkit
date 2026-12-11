import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify, stripVTControlCharacters } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { DEMO_TEXT, missingBeat } from "../demo/gif/render.ts";
import { writeDemoFixture } from "../demo/gif/fixture.ts";

const run = promisify(execFile);
/** A demo script in `cwd`, with core from source, as the GIF's shell runs it. */
const node = (cwd: string, ...args: string[]) => run(process.execPath, ["--conditions=x4-modkit-source", ...args], { cwd, env: {} });
const RULE = "─".repeat(130);
const frames = (...screens: string[][]) => screens.map((lines) => lines.join("\n")).join(`\n${RULE}\n`);

const FAIL = [
  "$ node check-patches.ts",
  "patches check: FAIL (1 unallowed, 0 allowed, 0 info)",
  `unallowed no-match: cheap_cells libraries/wares.xml:3 (loose) op 0 <replace sel="//ware[@id='energycels']/price/@max"> matched 0`,
];
const PASS = ["$ node check-patches.ts", "patches check: PASS (0 unallowed, 0 allowed, 0 info)"];

describe("missingBeat", () => {
  it("accepts a screen that shows the no-match FAIL and then the PASS", () => {
    expect(missingBeat(frames(["$"], FAIL, [...FAIL, ...PASS], ["$"]))).toBeUndefined();
  });

  it("rejects text where no screen shows the PASS after the FAIL", () => {
    expect(missingBeat(frames(FAIL, ["$"]))).toContain("PASS");
    expect(missingBeat(frames(FAIL, PASS))).toContain("PASS");
    expect(missingBeat(frames([...PASS, ...FAIL]))).toContain("PASS");
  });

  it("rejects a FAIL without the no-match finding", () => {
    expect(missingBeat(frames([FAIL[0]!, FAIL[1]!, ...PASS]))).toContain("no-match");
  });

  it("accepts the committed text output", async () => {
    expect(missingBeat(await readFile(DEMO_TEXT, "utf8"))).toBeUndefined();
  });
});

describe("the demo's fixture", () => {
  let dir: string | undefined;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  // The GIF's beats without VHS: a CLI change that breaks the demo fails here first.
  it("fails on the typo'd selector and passes once it is fixed", async () => {
    dir = await mkdtemp(join(tmpdir(), "x4-demo-gif-"));
    await writeDemoFixture(dir);
    const check = () =>
      node(dir!, "check-patches.ts").then(
        // formatReport colours its output in the GIF.
        (r) => ({ code: 0, stdout: stripVTControlCharacters(r.stdout) }),
        (e: { code: number; stdout: string }) => ({ code: e.code, stdout: stripVTControlCharacters(e.stdout) }),
      );

    const failed = await check();
    expect(failed.code).toBe(1);
    expect(failed.stdout).toContain("patches check: FAIL");
    expect(failed.stdout).toMatch(/unallowed no-match: cheap_cells .*energycels/);

    const wares = join(dir, "cheap_cells", "libraries", "wares.xml");
    await writeFile(wares, (await readFile(wares, "utf8")).replace("energycels", "energycells"));
    const passed = await check();
    expect(passed).toMatchObject({ code: 0, stdout: expect.stringContaining("patches check: PASS") });

    const merged = await node(dir, "merged.ts", "libraries/wares.xml", "//price");
    expect(merged.stdout).toContain(`<price mk:layer="cheap_cells" mk:src="loose/libraries/wares.xml:3" min="10" average="16" max="18"/>`);
  });
});
