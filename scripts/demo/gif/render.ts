// Renders the README's demo GIF from docs/demo/gif/demo.tape with VHS, on the fixture in ./fixture.ts.
// Usage: npm run demo:gif                 render, check, and write docs/demo/gif/demo.gif and demo.txt
//        npm run demo:gif -- --check      render and check only; fail when demo.txt differs from the committed one
//        npm run demo:gif -- --vhs-version   print the pinned VHS version (CI installs that one)
// Needs the pinned `vhs` and `ffmpeg` on PATH, and the JetBrains Mono font for fontconfig.

import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { writeDemoFixture } from "./fixture.ts";

/** The one place VHS is pinned: `render.ts` refuses any other, and CI installs this one. */
export const VHS_VERSION = "v2.0.0";

const DEMO_FOLDER = resolve(import.meta.dirname, "../../../docs/demo/gif");
export const DEMO_TAPE = join(DEMO_FOLDER, "demo.tape");
export const DEMO_GIF = join(DEMO_FOLDER, "demo.gif");
/** VHS's text output: the screen after every command. Stable across renders, unlike the GIF, so this is what CI diffs. */
export const DEMO_TEXT = join(DEMO_FOLDER, "demo.txt");

const NO_MATCH = /^unallowed no-match: .* matched 0$/m;
const PASS = /^patches check: PASS /m;

/**
 * The beat VHS's text output lacks for the GIF to make its point, or undefined when it has them all: one screen must
 * show the no-match finding and, below it, the PASS. One screen, because that is what a skimmer sees at once; a
 * longer report that pushes the finding off the 18 rows fails here too.
 */
export function missingBeat(text: string): string | undefined {
  const screens = text.split(/^─+$/m);
  if (!screens.some((s) => NO_MATCH.test(s))) return "no screen shows the FAIL's unallowed no-match finding";
  const failThenPass = screens.some((s) => {
    const fail = s.search(NO_MATCH);
    const pass = s.search(PASS);
    return fail >= 0 && pass > fail;
  });
  return failThenPass ? undefined : "no screen shows the patches check's PASS below the no-match finding";
}

function vhsVersionProblem(): string | undefined {
  const version = spawnSync("vhs", ["--version"], { encoding: "utf8" });
  if (version.error) return `vhs is not on PATH: install VHS ${VHS_VERSION} (https://github.com/charmbracelet/vhs/releases/tag/${VHS_VERSION}) and ffmpeg`;
  const found = /\bv\d+\.\d+\.\d+\b/.exec(version.stdout)?.[0];
  if (found !== VHS_VERSION) return `vhs on PATH is ${found ?? version.stdout.trim()}, but the demo is pinned to ${VHS_VERSION}`;
  return undefined;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--vhs-version")) return console.log(VHS_VERSION);
  const check = args.includes("--check");

  const problem = vhsVersionProblem();
  if (problem) throw new Error(problem);

  const work = await mkdtemp(join(tmpdir(), "x4-demo-gif-"));
  try {
    const fixture = join(work, "fixture");
    const out = join(work, "out");
    await writeDemoFixture(fixture);
    await mkdir(out);

    // VHS's shell starts without rc files: this Node first on PATH, core from source, and the fixture to cd into.
    const { PROMPT_COMMAND: _, ...env } = process.env; // an inherited one can break VHS's bash (vhs#691)
    const vhs = spawnSync("vhs", [DEMO_TAPE], {
      cwd: out,
      stdio: "inherit",
      env: {
        ...env,
        PATH: `${dirname(process.execPath)}${delimiter}${process.env.PATH ?? ""}`,
        NODE_OPTIONS: "--conditions=x4-modkit-source",
        DEMO_DIR: fixture,
      },
    });
    if (vhs.status !== 0) throw new Error(`vhs exited ${vhs.status ?? vhs.signal}`);
    // The tape's Output lines name these. VHS has exited 0 without writing the GIF before (vhs#787).
    const gif = join(out, "demo.gif");
    const txt = join(out, "demo.txt");
    if (!(await stat(gif).catch(() => undefined))?.size) throw new Error("vhs exited 0 but wrote no demo.gif");

    const text = await readFile(txt, "utf8");
    const missing = missingBeat(text);
    if (missing) throw new Error(`The demo doesn't make its point: ${missing}`);

    if (check) {
      const committed = await readFile(DEMO_TEXT, "utf8").catch(() => "");
      if (text !== committed) {
        spawnSync("git", ["diff", "--no-index", "--", DEMO_TEXT, txt], { stdio: "inherit" });
        throw new Error("The demo's text output differs from docs/demo/gif/demo.txt: re-render with npm run demo:gif and commit both files");
      }
      console.log("demo:gif: the render shows the FAIL then the PASS, and its text matches docs/demo/gif/demo.txt");
    } else {
      await copyFile(gif, DEMO_GIF);
      await copyFile(txt, DEMO_TEXT);
      console.log("demo:gif: wrote docs/demo/gif/demo.gif and demo.txt");
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  try {
    await main();
  } catch (e) {
    console.error(`demo:gif: ${(e as Error).message}`);
    process.exitCode = 1;
  }
}
